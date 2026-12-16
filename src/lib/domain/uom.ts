import type { BomItem, UomUnit } from "./types";

const KG_PER_LB = 0.45359237;
const KG_PER_G = 0.001;

export interface UomConversionResult {
  ok: boolean;
  unitsPerQuotePack: number;
  error?: string;
}

function isWeightUnit(unit: UomUnit): boolean {
  return unit === "kg" || unit === "g" || unit === "lb";
}

function weightToKg(unit: UomUnit, amount: number): number {
  switch (unit) {
    case "kg":
      return amount;
    case "g":
      return amount * KG_PER_G;
    case "lb":
      return amount * KG_PER_LB;
    default:
      return 0;
  }
}

/**
 * Converts a supplier quote's unit and packSize into base units matching the target BOM item.
 * Prevents silent division-by-zero or missing weight conversions by returning an explicit error.
 */
export function convertQuotePackToBaseUnits(
  quoteUnit: UomUnit,
  packSize: number,
  bomItem: Pick<BomItem, "baseUnit" | "unitWeightKg" | "sku">
): UomConversionResult {
  if (!Number.isFinite(packSize) || packSize <= 0) {
    return {
      ok: false,
      unitsPerQuotePack: 0,
      error: `Invalid pack size (${packSize}) for SKU ${bomItem.sku}.`,
    };
  }

  if (bomItem.baseUnit === "kg") {
    if (isWeightUnit(quoteUnit)) {
      const kg = weightToKg(quoteUnit, packSize);
      return { ok: true, unitsPerQuotePack: kg };
    }
    if (!Number.isFinite(bomItem.unitWeightKg) || bomItem.unitWeightKg <= 0) {
      return {
        ok: false,
        unitsPerQuotePack: 0,
        error: `Cannot convert ${quoteUnit} to kg for ${bomItem.sku} without unitWeightKg > 0.`,
      };
    }
    return {
      ok: true,
      unitsPerQuotePack: packSize * bomItem.unitWeightKg,
    };
  }

  // Target BOM item baseUnit is "pcs"
  if (quoteUnit === "pcs" || quoteUnit === "case" || quoteUnit === "pallet") {
    return { ok: true, unitsPerQuotePack: packSize };
  }

  // Weight-quoted unit (kg, g, lb) -> discrete pieces requires unitWeightKg > 0
  if (!Number.isFinite(bomItem.unitWeightKg) || bomItem.unitWeightKg <= 0) {
    return {
      ok: false,
      unitsPerQuotePack: 0,
      error: `Cannot convert ${quoteUnit} to pcs for ${bomItem.sku}: missing unitWeightKg.`,
    };
  }

  const packKg = weightToKg(quoteUnit, packSize);
  const piecesPerPack = packKg / bomItem.unitWeightKg;
  if (!Number.isFinite(piecesPerPack) || piecesPerPack <= 0) {
    return {
      ok: false,
      unitsPerQuotePack: 0,
      error: `Invalid weight conversion for ${bomItem.sku}.`,
    };
  }

  return { ok: true, unitsPerQuotePack: piecesPerPack };
}
