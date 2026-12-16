"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowCounterClockwise,
  CaretDown,
  CaretUp,
  CheckCircle,
  Eye,
  FileArrowUp,
  MagnifyingGlass,
  Plus,
  Trash,
  X,
} from "@phosphor-icons/react";
import { ActionLoader } from "@/components/shared/ActionLoader";
import { CostBreakdownBar } from "@/components/shared/CostBreakdownBar";
import { HitlBadge } from "@/components/shared/HitlBadge";
import type { CriticalityTier, IncotermCode, NormalizedQuoteLine } from "@/lib/domain/types";
import { useWorkspace } from "@/lib/storage/store";

export default function RfqMatrixPage() {
  const {
    workspace,
    normalizedLines,
    byok,
    addParsedQuote,
    removeQuote,
    confirmQuoteLine,
    updateBomItem,
    addBomItem,
    resetWorkspace,
    pushToast,
  } = useWorkspace();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [vendorName, setVendorName] = useState("");
  const [vendorCountry, setVendorCountry] = useState("");
  const [quoteRef, setQuoteRef] = useState("");
  const [rawText, setRawText] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [parsing, setParsing] = useState(false);

  const [bomOpen, setBomOpen] = useState(false);
  const [newSku, setNewSku] = useState("");
  const [newName, setNewName] = useState("");
  const [newQty, setNewQty] = useState("200");
  const [newWeight, setNewWeight] = useState("0.5");
  const [newTier, setNewTier] = useState<CriticalityTier>("A");

  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<
    "ALL" | "TIER_A" | "UNVERIFIED" | "LATE"
  >("ALL");
  const [proofLine, setProofLine] = useState<NormalizedQuoteLine | null>(null);
  const [overrideIncoterm, setOverrideIncoterm] = useState<IncotermCode>("EXW");

  function openProofModal(line: NormalizedQuoteLine) {
    setOverrideIncoterm(line.incoterm);
    setProofLine(line);
  }

  useEffect(() => {
    if (!proofLine) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setProofLine(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [proofLine]);

  const bomBySku = useMemo(
    () => new Map(workspace.bomItems.map((b) => [b.sku, b])),
    [workspace.bomItems]
  );

  const filteredLines = useMemo(() => {
    const q = search.trim().toLowerCase();
    return normalizedLines.filter((line) => {
      const bom = bomBySku.get(line.sku);
      if (filterMode === "TIER_A" && bom?.tier !== "A") return false;
      if (filterMode === "UNVERIFIED" && (!line.hasUnverifiedAnchors || line.buyerConfirmed)) {
        return false;
      }
      if (filterMode === "LATE" && line.daysLate <= 0) return false;
      if (!q) return true;
      return (
        line.sku.toLowerCase().includes(q) ||
        (bom?.name ?? "").toLowerCase().includes(q) ||
        line.vendorName.toLowerCase().includes(q) ||
        line.incoterm.toLowerCase().includes(q)
      );
    });
  }, [normalizedLines, bomBySku, filterMode, search]);

  async function handleUploadQuote(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile && rawText.trim().length < 5) {
      pushToast({
        tone: "warning",
        title: "Missing quote input",
        detail: "Upload a PDF, CSV, or TXT file or paste supplier quote lines.",
      });
      return;
    }

    setParsing(true);
    try {
      const headers: Record<string, string> = {
        "x-bompilot-provider": byok.provider,
      };
      if (byok.apiKey.trim()) {
        headers["x-bompilot-api-key"] = byok.apiKey.trim();
      }

      let res: Response;
      if (selectedFile) {
        const form = new FormData();
        form.append("file", selectedFile);
        if (vendorName.trim()) form.append("vendorName", vendorName.trim());
        if (vendorCountry.trim()) form.append("vendorCountry", vendorCountry.trim());
        if (quoteRef.trim()) form.append("quoteRef", quoteRef.trim());
        form.append("bomItems", JSON.stringify(workspace.bomItems));
        res = await fetch("/api/ai/parse-quote", {
          method: "POST",
          headers,
          body: form,
        });
      } else {
        res = await fetch("/api/ai/parse-quote", {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({
            rawText: rawText.trim(),
            vendorName: vendorName.trim() || undefined,
            vendorCountry: vendorCountry.trim() || undefined,
            quoteRef: quoteRef.trim() || undefined,
            bomItems: workspace.bomItems,
          }),
        });
      }

      const data = (await res.json()) as {
        quote?: Parameters<typeof addParsedQuote>[0];
        fallbackReason?: string;
        error?: string;
      };

      if (!res.ok || !data.quote) {
        pushToast({
          tone: "error",
          title: "Quote extraction failed",
          detail: data.error ?? "Could not extract valid SKU lines.",
        });
        return;
      }

      addParsedQuote(data.quote, data.fallbackReason);
      setVendorName("");
      setVendorCountry("");
      setQuoteRef("");
      setRawText("");
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    } catch {
      pushToast({
        tone: "error",
        title: "Quote upload error",
        detail: "Failed to reach /api/ai/parse-quote.",
      });
    } finally {
      setParsing(false);
    }
  }

  function handleAddBomLine(e: React.FormEvent) {
    e.preventDefault();
    const qty = Number.parseInt(newQty, 10);
    const weight = Number.parseFloat(newWeight);
    if (!newSku.trim() || !newName.trim() || !Number.isFinite(qty) || qty <= 0) {
      pushToast({
        tone: "warning",
        title: "Invalid BOM line",
        detail: "Provide SKU, part name, and a positive required quantity.",
      });
      return;
    }
    const ok = addBomItem({
      sku: newSku.trim().toUpperCase(),
      name: newName.trim(),
      hsCode: "7616.99",
      requiredQty: qty,
      baseUnit: "pcs",
      unitWeightKg: Number.isFinite(weight) && weight >= 0 ? weight : 0.2,
      tier: newTier,
    });
    if (ok) {
      setNewSku("");
      setNewName("");
    }
  }

  const proofQuote = proofLine
    ? workspace.quotes.find((q) => q.id === proofLine.quoteId) ?? null
    : null;

  return (
    <div className="space-y-5">
      {/* Header + Reset */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#CBD5E1] bg-white p-4">
        <div>
          <h1 className="font-heading text-xl font-bold text-slate-900">
            RFQ Intake & Landed-Cost Matrix
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Normalize supplier quotes across mixed units, FX currencies, MOQs, and Incoterms.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void resetWorkspace()}
          className="btn-nowrap btn-tactile inline-flex items-center gap-1.5 border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-[#0284C7] hover:text-[#0369A1]"
        >
          <ArrowCounterClockwise size={14} weight="bold" />
          <span>Reset 12-SKU Seed</span>
        </button>
      </div>

      {/* Intake Form */}
      <section className="border border-[#CBD5E1] bg-white p-4">
        <h2 className="mb-3 border-b border-[#CBD5E1] pb-2 font-heading text-base font-bold text-slate-900">
          Upload or Paste Supplier Quote
        </h2>
        <form onSubmit={handleUploadQuote} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <label htmlFor="quote-vendor" className="block text-xs font-semibold text-slate-800">
                Vendor Name (Optional)
              </label>
              <input
                id="quote-vendor"
                type="text"
                value={vendorName}
                onChange={(e) => setVendorName(e.target.value)}
                placeholder="e.g. Adriatic Precision d.o.o."
                className="w-full border border-[#64748B] bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-500"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="quote-country" className="block text-xs font-semibold text-slate-800">
                Country Code (Optional)
              </label>
              <input
                id="quote-country"
                type="text"
                maxLength={8}
                value={vendorCountry}
                onChange={(e) => setVendorCountry(e.target.value)}
                placeholder="DE, PL, CN, TR"
                className="w-full border border-[#64748B] bg-white px-3 py-1.5 font-mono-num text-sm text-slate-900 placeholder:text-slate-500"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="quote-ref" className="block text-xs font-semibold text-slate-800">
                Quote Reference (Optional)
              </label>
              <input
                id="quote-ref"
                type="text"
                value={quoteRef}
                onChange={(e) => setQuoteRef(e.target.value)}
                placeholder="QT-2026-409"
                className="w-full border border-[#64748B] bg-white px-3 py-1.5 font-mono-num text-sm text-slate-900 placeholder:text-slate-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <div className="space-y-1 lg:col-span-5">
              <label htmlFor="quote-file" className="block text-xs font-semibold text-slate-800">
                Quote File (PDF, CSV, TSV, TXT, MD up to 4 MB)
              </label>
              <input
                ref={fileInputRef}
                id="quote-file"
                type="file"
                accept=".pdf,.csv,.tsv,.txt,.md"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                className="w-full border border-[#64748B] bg-[#F8FAFC] px-3 py-2 text-xs text-slate-800 file:mr-3 file:border file:border-[#64748B] file:bg-white file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-slate-800"
              />
              {selectedFile && (
                <p className="font-mono-num text-xs text-[#0369A1]">
                  Selected: {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)
                </p>
              )}
            </div>

            <div className="space-y-1 lg:col-span-7">
              <label htmlFor="quote-raw-text" className="block text-xs font-semibold text-slate-800">
                Or Paste Supplier Email / Table Lines
              </label>
              <textarea
                id="quote-raw-text"
                rows={3}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="ENC-AL6061-01 | USD 12.80 / pcs | EXW | MOQ 200 pcs | Lead 15 business days"
                className="w-full border border-[#64748B] bg-white px-3 py-2 font-mono-num text-xs text-slate-900 placeholder:text-slate-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-wrap gap-2">
              {workspace.quotes.map((q) => (
                <span
                  key={q.id}
                  className="inline-flex max-w-full items-center gap-1.5 border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1 font-mono-num text-xs text-slate-800"
                >
                  <span className="truncate">{q.vendorName}</span>
                  <span className="shrink-0">({q.lines.length})</span>
                  {workspace.quotes.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove quote from ${q.vendorName}`}
                      onClick={() => removeQuote(q.id)}
                      className="shrink-0 text-slate-500 hover:text-[#C2410C]"
                    >
                      <Trash size={13} />
                    </button>
                  )}
                </span>
              ))}
            </div>

            <button
              type="submit"
              disabled={parsing}
              className="btn-nowrap btn-tactile inline-flex items-center gap-1.5 border border-[#0369A1] bg-[#0369A1] px-4 py-2 text-xs font-semibold text-white hover:bg-[#075985] disabled:opacity-60"
            >
              <FileArrowUp size={15} weight="bold" />
              <span>{parsing ? "Normalizing..." : "Parse & Normalize Quote"}</span>
            </button>
          </div>
        </form>

        {parsing && (
          <div className="mt-4">
            <ActionLoader label="Extracting quote lines and computing landed EUR costs..." rows={3} />
          </div>
        )}
      </section>

      {/* Collapsible Target BOM Schedule Editor */}
      <section className="border border-[#CBD5E1] bg-white p-4">
        <button
          type="button"
          aria-expanded={bomOpen}
          onClick={() => setBomOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-3 text-left"
        >
          <span className="font-heading text-base font-bold text-slate-900">
            Target BOM Schedule ({workspace.bomItems.length} SKUs)
          </span>
          <span className="btn-nowrap inline-flex items-center gap-1 border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1 text-xs font-semibold text-slate-800">
            {bomOpen ? <CaretUp size={14} /> : <CaretDown size={14} />}
            <span>{bomOpen ? "Hide BOM" : "Edit Quantities & SKUs"}</span>
          </span>
        </button>

        {bomOpen && (
          <div className="mt-4 space-y-4 border-t border-[#CBD5E1] pt-4">
            <form onSubmit={handleAddBomLine} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <div className="space-y-1 sm:col-span-3">
                <label htmlFor="new-bom-sku" className="block text-[11px] font-semibold text-slate-800">
                  SKU Code
                </label>
                <input
                  id="new-bom-sku"
                  type="text"
                  value={newSku}
                  onChange={(e) => setNewSku(e.target.value)}
                  placeholder="VALVE-SS316-13"
                  className="w-full border border-[#64748B] bg-white px-2.5 py-1.5 font-mono-num text-xs text-slate-900"
                />
              </div>
              <div className="space-y-1 sm:col-span-4">
                <label htmlFor="new-bom-name" className="block text-[11px] font-semibold text-slate-800">
                  Part Description
                </label>
                <input
                  id="new-bom-name"
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="SS316 Check Valve"
                  className="w-full border border-[#64748B] bg-white px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="new-bom-qty" className="block text-[11px] font-semibold text-slate-800">
                  Qty (pcs)
                </label>
                <input
                  id="new-bom-qty"
                  type="number"
                  min={1}
                  value={newQty}
                  onChange={(e) => setNewQty(e.target.value)}
                  className="w-full border border-[#64748B] bg-white px-2.5 py-1.5 font-mono-num text-xs text-slate-900"
                />
              </div>
              <div className="space-y-1 sm:col-span-1">
                <label htmlFor="new-bom-weight" className="block text-[11px] font-semibold text-slate-800">
                  kg/u
                </label>
                <input
                  id="new-bom-weight"
                  type="number"
                  step="0.01"
                  min={0}
                  value={newWeight}
                  onChange={(e) => setNewWeight(e.target.value)}
                  className="w-full border border-[#64748B] bg-white px-2 py-1.5 font-mono-num text-xs text-slate-900"
                />
              </div>
              <div className="flex items-end gap-2 sm:col-span-2">
                <select
                  aria-label="New BOM SKU tier"
                  value={newTier}
                  onChange={(e) => setNewTier(e.target.value as CriticalityTier)}
                  className="border border-[#64748B] bg-white px-2 py-1.5 font-mono-num text-xs text-slate-900"
                >
                  <option value="A">Tier A</option>
                  <option value="B">Tier B</option>
                  <option value="C">Tier C</option>
                </select>
                <button
                  type="submit"
                  className="btn-nowrap btn-tactile inline-flex flex-1 items-center justify-center gap-1 border border-[#0369A1] bg-[#0369A1] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#075985]"
                >
                  <Plus size={13} weight="bold" />
                  <span>Add</span>
                </button>
              </div>
            </form>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {workspace.bomItems.map((item) => (
                <div
                  key={item.sku}
                  className="flex items-center justify-between gap-2 border border-[#CBD5E1] bg-[#F8FAFC] p-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono-num font-bold text-slate-900">
                      {item.sku}
                    </p>
                    <p className="truncate text-[11px] text-slate-600">{item.name}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <input
                      aria-label={`Required quantity for ${item.sku}`}
                      type="number"
                      min={1}
                      value={item.requiredQty}
                      onChange={(e) => {
                        const val = Number.parseInt(e.target.value, 10);
                        if (Number.isFinite(val) && val > 0) {
                          updateBomItem(item.sku, { requiredQty: val });
                        }
                      }}
                      className="w-16 border border-[#64748B] bg-white px-1.5 py-1 font-mono-num text-xs text-slate-900"
                    />
                    <select
                      aria-label={`Criticality tier for ${item.sku}`}
                      value={item.tier}
                      onChange={(e) =>
                        updateBomItem(item.sku, { tier: e.target.value as CriticalityTier })
                      }
                      className="border border-[#64748B] bg-white px-1.5 py-1 font-mono-num text-xs text-slate-900"
                    >
                      <option value="A">A</option>
                      <option value="B">B</option>
                      <option value="C">C</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#CBD5E1] bg-white p-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "ALL", label: `All Lines (${normalizedLines.length})` },
            { id: "TIER_A", label: "Tier-A Critical" },
            { id: "UNVERIFIED", label: "Needs Verification" },
            { id: "LATE", label: "Late SLA" },
          ].map((tab) => {
            const active = filterMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id as typeof filterMode)}
                className={`btn-nowrap border px-3 py-1 text-xs font-semibold ${
                  active
                    ? "border-[#0369A1] bg-[#0369A1] text-white"
                    : "border-[#CBD5E1] bg-[#F8FAFC] text-slate-800 hover:border-[#0284C7]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <MagnifyingGlass
            size={15}
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-500"
          />
          <input
            type="search"
            aria-label="Filter comparison matrix by SKU or vendor"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter SKU, vendor, Incoterm"
            className="w-full border border-[#64748B] bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-500"
          />
        </div>
      </div>

      {/* Desktop Matrix Table */}
      <section className="hidden overflow-x-auto border border-[#CBD5E1] bg-white lg:block">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#CBD5E1] bg-[#F8FAFC] text-slate-700">
              <th className="px-3 py-2.5 font-semibold">SKU & Part</th>
              <th className="px-3 py-2.5 font-semibold">Vendor</th>
              <th className="px-3 py-2.5 font-semibold">Quoted Face</th>
              <th className="px-3 py-2.5 font-semibold">True Landed (EUR)</th>
              <th className="px-3 py-2.5 font-semibold">Cost Breakdown</th>
              <th className="px-3 py-2.5 font-semibold">SLA</th>
              <th className="px-3 py-2.5 font-semibold">Proof</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#CBD5E1]">
            {filteredLines.map((line) => {
              const bom = bomBySku.get(line.sku);
              const unverified = line.hasUnverifiedAnchors && !line.buyerConfirmed;
              return (
                <tr key={line.lineId} className="align-top hover:bg-slate-50/70">
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono-num font-bold text-slate-900">
                        {line.sku}
                      </span>
                      {bom && (
                        <span className="btn-nowrap border border-[#CBD5E1] bg-[#F8FAFC] px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-slate-700">
                          Tier {bom.tier}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-slate-600">{bom?.name ?? line.line.description}</p>
                    <p className="mt-0.5 font-mono-num text-[11px] text-slate-500">
                      Need {bom?.requiredQty ?? 0} {bom?.baseUnit ?? "pcs"} · MOQ {line.moqBaseUnits}
                      {line.surplusUnits > 0 && ` (+${line.surplusUnits} surplus)`}
                    </p>
                  </td>

                  <td className="px-3 py-3">
                    <p className="font-semibold text-slate-900">{line.vendorName}</p>
                    <div className="mt-1 flex items-center gap-1.5">
                      <span className="btn-nowrap border border-[#CBD5E1] bg-[#F8FAFC] px-1.5 py-0.5 font-mono-num text-[11px] font-semibold text-slate-800">
                        {line.incoterm}
                      </span>
                      <span className="font-mono-num text-[11px] text-slate-500">
                        {line.vendorCountry}
                      </span>
                    </div>
                  </td>

                  <td className="px-3 py-3 font-mono-num">
                    <p className="font-semibold text-slate-900">
                      {line.line.currency} {line.line.quotedPrice.toFixed(2)} /{" "}
                      {line.line.packSize > 1 ? `${line.line.packSize} ` : ""}
                      {line.line.quoteUnit}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-600">
                      Face: EUR {line.quotedFacePerBaseUnitEur.toFixed(2)}
                    </p>
                  </td>

                  <td className="px-3 py-3 font-mono-num">
                    {line.uomOk ? (
                      <>
                        <p className="text-sm font-bold text-slate-900">
                          EUR {line.effectiveUnitCostEur.toFixed(2)}
                        </p>
                        <p
                          className={`mt-0.5 text-[11px] font-semibold ${
                            line.hiddenAdderPct > 5 ? "text-[#C2410C]" : "text-[#0369A1]"
                          }`}
                        >
                          +{line.hiddenAdderPct.toFixed(1)}% vs face
                        </p>
                      </>
                    ) : (
                      <span className="font-semibold text-[#C2410C]">
                        {line.uomError}
                      </span>
                    )}
                  </td>

                  <td className="min-w-[230px] px-3 py-3">
                    {line.uomOk && <CostBreakdownBar line={line} />}
                  </td>

                  <td className="px-3 py-3 font-mono-num">
                    <span
                      className={`btn-nowrap inline-block border px-2 py-0.5 text-[11px] font-semibold ${
                        line.slaStatus === "LATE_RISK"
                          ? "border-[#EA580C] bg-[#FFEDD5] text-[#9A3412]"
                          : "border-[#0284C7] bg-[#E0F2FE] text-[#0369A1]"
                      }`}
                    >
                      {line.slaStatus === "LATE_RISK"
                        ? `LATE +${line.daysLate}d`
                        : "ON TIME"}
                    </span>
                    <p className="mt-1 text-[11px] text-slate-600">{line.arrivalDate}</p>
                  </td>

                  <td className="px-3 py-3">
                    <div className="flex flex-col items-start gap-1.5">
                      <HitlBadge verified={!unverified} />
                      <button
                        type="button"
                        onClick={() => openProofModal(line)}
                        className="btn-nowrap inline-flex items-center gap-1 border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:border-[#0284C7] hover:text-[#0369A1]"
                      >
                        <Eye size={13} />
                        <span>Inspect Proof</span>
                        <span className="sr-only">
                          {" "}for {line.sku} from {line.vendorName}
                        </span>
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {/* Mobile & Tablet Stacked Cards (< 1024px) */}
      <section className="space-y-3 lg:hidden">
        {filteredLines.map((line) => {
          const bom = bomBySku.get(line.sku);
          const unverified = line.hasUnverifiedAnchors && !line.buyerConfirmed;
          return (
            <div
              key={line.lineId}
              className="border border-[#CBD5E1] bg-white p-3.5 text-xs"
            >
              <div className="flex items-start justify-between gap-2 border-b border-[#CBD5E1] pb-2">
                <div>
                  <p className="font-mono-num font-bold text-slate-900">{line.sku}</p>
                  <p className="text-slate-600">{bom?.name ?? line.line.description}</p>
                </div>
                <HitlBadge verified={!unverified} />
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-2 font-mono-num">
                <div>
                  <p className="text-[11px] text-slate-500">Vendor / Term</p>
                  <p className="font-semibold text-slate-900">
                    {line.vendorName} ({line.incoterm})
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Face -&gt; Landed EUR</p>
                  <p className="font-bold text-slate-900">
                    {line.quotedFacePerBaseUnitEur.toFixed(2)} -&gt;{" "}
                    {line.effectiveUnitCostEur.toFixed(2)}
                  </p>
                </div>
              </div>

              <div className="mt-2.5">{line.uomOk && <CostBreakdownBar line={line} />}</div>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#CBD5E1] pt-2.5">
                <span
                  className={`btn-nowrap border px-2 py-0.5 font-mono-num text-[11px] font-semibold ${
                    line.slaStatus === "LATE_RISK"
                      ? "border-[#EA580C] bg-[#FFEDD5] text-[#9A3412]"
                      : "border-[#0284C7] bg-[#E0F2FE] text-[#0369A1]"
                  }`}
                >
                  {line.slaStatus === "LATE_RISK" ? `LATE +${line.daysLate}d` : "ON TIME"}
                </span>

                <button
                  type="button"
                  onClick={() => openProofModal(line)}
                  className="btn-nowrap inline-flex items-center gap-1 border border-[#0369A1] bg-[#0369A1] px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  <Eye size={13} />
                  <span>Inspect Proof</span>
                  <span className="sr-only">
                    {" "}for {line.sku} from {line.vendorName}
                  </span>
                </button>
              </div>
            </div>
          );
        })}
      </section>

      {/* Verbatim Quote Proof Modal */}
      {proofLine && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setProofLine(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="proof-modal-title"
            className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto border border-[#CBD5E1] bg-white p-5 shadow-lg"
          >
            <div className="mb-3 flex items-center justify-between gap-3 border-b border-[#CBD5E1] pb-3">
              <div>
                <h2 id="proof-modal-title" className="font-heading text-base font-bold text-slate-900">
                  Verbatim Quote Proof · {proofLine.sku}
                </h2>
                <p className="font-mono-num text-xs text-slate-600">
                  {proofLine.vendorName} ({proofLine.quoteRef})
                </p>
              </div>
              <button
                type="button"
                aria-label="Close proof dialog"
                onClick={() => setProofLine(null)}
                className="btn-nowrap border border-[#CBD5E1] p-1.5 text-slate-600 hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {Object.values(proofLine.line.anchors).map((anchor) => (
                <div
                  key={anchor.field}
                  className={`border p-2.5 text-xs ${
                    anchor.verified
                      ? "border-[#CBD5E1] bg-[#F8FAFC]"
                      : "border-[#EA580C] bg-[#FFF7ED]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-num font-bold text-slate-900">
                      {anchor.field}: {anchor.rawValue}
                    </span>
                    <HitlBadge
                      verified={anchor.verified}
                      label={anchor.verified ? "Matched" : "Unverified"}
                    />
                  </div>
                  <p className="mt-1 font-mono-num text-[11px] text-slate-700">
                    {anchor.snippet || "No verbatim match found in source quote."}
                  </p>
                </div>
              ))}
            </div>

            {proofQuote && (
              <div className="mt-4">
                <p className="mb-1 text-xs font-semibold text-slate-800">
                  Raw Supplier Quote Text
                </p>
                <pre className="max-h-48 overflow-auto border border-[#CBD5E1] bg-[#F8FAFC] p-3 font-mono-num text-[11px] whitespace-pre-wrap text-slate-800">
                  {proofQuote.rawText}
                </pre>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-[#CBD5E1] pt-3">
              <div className="space-y-1">
                <label
                  htmlFor="override-incoterm"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Buyer Confirmed Incoterm
                </label>
                <select
                  id="override-incoterm"
                  value={overrideIncoterm}
                  onChange={(e) => setOverrideIncoterm(e.target.value as IncotermCode)}
                  className="border border-[#64748B] bg-white px-3 py-1.5 font-mono-num text-xs text-slate-900"
                >
                  <option value="EXW">EXW (Ex Works)</option>
                  <option value="FOB">FOB (Free On Board)</option>
                  <option value="CIF">CIF (Cost Insurance Freight)</option>
                  <option value="DDP">DDP (Delivered Duty Paid)</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => {
                  confirmQuoteLine(proofLine.quoteId, proofLine.lineId, overrideIncoterm);
                  setProofLine(null);
                }}
                className="btn-nowrap btn-tactile inline-flex items-center gap-1.5 border border-[#0369A1] bg-[#0369A1] px-4 py-2 text-xs font-semibold text-white hover:bg-[#075985]"
              >
                <CheckCircle size={15} weight="bold" />
                <span>Confirm & Update Matrix</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
