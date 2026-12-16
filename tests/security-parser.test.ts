import { describe, expect, it } from "vitest";
import { parseQuoteDeterministically } from "@/lib/ai/fallback";
import { checkAiExtractionRateLimit } from "@/lib/ai/rate-limit";
import { SEED_BOM_ITEMS } from "@/lib/domain/seed";
import { escapeCsvCell, validateWebhookUrl } from "@/lib/utils/security";

describe("Deterministic Quote Parser", () => {
  it("parses CSV supplier tables with mixed units and missing Incoterms", () => {
    const csv = [
      "SKU,Description,Price,Currency,Unit,PackSize,Incoterm,MOQ,LeadDays",
      "ENC-AL6061-01,Housing,14.20,USD,pcs,1,FOB,200,15",
      "CON-M12-05,Connector,82.00,EUR,case,24,,480,10",
    ].join("\n");

    const quote = parseQuoteDeterministically({
      rawText: csv,
      vendorName: "Adriatic Precision",
      vendorCountry: "HR",
      quoteRef: "ADR-2026-01",
      bomItems: SEED_BOM_ITEMS,
    });

    expect(quote.extractionSource).toBe("deterministic");
    expect(quote.lines).toHaveLength(2);
    expect(quote.lines[0].incoterm).toBe("FOB");
    expect(quote.lines[0].incotermConfirmed).toBe(true);
    expect(quote.lines[1].packSize).toBe(24);
    expect(quote.lines[1].incoterm).toBe("EXW");
    expect(quote.lines[1].incotermConfirmed).toBe(false);
  });

  it("parses pipe-delimited supplier email quotes and anchors verbatim values", () => {
    const email = [
      "Vendor: Nordic Fasteners AB",
      "Quote Ref: NF-8812",
      "FST-M4SS-06 | Socket Cap Screw | EUR 21.50 / kg | DDP | MOQ 1000 pcs | Lead 9 business days",
    ].join("\n");

    const quote = parseQuoteDeterministically({
      rawText: email,
      bomItems: SEED_BOM_ITEMS,
    });

    expect(quote.vendorName).toBe("Nordic Fasteners AB");
    expect(quote.lines).toHaveLength(1);
    expect(quote.lines[0].quoteUnit).toBe("kg");
    expect(quote.lines[0].anchors.unitPrice.verified).toBe(true);
    expect(quote.lines[0].anchors.incoterm.verified).toBe(true);
  });
});

describe("Security, Anti-SSRF & CSV Formula Guards", () => {
  it("blocks private, loopback, metadata, and non-HTTPS webhook URLs", () => {
    expect(validateWebhookUrl("http://hooks.example.com/a").valid).toBe(false);
    expect(validateWebhookUrl("https://127.0.0.1/hook").valid).toBe(false);
    expect(validateWebhookUrl("https://169.254.169.254/latest/meta-data").valid).toBe(false);
    expect(validateWebhookUrl("https://10.0.0.5/hook").valid).toBe(false);
    expect(validateWebhookUrl("https://localhost/hook").valid).toBe(false);
    expect(validateWebhookUrl("https://user:pass@hooks.slack.com/services/a").valid).toBe(false);
    expect(validateWebhookUrl("https://hooks.slack.com/services/T00/B00/XXX").valid).toBe(true);
  });

  it("neutralizes spreadsheet formula injection in CSV exports", () => {
    expect(escapeCsvCell("=CMD('calc')")).toBe("'=CMD('calc')");
    expect(escapeCsvCell("+SUM(A1:A2)")).toBe("'+SUM(A1:A2)");
    expect(escapeCsvCell("-1+1")).toBe("'-1+1");
    expect(escapeCsvCell("@evil")).toBe("'@evil");
    expect(escapeCsvCell('Vendor "A", Inc.')).toBe('"Vendor ""A"", Inc."');
  });

  it("enforces burst rate limit after 5 requests per 2 minutes", async () => {
    const ip = `203.0.113.${Math.floor(Math.random() * 200) + 10}`;
    for (let i = 0; i < 5; i++) {
      const res = await checkAiExtractionRateLimit(ip);
      expect(res.allowed).toBe(true);
    }
    const blocked = await checkAiExtractionRateLimit(ip);
    expect(blocked.allowed).toBe(false);
  });
});
