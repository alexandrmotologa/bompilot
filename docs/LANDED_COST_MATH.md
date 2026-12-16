# Landed-Cost and Allocation Math

## 1. Unit and FX Normalization

Given a supplier quote line offering pack quantity $U_{\text{pack}} > 0$ base units at quoted price $P_{\text{quote}} > 0$ in currency $C$:

$$\text{BaseExPriceEUR} = \frac{P_{\text{quote}} \cdot \text{FX}(C \to \text{EUR})}{U_{\text{pack}}}$$

Weight-quoted lines (`kg`, `g`, `lb`) convert to base discrete units (`pcs`) when `unitWeightKg > 0` is defined on the target BOM item:

$$\text{UnitsPerQuotePack} = \frac{\text{PackWeightKg}}{\text{UnitWeightKg}}$$

If a quote mixes weight and discrete units without a valid `unitWeightKg`, the line returns an explicit UOM conversion error instead of silent zeroing.

## 2. Incoterms Freight, Duty, and Clearance

For Incoterm $T \in \{\text{EXW}, \text{FOB}, \text{CIF}, \text{DDP}\}$:

- **Freight Adder per Unit**: `unitWeightKg * freightPerKgEUR(T)`
  - `EXW`: Origin pickup + main haulage + cargo insurance (highest buyer freight exposure).
  - `FOB`: Main haulage + cargo insurance from port of loading.
  - `CIF`: Zero main haulage (seller-paid to destination port).
  - `DDP`: Zero buyer freight, clearance, or import duty (seller-paid to destination dock).
- **Clearance Fee Allocated per Unit**: `clearanceFeeEUR(T) / effectiveOrderQty`
- **Customs Duty per Unit**: For `EXW`, `FOB`, and `CIF`, duty applies to the CIF customs valuation base `(BaseExPriceEUR + FreightAdder)`:
  $$\text{DutyPerUnitEUR} = (\text{BaseExPriceEUR} + \text{FreightAdder}) \cdot \text{DutyRate}(\text{HSCode})$$
  For `DDP`, `DutyPerUnitEUR = 0` because import duty is included in the supplier quote.

$$\text{LandedUnitCostEUR} = \text{BaseExPriceEUR} + \text{FreightAdder} + \text{ClearancePerUnit} + \text{DutyPerUnitEUR}$$

## 3. MOQ Excess Carry Cost

When a vendor's Minimum Order Quantity $M$ exceeds required demand $Q_{\text{need}}$:

$$\text{EffectiveUnitCostEUR} = \frac{M \cdot \text{LandedUnitCostEUR}}{Q_{\text{need}}}$$

The incremental carry penalty per required unit is `(EffectiveUnitCostEUR - LandedUnitCostEUR)`. If the Buyer enables surplus inventory credit, only `LandedUnitCostEUR` ranks the quote while `surplusUnits = M - Q_need` remains visible.

## 4. Lead-Time SLA and Split-Award Solver

Each quote line computes arrival date from `orderDate + leadBusinessDays + transitDays(T)` and compares it against the BOM `needByDate` (`SLA_ON_TIME` vs. `SLA_LATE_RISK` with exact days late).

- **Lowest Total Landed Cost**: Selects the minimum `EffectiveUnitCostEUR` vendor per SKU.
- **Fastest Guaranteed Delivery**: Minimizes days late (tie-breaking on lowest effective unit cost).
- **Resilient Dual-Source Split (70/30)**: Caps primary vendor allocation at 70% on critical A-tier SKUs when a verified secondary vendor exists within `(1 + premiumCapPct / 100) * primaryCost` and meets MOQ feasibility.
