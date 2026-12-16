import crypto from "node:crypto";
import { anchorQuoteLine } from "@/lib/domain/quote-verifier";
import type {
  BomItem,
  CurrencyCode,
  IncotermCode,
  SupplierQuote,
  SupplierQuoteLine,
  UomUnit,
} from "@/lib/domain/types";

function detectCurrency(text: string): CurrencyCode {
  const upper = text.toUpperCase();
  if (/\bUSD\b|\$/i.test(upper)) return "USD";
  if (/\bGBP\b|£/i.test(upper)) return "GBP";
  if (/\bCNY\b|\bRMB\b|¥/i.test(upper)) return "CNY";
  if (/\bTRY\b|₺/i.test(upper)) return "TRY";
  if (/\bPLN\b/i.test(upper)) return "PLN";
  return "EUR";
}

function detectIncoterm(text: string): { incoterm: IncotermCode; confirmed: boolean } {
  const match = /\b(EXW|FOB|CIF|DDP)\b/i.exec(text);
  if (!match) {
    return { incoterm: "EXW", confirmed: false };
  }
  return {
    incoterm: match[1].toUpperCase() as IncotermCode,
    confirmed: true,
  };
}

function detectUnitAndPack(text: string): { quoteUnit: UomUnit; packSize: number } {
  const drumMatch = /(\d+(?:\.\d+)?)\s*(kg|g|lb)\s*(?:drum|bag|box|pack|reel|carton)?/i.exec(text);
  if (drumMatch && /\b(drum|bag|pack|reel|carton)\b/i.test(drumMatch[0])) {
    return {
      quoteUnit: drumMatch[2].toLowerCase() as UomUnit,
      packSize: Math.max(0.001, Number.parseFloat(drumMatch[1])),
    };
  }

  const caseMatch = /(?:case|box|carton)\s*(?:of|-|:)?\s*(\d+)/i.exec(text);
  if (caseMatch) {
    return {
      quoteUnit: "case",
      packSize: Math.max(1, Number.parseInt(caseMatch[1], 10)),
    };
  }

  const palletMatch = /pallet\s*(?:of|-|:)?\s*(\d+)/i.exec(text);
  if (palletMatch) {
    return {
      quoteUnit: "pallet",
      packSize: Math.max(1, Number.parseInt(palletMatch[1], 10)),
    };
  }

  if (/\/\s*kg\b|\bper\s+kg\b/i.test(text)) return { quoteUnit: "kg", packSize: 1 };
  if (/\/\s*g\b|\bper\s+g\b/i.test(text)) return { quoteUnit: "g", packSize: 1 };
  if (/\/\s*lb\b|\bper\s+lb\b/i.test(text)) return { quoteUnit: "lb", packSize: 1 };
  if (/\/\s*case\b/i.test(text)) return { quoteUnit: "case", packSize: 24 };
  if (/\/\s*pallet\b/i.test(text)) return { quoteUnit: "pallet", packSize: 480 };

  return { quoteUnit: "pcs", packSize: 1 };
}

function detectPrice(text: string): number | null {
  const currencyFirst = /(?:EUR|USD|GBP|CNY|TRY|PLN|[$€£¥₺])\s*(\d+(?:[.,]\d{1,4})?)/i.exec(text);
  if (currencyFirst) {
    const val = Number.parseFloat(currencyFirst[1].replace(",", "."));
    if (Number.isFinite(val) && val > 0) return val;
  }

  const perUnit = /(\d+(?:[.,]\d{1,4})?)\s*(?:EUR|USD|GBP|CNY|TRY|PLN)?\s*\/\s*(?:pcs|pc|ea|unit|kg|g|lb|case|pallet)/i.exec(
    text
  );
  if (perUnit) {
    const val = Number.parseFloat(perUnit[1].replace(",", "."));
    if (Number.isFinite(val) && val > 0) return val;
  }

  return null;
}

function detectMoq(text: string): number {
  const match = /\b(?:MOQ|min(?:\.|imum)?\s*(?:order|qty))\s*[:=]?\s*(\d+)/i.exec(text);
  if (match) {
    const val = Number.parseInt(match[1], 10);
    if (Number.isFinite(val) && val > 0) return val;
  }
  return 100;
}

