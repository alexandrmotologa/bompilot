import crypto from "node:crypto";
import { z } from "zod";
import { anchorQuoteLine, lineHasUnverifiedAnchors } from "@/lib/domain/quote-verifier";
import type { BomItem, SupplierQuote } from "@/lib/domain/types";
import { parseQuoteDeterministically } from "./fallback";

export const ExtractedQuoteLineSchema = z.object({
  sku: z.string().min(1).max(64),
  description: z.string().min(1).max(200),
  quotedPrice: z.number().positive().max(1_000_000),
  currency: z.enum(["EUR", "USD", "GBP", "CNY", "TRY", "PLN"]),
  quoteUnit: z.enum(["pcs", "case", "pallet", "kg", "g", "lb"]),
  packSize: z.number().positive().max(100_000),
  incoterm: z.enum(["EXW", "FOB", "CIF", "DDP"]).nullable(),
  moqBaseUnits: z.number().nonnegative().max(10_000_000),
  leadTimeBusinessDays: z.number().nonnegative().max(365),
});

export const ExtractedQuoteSchema = z.object({
  vendorName: z.string().min(1).max(160),
  vendorCountry: z.string().min(2).max(12),
  quoteRef: z.string().min(1).max(64),
  lines: z.array(ExtractedQuoteLineSchema).min(1).max(150),
});

export type AiProviderChoice = "auto" | "gemini" | "openai" | "anthropic" | "deterministic";

function buildExtractionPrompt(rawText: string, bomItems: BomItem[]): string {
  const skuCatalog = bomItems
    .map((b) => `- ${b.sku} (${b.name}, baseUnit=${b.baseUnit})`)
    .join("\n");

  return [
    "Extract supplier quote line items into strict JSON matching the schema below.",
    "Rules:",
    "1. Map each quoted item to the matching SKU from the BOM catalog when possible.",
    "2. Never invent Incoterms: if an Incoterm (EXW/FOB/CIF/DDP) is absent in the text, set incoterm to null.",
    "3. Return numeric values directly matching the text (quotedPrice, packSize, moqBaseUnits, leadTimeBusinessDays).",
    "4. Output ONLY valid JSON, with no markdown fences.",
    "",
    "Schema:",
    '{"vendorName":"string","vendorCountry":"string","quoteRef":"string","lines":[{"sku":"string","description":"string","quotedPrice":number,"currency":"EUR|USD|GBP|CNY|TRY|PLN","quoteUnit":"pcs|case|pallet|kg|g|lb","packSize":number,"incoterm":"EXW|FOB|CIF|DDP|null","moqBaseUnits":number,"leadTimeBusinessDays":number}]}',
    "",
    "Target BOM SKUs:",
    skuCatalog,
    "",
    "Supplier Quote Text:",
    rawText,
  ].join("\n");
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim().replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("No JSON object in LLM response.");
  }
  return JSON.parse(trimmed.slice(start, end + 1));
}

async function callGemini(apiKey: string, prompt: string): Promise<string> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
        },
      }),
      signal: AbortSignal.timeout(15000),
    }
  );
  if (!res.ok) {
    throw new Error(`Gemini error ${res.status}`);
  }
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Empty Gemini response.");
  return text;
}

async function callOpenAi(apiKey: string, prompt: string): Promise<string> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: prompt }],
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`OpenAI error ${res.status}`);
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error("Empty OpenAI response.");
  return text;
}

