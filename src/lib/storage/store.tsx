"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { solveWorkspaceProcurement } from "@/lib/domain/award-solver";
import { createSeedWorkspaceState } from "@/lib/domain/seed";
import type {
  AllocationStrategy,
  BomItem,
  IncotermCode,
  NormalizedQuoteLine,
  RulesConfig,
  SolverSummary,
  SupplierQuote,
  WorkspaceState,
} from "@/lib/domain/types";
import {
  clearLocalWorkspace,
  loadWorkspaceFromLocal,
  saveWorkspaceToLocal,
} from "./local-store";

export interface ToastNotice {
  id: string;
  tone: "info" | "success" | "warning" | "error";
  title: string;
  detail?: string;
}

export interface ByokConfig {
  provider: "auto" | "gemini" | "openai" | "anthropic" | "deterministic";
  apiKey: string;
  webhookUrl: string;
}

interface WorkspaceContextValue {
  workspace: WorkspaceState;
  summary: SolverSummary;
  normalizedLines: NormalizedQuoteLine[];
  hydrated: boolean;
  syncing: boolean;
  persistenceMode: "supabase" | "local";
  byok: ByokConfig;
  setByok: (next: ByokConfig) => void;
  toasts: ToastNotice[];
  pushToast: (toast: Omit<ToastNotice, "id">) => void;
  dismissToast: (id: string) => void;
  setStrategy: (strategy: AllocationStrategy) => void;
  setPremiumCapPct: (pct: number) => void;
  setIncludeSurplusCredit: (enabled: boolean) => void;
  confirmQuoteLine: (quoteId: string, lineId: string, incoterm?: IncotermCode) => void;
  addParsedQuote: (quote: SupplierQuote, note?: string) => void;
  removeQuote: (quoteId: string) => void;
  updateRulesAndDates: (rules: RulesConfig, orderDate: string, needByDate: string) => void;
  updateBomItem: (sku: string, patch: Partial<Pick<BomItem, "requiredQty" | "tier" | "unitWeightKg">>) => void;
  addBomItem: (item: BomItem) => boolean;
  signOffAward: (buyerName: string, notes: string) => boolean;
  dispatchOutboxWebhook: (eventName: string) => Promise<void>;
  resetWorkspace: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [workspace, setWorkspace] = useState<WorkspaceState>(() =>
    createSeedWorkspaceState()
  );
  const [hydrated, setHydrated] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [persistenceMode, setPersistenceMode] = useState<"supabase" | "local">("local");
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [byok, setByok] = useState<ByokConfig>({
    provider: "auto",
    apiKey: "",
    webhookUrl: "",
  });
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pushToast = useCallback((toast: Omit<ToastNotice, "id">) => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 5200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      const local = loadWorkspaceFromLocal();
      if (active) {
        setWorkspace(local);
        setHydrated(true);
      }
      try {
        const res = await fetch(
          `/api/workspace?workspaceId=${encodeURIComponent(local.workspaceId)}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          source?: string;
          workspace?: WorkspaceState;
        };
        if (active && data.source === "supabase" && data.workspace) {
          setPersistenceMode("supabase");
          setWorkspace(data.workspace);
          saveWorkspaceToLocal(data.workspace);
        }
      } catch {
        // Stay on local storage
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  const persistWorkspace = useCallback((next: WorkspaceState) => {
    saveWorkspaceToLocal(next);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      try {
        setSyncing(true);
        const res = await fetch("/api/workspace", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(next),
        });
        if (res.ok) {
          const data = (await res.json()) as { persisted?: string };
          if (data.persisted === "supabase") {
            setPersistenceMode("supabase");
          }
        }
      } catch {
        // Keep local fallback
      } finally {
        setSyncing(false);
      }
    }, 280);
  }, []);

  const updateWorkspace = useCallback(
    (updater: (prev: WorkspaceState) => WorkspaceState) => {
      setWorkspace((prev) => {
        const next = {
          ...updater(prev),
          updatedAt: new Date().toISOString(),
        };
        persistWorkspace(next);
        return next;
      });
    },
    [persistWorkspace]
  );

  const solved = useMemo(
    () =>
      solveWorkspaceProcurement({
        bomItems: workspace.bomItems,
        quotes: workspace.quotes,
        rules: workspace.rules,
        strategy: workspace.activeStrategy,
        premiumCapPct: workspace.premiumCapPct,
        orderDate: workspace.orderDate,
        needByDate: workspace.needByDate,
        includeSurplusCredit: workspace.includeSurplusCredit,
      }),
    [workspace]
  );

  const setStrategy = useCallback(
    (strategy: AllocationStrategy) => {
      updateWorkspace((prev) => ({
        ...prev,
        activeStrategy: strategy,
        awardSignoff: null,
        auditLog: [
          {
            id: `aud-${Date.now()}`,
            actor: "Buyer Workbench",
            action: "STRATEGY_CHANGED",
            targetId: strategy,
            summary: `Switched allocation strategy to ${strategy}.`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLog.slice(0, 39),
        ],
      }));
    },
    [updateWorkspace]
  );

  const setPremiumCapPct = useCallback(
    (pct: number) => {
      const clamped = Math.max(0, Math.min(25, Math.round(pct * 10) / 10));
      updateWorkspace((prev) => ({
        ...prev,
        premiumCapPct: clamped,
        awardSignoff: null,
      }));
    },
    [updateWorkspace]
  );

  const setIncludeSurplusCredit = useCallback(
    (enabled: boolean) => {
      updateWorkspace((prev) => ({
        ...prev,
        includeSurplusCredit: enabled,
        awardSignoff: null,
      }));
    },
    [updateWorkspace]
  );

  const confirmQuoteLine = useCallback(
    (quoteId: string, lineId: string, incoterm?: IncotermCode) => {
      updateWorkspace((prev) => ({
        ...prev,
        quotes: prev.quotes.map((q) => {
          if (q.id !== quoteId) return q;
          return {
            ...q,
            lines: q.lines.map((l) => {
              if (l.id !== lineId) return l;
              return {
                ...l,
                incoterm: incoterm ?? l.incoterm,
                incotermConfirmed: true,
                buyerConfirmed: true,
              };
            }),
          };
        }),
        auditLog: [
          {
            id: `aud-${Date.now()}`,
            actor: "Lead Buyer",
            action: "QUOTE_ANCHOR_CONFIRMED",
            targetId: lineId,
            summary: `Confirmed quote line ${lineId}${incoterm ? ` with Incoterm ${incoterm}` : ""}.`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLog.slice(0, 39),
        ],
      }));
      pushToast({
        tone: "success",
        title: "Quote line verified",
        detail: incoterm
          ? `Confirmed ${incoterm} terms and recalculated landed cost.`
          : "Manual Buyer confirmation recorded.",
      });
    },
    [updateWorkspace, pushToast]
  );

  const addParsedQuote = useCallback(
    (quote: SupplierQuote, note?: string) => {
      updateWorkspace((prev) => ({
        ...prev,
        quotes: [quote, ...prev.quotes],
        awardSignoff: null,
        auditLog: [
          {
            id: `aud-${Date.now()}`,
            actor: quote.extractionProvider,
            action: "QUOTE_INGESTED",
            targetId: quote.id,
            summary: `Ingested ${quote.lines.length} lines from ${quote.vendorName} (${quote.quoteRef}).`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLog.slice(0, 39),
        ],
      }));
      pushToast({
        tone: note ? "warning" : "success",
        title: `Loaded ${quote.lines.length} lines from ${quote.vendorName}`,
        detail: note ?? `Normalized via ${quote.extractionProvider}.`,
      });
    },
    [updateWorkspace, pushToast]
  );

  const removeQuote = useCallback(
    (quoteId: string) => {
      updateWorkspace((prev) => ({
        ...prev,
        quotes: prev.quotes.filter((q) => q.id !== quoteId),
        awardSignoff: null,
      }));
      pushToast({ tone: "info", title: "Supplier quote removed" });
    },
    [updateWorkspace, pushToast]
  );

  const updateRulesAndDates = useCallback(
    (rules: RulesConfig, orderDate: string, needByDate: string) => {
      updateWorkspace((prev) => ({
        ...prev,
        rules,
        orderDate,
        needByDate,
        awardSignoff: null,
        auditLog: [
          {
            id: `aud-${Date.now()}`,
            actor: "Operations Lead",
            action: "RULES_AND_SLA_UPDATED",
            targetId: "rules",
            summary: `Updated FX, Incoterms, HS duty rules, and SLA window (${orderDate} to ${needByDate}).`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLog.slice(0, 39),
        ],
      }));
      pushToast({
        tone: "success",
        title: "Rules and SLA dates updated",
        detail: "All matrix prices, SLA checks, and split allocations recalculated.",
      });
    },
    [updateWorkspace, pushToast]
  );

  const updateBomItem = useCallback(
    (
      sku: string,
      patch: Partial<Pick<BomItem, "requiredQty" | "tier" | "unitWeightKg">>
    ) => {
      updateWorkspace((prev) => ({
        ...prev,
        awardSignoff: null,
        bomItems: prev.bomItems.map((item) => {
          if (item.sku !== sku) return item;
          return {
            ...item,
            requiredQty:
              patch.requiredQty !== undefined && Number.isFinite(patch.requiredQty) && patch.requiredQty > 0
                ? Math.round(patch.requiredQty)
                : item.requiredQty,
            tier: patch.tier ?? item.tier,
            unitWeightKg:
              patch.unitWeightKg !== undefined && Number.isFinite(patch.unitWeightKg) && patch.unitWeightKg >= 0
                ? patch.unitWeightKg
                : item.unitWeightKg,
          };
        }),
      }));
    },
    [updateWorkspace]
  );

  const addBomItem = useCallback(
    (item: BomItem): boolean => {
      const normalizedSku = item.sku.trim().toUpperCase();
      if (!normalizedSku || workspace.bomItems.length >= 150) {
        pushToast({
          tone: "error",
          title: "Cannot add BOM line",
          detail: "SKU is required and BOM is limited to 150 lines.",
        });
        return false;
      }
      if (workspace.bomItems.some((b) => b.sku.toUpperCase() === normalizedSku)) {
        pushToast({
          tone: "warning",
          title: "Duplicate SKU",
          detail: `${normalizedSku} is already in the target BOM.`,
        });
        return false;
      }
      updateWorkspace((prev) => ({
        ...prev,
        awardSignoff: null,
        bomItems: [{ ...item, sku: normalizedSku }, ...prev.bomItems],
        auditLog: [
          {
            id: `aud-${Date.now()}`,
            actor: "Procurement Lead",
            action: "BOM_LINE_ADDED",
            targetId: normalizedSku,
            summary: `Added BOM item ${normalizedSku} (${item.requiredQty} ${item.baseUnit}, Tier ${item.tier}).`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLog.slice(0, 39),
        ],
      }));
      pushToast({
        tone: "success",
        title: `Added ${normalizedSku} to target BOM`,
      });
      return true;
    },
    [workspace.bomItems, updateWorkspace, pushToast]
  );

  const signOffAward = useCallback(
    (buyerName: string, notes: string): boolean => {
      const awardedLineIds = new Set(
        solved.summary.allocations.flatMap((a) => a.slices.map((s) => s.lineId))
      );
      const unverifiedAwarded = solved.normalizedLines.filter(
        (l) => awardedLineIds.has(l.lineId) && l.hasUnverifiedAnchors && !l.buyerConfirmed
      );

      if (unverifiedAwarded.length > 0) {
        pushToast({
          tone: "error",
          title: "Buyer sign-off blocked",
          detail: `${unverifiedAwarded.length} awarded line(s) have unverified quote anchors or unconfirmed Incoterms. Verify them in /rfq first.`,
        });
        return false;
      }

      const uniqueVendors = new Set(
        solved.summary.allocations.flatMap((a) => a.slices.map((s) => s.vendorName))
      );

      const signoff = {
        signedBy: buyerName.trim() || "Procurement Lead",
        signedAt: new Date().toISOString(),
        strategy: solved.summary.strategy,
        premiumCapPct: solved.summary.premiumCapPct,
        totalAwardSpendEur: solved.summary.totalLandedSpendEur,
        poCount: uniqueVendors.size,
        notes: notes.trim(),
      };

      updateWorkspace((prev) => ({
        ...prev,
        awardSignoff: signoff,
        outbox: [
          {
            id: `out-${Date.now()}`,
            channel: "#supply-chain-awards",
            recipient: "#supply-chain-awards",
            payload: {
              event: "PO_AWARD_SIGNED_OFF",
              signedBy: signoff.signedBy,
              strategy: signoff.strategy,
              totalSpendEur: Number(signoff.totalAwardSpendEur.toFixed(2)),
              poCount: signoff.poCount,
            },
            status: "QUEUED",
            createdAt: new Date().toISOString(),
          },
          ...prev.outbox.slice(0, 39),
        ],
        auditLog: [
          {
            id: `aud-${Date.now()}`,
            actor: signoff.signedBy,
            action: "BUYER_AWARD_SIGNED",
            targetId: signoff.strategy,
            summary: `Approved ${signoff.poCount} vendor PO splits totaling EUR ${signoff.totalAwardSpendEur.toFixed(2)}.`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLog.slice(0, 39),
        ],
      }));

      pushToast({
        tone: "success",
        title: "Award signed off",
        detail: `Generated ${uniqueVendors.size} vendor PO splits and queued #supply-chain-awards notice.`,
      });
      return true;
    },
    [solved, updateWorkspace, pushToast]
  );

  const dispatchOutboxWebhook = useCallback(
    async (eventName: string) => {
      try {
        const res = await fetch("/api/webhooks/dispatch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            webhookUrl: byok.webhookUrl.trim() || undefined,
            event: eventName,
            projectName: workspace.projectName,
            summary: {
              strategy: solved.summary.strategy,
              totalLandedSpendEur: Number(solved.summary.totalLandedSpendEur.toFixed(2)),
              singleSourceRiskPct: Number(solved.summary.singleSourceRiskPct.toFixed(1)),
              lateRiskSkuCount: solved.summary.lateRiskSkuCount,
            },
          }),
        });
        const data = (await res.json()) as {
          dispatched?: boolean;
          queuedOnly?: boolean;
          message?: string;
          error?: string;
        };

        if (!res.ok) {
          pushToast({
            tone: "error",
            title: "Webhook blocked",
            detail: data.error ?? "Dispatch failed.",
          });
          return;
        }

        updateWorkspace((prev) => ({
          ...prev,
          outbox: [
            {
              id: `out-${Date.now()}`,
              channel: data.dispatched ? "WEBHOOK" : "#supply-chain-awards",
              recipient: byok.webhookUrl.trim() || "#supply-chain-awards",
              payload: {
                event: eventName,
                totalLandedSpendEur: Number(solved.summary.totalLandedSpendEur.toFixed(2)),
                strategy: solved.summary.strategy,
              },
              status: data.dispatched ? "SENT" : "QUEUED",
              createdAt: new Date().toISOString(),
            },
            ...prev.outbox.slice(0, 39),
          ],
        }));

        pushToast({
          tone: "success",
          title: data.dispatched ? "Webhook delivered" : "Recorded in outbox",
          detail: data.message ?? "Award notification queued.",
        });
      } catch {
        pushToast({
          tone: "error",
          title: "Webhook dispatch error",
          detail: "Network request failed.",
        });
      }
    },
    [byok.webhookUrl, workspace.projectName, solved.summary, updateWorkspace, pushToast]
  );

  const resetWorkspace = useCallback(async () => {
    const seed = clearLocalWorkspace(workspace.workspaceId);
    setWorkspace(seed);
    try {
      await fetch(
        `/api/workspace?workspaceId=${encodeURIComponent(seed.workspaceId)}&reset=1`,
        { cache: "no-store" }
      );
    } catch {
      // Local reset still succeeds
    }
    pushToast({
      tone: "info",
      title: "Workspace reset to 12-SKU industrial baseline",
      detail: "Restored 4 supplier quotes and default Incoterms/FX rules.",
    });
  }, [workspace.workspaceId, pushToast]);

  const value: WorkspaceContextValue = {
    workspace,
    summary: solved.summary,
    normalizedLines: solved.normalizedLines,
    hydrated,
    syncing,
    persistenceMode,
    byok,
    setByok,
    toasts,
    pushToast,
    dismissToast,
    setStrategy,
    setPremiumCapPct,
    setIncludeSurplusCredit,
    confirmQuoteLine,
    addParsedQuote,
    removeQuote,
    updateRulesAndDates,
    updateBomItem,
    addBomItem,
    signOffAward,
    dispatchOutboxWebhook,
    resetWorkspace,
  };

  return (
    <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace must be used inside WorkspaceProvider.");
  }
  return ctx;
}
