<p align="center">
  <img src="docs/images/logo.png?raw=true" alt="bompilot Albatross Logo" width="130" style="border-radius: 24px;" />
</p>

<h1 align="center">bompilot</h1>

<p align="center">
  Wholesale and manufacturing RFQ-to-Landed-Cost normalizer, Incoterms and UOM solver, and multi-supplier BOM allocation optimizer.
</p>

<p align="center">
  <a href="https://bompilot.vercel.app">Live App</a> &bull;
  <a href="docs/ARCHITECTURE.md">Architecture</a> &bull;
  <a href="docs/LANDED_COST_MATH.md">Landed-Cost Math</a> &bull;
  <a href="docs/supabase_schema.sql">Supabase Schema</a> &bull;
  <a href="LICENSE">MIT License</a>
</p>

## Demo

<p align="center">
  <img src="docs/images/bompilot_demo.gif?raw=true" alt="bompilot live procurement walkthrough" width="900" />
</p>

## Problem

Manufacturing and wholesale buyers receive supplier quotes in incompatible units (`$18.50 / kg` in 25 kg drums vs. `EUR 410 / case of 24`), mixed currencies, and mixed Incoterms (`EXW`, `FOB`, `CIF`, `DDP`). Comparing quoted face prices directly ignores 14% to 35% in freight, cargo insurance, customs clearance, import duties, and Minimum Order Quantity (MOQ) carry waste.

## Ecosystem Positioning (0% Overlap)

`bompilot` handles pre-PO physical Bill of Materials (BOM) quoting and supplier award allocation alongside companion repositories:

- [brief2scope](https://github.com/alexandrmotologa/brief2scope): Agency and software scoping (WBS hours, margin tiers, SOW export).
- [reconcileai](https://github.com/alexandrmotologa/reconcileai): Post-PO accounts payable 3-way matching (invoices vs. POs vs. packing slips).
- [vendorintake](https://github.com/alexandrmotologa/vendorintake): Pre-purchase SaaS and AI vendor governance (GDPR DPA and InfoSec gates).
- [skupilot](https://github.com/alexandrmotologa/skupilot): E-commerce product catalog enrichment for retail marketplaces.
- `bompilot`: Pre-PO physical goods BOM quote normalization, Incoterms landed-cost math, lead-time SLA verification, and 70/30 dual-source award splitting.

## Core Capabilities

- **Command Center (`/`):** Opens directly with the EXW vs. DDP Landed-Cost Delta Bar (separating freight/duty from MOQ carry across SKUs) paired with the Single-Source vs. Split 70/30 vs. Fastest SLA strategy switcher, Autopilot checks, Human Verification Gate, and `#supply-chain-awards` Outbox.
- **RFQ Matrix (`/rfq`):** Ingests supplier quotes (`PDF` via `unpdf`, `CSV`, `TSV`, `TXT`, `MD` up to 4 MB), normalizes packaging units (`pcs`, `case`, `pallet`, `kg`, `g`, `lb`) and FX currencies into `LandedUnitCostEUR`, edits target BOM quantities/tiers inline, and links extracted values to verbatim source snippets.
- **Split Optimizer (`/optimizer`):** Switches interactively between `Lowest Total Cost`, `Fastest On-Time`, and `Resilient 70/30 Split` (preferring on-time secondary suppliers within a configurable 0% to 25% premium tolerance), blocks Buyer Sign-Off on unverified anchors, and exports vendor-split PO `.csv` files, `.md` briefs, and printable A4 sheets.
- **Incoterms & FX Rules (`/rules`):** Configures freight per kg, insurance %, clearance fees, transit days, FX multipliers, HS tariff duty rates, and SLA target dates with RFC-4180 formula-safe CSV matrix export.

## Screenshots

| Command Center (`/`) | RFQ Landed-Cost Matrix (`/rfq`) |
|---|---|
| ![Command Center](docs/images/command_center.png?raw=true) | ![RFQ Matrix](docs/images/rfq_matrix.png?raw=true) |

| Split-Award Optimizer (`/optimizer`) | Incoterms & FX Rules (`/rules`) |
|---|---|
| ![Split Optimizer](docs/images/split_optimizer.png?raw=true) | ![Rules Matrix](docs/images/rules_matrix.png?raw=true) |

<p align="center">
  <img src="docs/images/mobile_responsive.png?raw=true" alt="bompilot responsive mobile view" width="320" />
</p>

## Tech Stack

- Next.js 16 (App Router, React 19, TypeScript)
- Tailwind CSS v4 (Industrial Blueprint theme: `#F1F5F9` drafting grid, `#0284C7` Cobalt, `#EA580C` Safety Orange)
- Zod, `unpdf`, `@phosphor-icons/react`
- Supabase Postgres (`bompilot_*` isolated tables with RLS and per-session workspace scoping) and `localStorage` fallback
- Vitest

## Quick Start

```bash
npm install
cp .env.example .env.local
npm run dev
```

Run tests, typechecks, linter, and production build:

```bash
npm run test
npm run typecheck
npm run lint
npm run build
```

## License

MIT