async function callAnthropic(apiKey: string, prompt: string): Promise<string> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-3-5-haiku-latest",
      max_tokens: 2048,
      temperature: 0,
      messages: [{ role: "user", content: prompt }],
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Anthropic error ${res.status}`);
  const data = (await res.json()) as {
    content?: Array<{ text?: string }>;
  };
  const text = data.content?.[0]?.text;
  if (!text) throw new Error("Empty Anthropic response.");
  return text;
}

function resolveProviderAndKey(
  requestedProvider: AiProviderChoice,
  byokKey?: string
): { provider: "gemini" | "openai" | "anthropic" | null; key: string | null } {
  const trimmedByok = byokKey?.trim();
  const envProvider =
    (process.env.BOMPILOT_AI_PROVIDER?.trim().toLowerCase() as AiProviderChoice | undefined) ??
    "auto";
  const choice = requestedProvider !== "auto" ? requestedProvider : envProvider;

  if (choice === "deterministic") return { provider: null, key: null };

  if (trimmedByok) {
    if (choice === "openai") return { provider: "openai", key: trimmedByok };
    if (choice === "anthropic") return { provider: "anthropic", key: trimmedByok };
    return { provider: "gemini", key: trimmedByok };
  }

  const gemini = process.env.GEMINI_API_KEY?.trim();
  const openai = process.env.OPENAI_API_KEY?.trim();
  const anthropic = process.env.ANTHROPIC_API_KEY?.trim();

  if (choice === "gemini" && gemini) return { provider: "gemini", key: gemini };
  if (choice === "openai" && openai) return { provider: "openai", key: openai };
  if (choice === "anthropic" && anthropic) return { provider: "anthropic", key: anthropic };

  if (choice === "auto") {
    if (gemini) return { provider: "gemini", key: gemini };
    if (openai) return { provider: "openai", key: openai };
    if (anthropic) return { provider: "anthropic", key: anthropic };
  }

  return { provider: null, key: null };
}

export async function extractSupplierQuote(params: {
  rawText: string;
  bomItems: BomItem[];
  vendorName?: string;
  vendorCountry?: string;
  quoteRef?: string;
  providerChoice?: AiProviderChoice;
  byokApiKey?: string;
  rateLimitAllowed: boolean;
  rateLimitReason?: string;
}): Promise<{ quote: SupplierQuote; fallbackReason?: string }> {
  const { provider, key } = resolveProviderAndKey(
    params.providerChoice ?? "auto",
    params.byokApiKey
  );

  if (!params.rateLimitAllowed) {
    return {
      quote: parseQuoteDeterministically(params),
      fallbackReason: params.rateLimitReason ?? "Rate limit exceeded.",
    };
  }

  if (!provider || !key) {
    return {
      quote: parseQuoteDeterministically(params),
      fallbackReason:
        "No LLM API key configured; parsed with deterministic CSV/regex extractor.",
    };
  }

  try {
    const prompt = buildExtractionPrompt(params.rawText, params.bomItems);
    const rawResponse =
      provider === "gemini"
        ? await callGemini(key, prompt)
        : provider === "openai"
          ? await callOpenAi(key, prompt)
          : await callAnthropic(key, prompt);

    const parsedJson = extractJsonObject(rawResponse);
    const validated = ExtractedQuoteSchema.parse(parsedJson);

    const lines = validated.lines.map((item) => {
      const incotermConfirmed = item.incoterm !== null;
      const resolvedIncoterm = item.incoterm ?? "EXW";
      const anchored = anchorQuoteLine(params.rawText, {
        id: `ql-llm-${crypto.randomUUID().slice(0, 8)}`,
        sku: item.sku.toUpperCase(),
        description: item.description,
        quotedPrice: item.quotedPrice,
        currency: item.currency,
        quoteUnit: item.quoteUnit,
        packSize: item.packSize,
        incoterm: resolvedIncoterm,
        incotermConfirmed,
        moqBaseUnits: item.moqBaseUnits,
        leadTimeBusinessDays: item.leadTimeBusinessDays,
        buyerConfirmed: false,
      });
      anchored.buyerConfirmed = !lineHasUnverifiedAnchors(anchored);
      return anchored;
    });

    return {
      quote: {
        id: `q-${crypto.randomUUID().slice(0, 8)}`,
        vendorName: params.vendorName?.trim() || validated.vendorName,
        vendorCountry:
          params.vendorCountry?.trim().toUpperCase().slice(0, 2) ||
          validated.vendorCountry.toUpperCase().slice(0, 2),
        quoteRef: params.quoteRef?.trim() || validated.quoteRef,
        rawText: params.rawText,
        extractionSource: "llm",
        extractionProvider: provider,
        lines,
        createdAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : "LLM extraction failed";
    return {
      quote: parseQuoteDeterministically(params),
      fallbackReason: `LLM fallback triggered (${reason}); parsed deterministically.`,
    };
  }
}
