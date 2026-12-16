import { NextRequest, NextResponse } from "next/server";
import { extractText } from "unpdf";
import { z } from "zod";
import { type AiProviderChoice, extractSupplierQuote } from "@/lib/ai/client";
import { checkAiExtractionRateLimit } from "@/lib/ai/rate-limit";
import { SEED_BOM_ITEMS } from "@/lib/domain/seed";
import type { BomItem } from "@/lib/domain/types";
import { extractClientIp, sanitizeQuoteText } from "@/lib/utils/security";

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_TEXT_CHARS = 20_000;

const JsonParseSchema = z.object({
  rawText: z.string().min(5).max(50_000),
  vendorName: z.string().max(160).optional(),
  vendorCountry: z.string().max(16).optional(),
  quoteRef: z.string().max(64).optional(),
  bomItems: z
    .array(
      z.object({
        sku: z.string().min(1).max(64),
        name: z.string().min(1).max(200),
        hsCode: z.string().min(1).max(32),
        requiredQty: z.number().positive(),
        baseUnit: z.enum(["pcs", "kg"]),
        unitWeightKg: z.number().nonnegative(),
        tier: z.enum(["A", "B", "C"]),
      })
    )
    .max(150)
    .optional(),
});

async function extractTextFromUploadedFile(file: File): Promise<string> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("Uploaded quote exceeds the 4 MB size limit.");
  }

  const lowerName = file.name.toLowerCase();
  const allowedExt =
    lowerName.endsWith(".pdf") ||
    lowerName.endsWith(".csv") ||
    lowerName.endsWith(".txt") ||
    lowerName.endsWith(".md") ||
    lowerName.endsWith(".tsv");

  if (!allowedExt) {
    throw new Error("Unsupported file format. Upload PDF, CSV, TSV, TXT, or MD.");
  }

  if (lowerName.endsWith(".pdf")) {
    const buffer = await file.arrayBuffer();
    const { text } = await extractText(new Uint8Array(buffer), {
      mergePages: true,
    });
    return Array.isArray(text) ? text.join("\n") : String(text ?? "");
  }

  return await file.text();
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") ?? "";
    const byokApiKey = req.headers.get("x-bompilot-api-key") ?? undefined;
    const rawProvider = (req.headers.get("x-bompilot-provider") ?? "auto").toLowerCase();
    const providerChoice: AiProviderChoice = (
      ["auto", "gemini", "openai", "anthropic", "deterministic"].includes(rawProvider)
        ? rawProvider
        : "auto"
    ) as AiProviderChoice;

    let rawInput = "";
    let vendorName: string | undefined;
    let vendorCountry: string | undefined;
    let quoteRef: string | undefined;
    let bomItems: BomItem[] = SEED_BOM_ITEMS;

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      const pastedText = form.get("rawText");
      vendorName = typeof form.get("vendorName") === "string" ? String(form.get("vendorName")) : undefined;
      vendorCountry =
        typeof form.get("vendorCountry") === "string"
          ? String(form.get("vendorCountry"))
          : undefined;
      quoteRef = typeof form.get("quoteRef") === "string" ? String(form.get("quoteRef")) : undefined;

      const bomRaw = form.get("bomItems");
      if (typeof bomRaw === "string" && bomRaw.trim()) {
        const parsedBom = JSON.parse(bomRaw) as unknown;
        const bomRes = JsonParseSchema.shape.bomItems.safeParse(parsedBom);
        if (bomRes.success && bomRes.data) {
          bomItems = bomRes.data;
        }
      }

      if (file instanceof File && file.size > 0) {
        rawInput = await extractTextFromUploadedFile(file);
      } else if (typeof pastedText === "string" && pastedText.trim()) {
        rawInput = pastedText;
      } else {
        return NextResponse.json(
          { error: "Provide a supplier quote file (PDF/CSV/TXT) or quote text." },
          { status: 400 }
        );
      }
    } else {
      const body = (await req.json()) as unknown;
      const parsed = JsonParseSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Invalid quote payload. Provide at least 5 characters of quote text." },
          { status: 400 }
        );
      }
      rawInput = parsed.data.rawText;
      vendorName = parsed.data.vendorName;
      vendorCountry = parsed.data.vendorCountry;
      quoteRef = parsed.data.quoteRef;
      if (parsed.data.bomItems && parsed.data.bomItems.length > 0) {
        bomItems = parsed.data.bomItems;
      }
    }

    const sanitized = sanitizeQuoteText(rawInput, MAX_TEXT_CHARS);
    if (sanitized.text.length < 5) {
      return NextResponse.json(
        { error: "Extracted quote text is empty or unreadable." },
        { status: 400 }
      );
    }

    const ip = extractClientIp(req.headers);
    const rate = await checkAiExtractionRateLimit(ip);

    const { quote, fallbackReason } = await extractSupplierQuote({
      rawText: sanitized.text,
      bomItems,
      vendorName,
      vendorCountry,
      quoteRef,
      providerChoice,
      byokApiKey,
      rateLimitAllowed: rate.allowed,
      rateLimitReason: rate.reason,
    });

    if (quote.lines.length === 0) {
      return NextResponse.json(
        {
          error:
            "No matching SKU pricing lines could be parsed. Include SKU codes (e.g. ENC-AL6061-01), unit price, currency, and Incoterm.",
          truncated: sanitized.truncated,
          originalLength: sanitized.originalLength,
        },
        { status: 422 }
      );
    }

    return NextResponse.json({
      quote,
      fallbackReason,
      truncated: sanitized.truncated,
      originalLength: sanitized.originalLength,
      rateLimitSource: rate.source,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to process supplier quote.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
