import type { AnchorField, SupplierQuoteLine, VerbatimAnchor } from "./types";

function buildSnippet(
  rawText: string,
  index: number,
  matchLen: number
): { snippet: string; startIndex: number; endIndex: number } {
  const start = Math.max(0, index - 24);
  const end = Math.min(rawText.length, index + matchLen + 24);
  return {
    snippet: rawText.slice(start, end).replace(/\s+/g, " ").trim(),
    startIndex: index,
    endIndex: index + matchLen,
  };
}

function findNumberVariants(value: number): string[] {
  const rounded2 = value.toFixed(2);
  const rounded3 = value.toFixed(3);
  const plain = String(value);
  const withComma = rounded2.replace(".", ",");
  const candidates = new Set<string>([plain, rounded2, rounded3, withComma]);
  if (Number.isInteger(value)) {
    candidates.add(value.toLocaleString("en-US"));
  }
  return Array.from(candidates);
}

/**
 * Verifies whether a field value appears verbatim inside the supplier's raw quote text.
 * Unverified fields require manual Buyer confirmation prior to award sign-off.
 */
export function findVerbatimAnchor(
  rawText: string,
  field: AnchorField,
  value: string | number
): VerbatimAnchor {
  const rawValue = String(value);
  if (!rawText.trim()) {
    return {
      field,
      rawValue,
      snippet: "",
      startIndex: -1,
      endIndex: -1,
      verified: false,
    };
  }

  const lower = rawText.toLowerCase();

  if (field === "incoterm") {
    const token = rawValue.toLowerCase();
    const regex = new RegExp(`\\b${token}\\b`, "i");
    const match = regex.exec(rawText);
    if (match && match.index !== undefined) {
      const ctx = buildSnippet(rawText, match.index, match[0].length);
      return {
        field,
        rawValue,
        snippet: ctx.snippet,
        startIndex: ctx.startIndex,
        endIndex: ctx.endIndex,
        verified: true,
      };
    }
    return {
      field,
      rawValue,
      snippet: "",
      startIndex: -1,
      endIndex: -1,
      verified: false,
    };
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    const variants = findNumberVariants(value);
    for (const candidate of variants) {
      const idx = lower.indexOf(candidate.toLowerCase());
      if (idx !== -1) {
        const ctx = buildSnippet(rawText, idx, candidate.length);
        return {
          field,
          rawValue,
          snippet: ctx.snippet,
          startIndex: ctx.startIndex,
          endIndex: ctx.endIndex,
          verified: true,
        };
      }
    }
  } else {
    const idx = lower.indexOf(rawValue.toLowerCase());
    if (idx !== -1) {
      const ctx = buildSnippet(rawText, idx, rawValue.length);
      return {
        field,
        rawValue,
        snippet: ctx.snippet,
        startIndex: ctx.startIndex,
        endIndex: ctx.endIndex,
        verified: true,
      };
    }
  }

  return {
    field,
    rawValue,
    snippet: "",
    startIndex: -1,
    endIndex: -1,
    verified: false,
  };
}

export function anchorQuoteLine(
  rawText: string,
  line: Omit<SupplierQuoteLine, "anchors">
): SupplierQuoteLine {
  return {
    ...line,
    anchors: {
      unitPrice: findVerbatimAnchor(rawText, "unitPrice", line.quotedPrice),
      moq: findVerbatimAnchor(rawText, "moq", line.moqBaseUnits),
      incoterm: findVerbatimAnchor(rawText, "incoterm", line.incoterm),
      leadTime: findVerbatimAnchor(rawText, "leadTime", line.leadTimeBusinessDays),
    },
  };
}

export function lineHasUnverifiedAnchors(line: SupplierQuoteLine): boolean {
  if (!line.incotermConfirmed) return true;
  return Object.values(line.anchors).some((a) => !a.verified);
}