function detectLeadTimeDays(text: string): number {
  const daysMatch = /(?:lead(?:\s*time)?|delivery)\s*[:=]?\s*(\d+)\s*(?:business\s*)?days?/i.exec(
    text
  );
  if (daysMatch) {
    const val = Number.parseInt(daysMatch[1], 10);
    if (Number.isFinite(val) && val >= 0) return val;
  }
  const weeksMatch = /(?:lead(?:\s*time)?|delivery)\s*[:=]?\s*(\d+)\s*weeks?/i.exec(text);
  if (weeksMatch) {
    const val = Number.parseInt(weeksMatch[1], 10) * 5;
    if (Number.isFinite(val) && val >= 0) return val;
  }
  return 12;
}

function splitCsvRow(row: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < row.length; i++) {
    const ch = row[i];
    if (ch === '"') {
      if (inQuotes && row[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function tryParseCsvLines(
  rawText: string,
  bomItems: BomItem[]
): SupplierQuoteLine[] | null {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return null;

  const first = lines[0];
  const delimiter = first.includes("\t") ? "\t" : first.includes(",") ? "," : "";
  if (!delimiter) return null;

  const headers = splitCsvRow(first, delimiter).map((h) => h.toLowerCase());
  const skuIdx = headers.findIndex((h) => h.includes("sku") || h.includes("part"));
  const priceIdx = headers.findIndex((h) => h.includes("price") || h.includes("cost") || h.includes("rate"));
  if (skuIdx === -1 || priceIdx === -1) return null;

  const descIdx = headers.findIndex((h) => h.includes("desc") || h.includes("name"));
  const currIdx = headers.findIndex((h) => h.includes("curr"));
  const unitIdx = headers.findIndex((h) => h.includes("unit") || h.includes("uom"));
  const packIdx = headers.findIndex((h) => h.includes("pack"));
  const incotermIdx = headers.findIndex((h) => h.includes("incoterm") || h.includes("term"));
  const moqIdx = headers.findIndex((h) => h.includes("moq") || h.includes("min"));
  const leadIdx = headers.findIndex((h) => h.includes("lead") || h.includes("days"));

  const bomBySku = new Map(bomItems.map((b) => [b.sku.toUpperCase(), b]));
  const parsed: SupplierQuoteLine[] = [];

  for (let r = 1; r < lines.length; r++) {
    const cols = splitCsvRow(lines[r], delimiter);
    const rawSku = (cols[skuIdx] ?? "").trim().toUpperCase();
    const rawPrice = Number.parseFloat((cols[priceIdx] ?? "").replace(/[^0-9.,]/g, "").replace(",", "."));
    if (!rawSku || !Number.isFinite(rawPrice) || rawPrice <= 0) continue;

    const bomMatch = bomBySku.get(rawSku);
    const currText = currIdx >= 0 ? cols[currIdx] ?? "" : lines[r];
    const currency = detectCurrency(currText);
    const unitInfo =
      unitIdx >= 0
        ? detectUnitAndPack(`${cols[unitIdx] ?? ""} ${packIdx >= 0 ? cols[packIdx] ?? "" : ""}`)
        : detectUnitAndPack(lines[r]);
    const packOverride =
      packIdx >= 0 ? Number.parseFloat(cols[packIdx] ?? "") : Number.NaN;
    const packSize =
      Number.isFinite(packOverride) && packOverride > 0
        ? packOverride
        : unitInfo.packSize;

    const termCheck = detectIncoterm(incotermIdx >= 0 ? cols[incotermIdx] ?? "" : lines[r]);
    const moqVal = moqIdx >= 0 ? Number.parseInt(cols[moqIdx] ?? "", 10) : detectMoq(lines[r]);
    const leadVal = leadIdx >= 0 ? Number.parseInt(cols[leadIdx] ?? "", 10) : detectLeadTimeDays(lines[r]);

    parsed.push(
      anchorQuoteLine(rawText, {
        id: `ql-det-${crypto.randomUUID().slice(0, 8)}`,
        sku: rawSku,
        description:
          (descIdx >= 0 ? cols[descIdx] : "") || bomMatch?.name || rawSku,
        quotedPrice: rawPrice,
        currency,
        quoteUnit: unitInfo.quoteUnit,
        packSize,
        incoterm: termCheck.incoterm,
        incotermConfirmed: termCheck.confirmed,
        moqBaseUnits: Number.isFinite(moqVal) && moqVal > 0 ? moqVal : 100,
        leadTimeBusinessDays:
          Number.isFinite(leadVal) && leadVal >= 0 ? leadVal : 12,
        buyerConfirmed: termCheck.confirmed,
      })
    );
  }

  return parsed.length > 0 ? parsed : null;
}

export function parseQuoteDeterministically(params: {
  rawText: string;
  vendorName?: string;
  vendorCountry?: string;
  quoteRef?: string;
  bomItems: BomItem[];
}): SupplierQuote {
  const { rawText, bomItems } = params;

  const vendorMatch = /(?:vendor|supplier|from)\s*[:=]\s*([^\n|]+)/i.exec(rawText);
  const refMatch = /(?:quote(?:\s*ref)?|quotation|offer)\s*[:=#]?\s*([A-Z0-9-]{4,24})/i.exec(
    rawText
  );

  const vendorName =
    params.vendorName?.trim() ||
    vendorMatch?.[1]?.trim() ||
    "Uploaded Supplier Quote";
  const vendorCountry = params.vendorCountry?.trim().toUpperCase().slice(0, 2) || "INTL";
  const quoteRef =
    params.quoteRef?.trim() ||
    refMatch?.[1]?.trim() ||
    `QT-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

  const csvLines = tryParseCsvLines(rawText, bomItems);
  if (csvLines) {
    return {
      id: `q-${crypto.randomUUID().slice(0, 8)}`,
      vendorName,
      vendorCountry,
      quoteRef,
      rawText,
      extractionSource: "deterministic",
      extractionProvider: "deterministic-csv",
      lines: csvLines,
      createdAt: new Date().toISOString(),
    };
  }

  const textLines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const extracted: SupplierQuoteLine[] = [];

  for (const row of textLines) {
    const skuPattern = /\b([A-Z]{2,5}-[A-Z0-9]{2,8}-\d{1,3})\b/.exec(row);
    const matchedBom =
      (skuPattern &&
        bomItems.find((b) => b.sku.toUpperCase() === skuPattern[1].toUpperCase())) ||
      bomItems.find(
        (b) =>
          row.toUpperCase().includes(b.sku.toUpperCase()) ||
          row.toLowerCase().includes(b.name.toLowerCase().slice(0, 14))
      );

    const sku = skuPattern?.[1]?.toUpperCase() ?? matchedBom?.sku;
    if (!sku) continue;

    const quotedPrice = detectPrice(row);
    if (!quotedPrice) continue;

    const currency = detectCurrency(row);
    const unitInfo = detectUnitAndPack(row);
    const termCheck = detectIncoterm(row);
    const moqBaseUnits = detectMoq(row);
    const leadTimeBusinessDays = detectLeadTimeDays(row);

    extracted.push(
      anchorQuoteLine(rawText, {
        id: `ql-det-${crypto.randomUUID().slice(0, 8)}`,
        sku,
        description: matchedBom?.name ?? sku,
        quotedPrice,
        currency,
        quoteUnit: unitInfo.quoteUnit,
        packSize: unitInfo.packSize,
        incoterm: termCheck.incoterm,
        incotermConfirmed: termCheck.confirmed,
        moqBaseUnits,
        leadTimeBusinessDays,
        buyerConfirmed: termCheck.confirmed,
        notes: termCheck.confirmed
          ? undefined
          : "Incoterm omitted in quote line; defaulted conservatively to EXW.",
      })
    );
  }

  return {
    id: `q-${crypto.randomUUID().slice(0, 8)}`,
    vendorName,
    vendorCountry,
    quoteRef,
    rawText,
    extractionSource: "deterministic",
    extractionProvider: "deterministic-regex",
    lines: extracted,
    createdAt: new Date().toISOString(),
  };
}
