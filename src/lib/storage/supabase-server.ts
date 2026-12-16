import type { WorkspaceState } from "@/lib/domain/types";

function getSupabaseEnv(): {
  url: string;
  apiKey: string;
  serverSecret: string;
} | null {
  const url = process.env.SUPABASE_URL?.trim();
  const apiKey = process.env.SUPABASE_API_KEY?.trim();
  const serverSecret = process.env.BOMPILOT_SERVER_DB_SECRET?.trim();
  if (!url || !apiKey || !serverSecret) {
    return null;
  }
  return { url: url.replace(/\/+$/, ""), apiKey, serverSecret };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseEnv() !== null;
}

function buildHeaders(env: { apiKey: string; serverSecret: string }): HeadersInit {
  return {
    "Content-Type": "application/json",
    apikey: env.apiKey,
    Authorization: `Bearer ${env.apiKey}`,
    "x-bompilot-server-secret": env.serverSecret,
    Prefer: "resolution=merge-duplicates,return=representation",
  };
}

export async function loadWorkspaceFromSupabase(
  workspaceId: string
): Promise<WorkspaceState | null> {
  const env = getSupabaseEnv();
  if (!env) return null;

  const headers = buildHeaders(env);
  const wsRes = await fetch(
    `${env.url}/rest/v1/bompilot_workspaces?id=eq.${encodeURIComponent(workspaceId)}&limit=1`,
    { headers, cache: "no-store" }
  );
  if (!wsRes.ok) return null;

  const wsRows = (await wsRes.json()) as Array<{
    id: string;
    version: number;
    project_name: string;
    order_date: string;
    need_by_date: string;
    active_strategy: WorkspaceState["activeStrategy"];
    premium_cap_pct: number;
    include_surplus_credit: boolean;
    rules: WorkspaceState["rules"];
    bom_items: WorkspaceState["bomItems"];
    award_signoff: WorkspaceState["awardSignoff"];
    updated_at: string;
  }>;

  const ws = wsRows[0];
  if (!ws) return null;

  const [quotesRes, auditRes, outboxRes] = await Promise.all([
    fetch(
      `${env.url}/rest/v1/bompilot_quotes?workspace_id=eq.${encodeURIComponent(workspaceId)}&order=created_at.desc`,
      { headers, cache: "no-store" }
    ),
    fetch(
      `${env.url}/rest/v1/bompilot_audit_log?workspace_id=eq.${encodeURIComponent(workspaceId)}&order=created_at.desc&limit=50`,
      { headers, cache: "no-store" }
    ),
    fetch(
      `${env.url}/rest/v1/bompilot_outbox?workspace_id=eq.${encodeURIComponent(workspaceId)}&order=created_at.desc&limit=50`,
      { headers, cache: "no-store" }
    ),
  ]);

  const quotesRaw = quotesRes.ok
    ? ((await quotesRes.json()) as Array<Record<string, unknown>>)
    : [];
  const auditRaw = auditRes.ok
    ? ((await auditRes.json()) as Array<Record<string, unknown>>)
    : [];
  const outboxRaw = outboxRes.ok
    ? ((await outboxRes.json()) as Array<Record<string, unknown>>)
    : [];

  return {
    workspaceId: ws.id,
    version: ws.version,
    projectName: ws.project_name,
    orderDate: ws.order_date,
    needByDate: ws.need_by_date,
    activeStrategy: ws.active_strategy,
    premiumCapPct: Number(ws.premium_cap_pct ?? 8),
    includeSurplusCredit: Boolean(ws.include_surplus_credit),
    rules: ws.rules,
    bomItems: ws.bom_items,
    awardSignoff: ws.award_signoff ?? null,
    quotes: quotesRaw.map((q) => ({
      id: String(q.id),
      vendorName: String(q.vendor_name),
      vendorCountry: String(q.vendor_country),
      quoteRef: String(q.quote_ref),
      rawText: String(q.raw_text),
      extractionSource:
        (String(q.extraction_source) as "llm" | "deterministic" | "seed") ??
        "deterministic",
      extractionProvider: String(q.extraction_provider ?? "deterministic"),
      lines: (q.lines ?? []) as WorkspaceState["quotes"][number]["lines"],
      createdAt: String(q.created_at),
    })),
    auditLog: auditRaw.map((a) => ({
      id: String(a.id),
      actor: String(a.actor),
      action: String(a.action),
      targetId: String(a.target_id ?? ""),
      summary: String(a.summary),
      createdAt: String(a.created_at),
    })),
    outbox: outboxRaw.map((o) => ({
      id: String(o.id),
      channel: String(o.channel) as WorkspaceState["outbox"][number]["channel"],
      recipient: String(o.recipient),
      payload: (o.payload ?? {}) as Record<string, unknown>,
      status: String(o.status) as WorkspaceState["outbox"][number]["status"],
      createdAt: String(o.created_at),
    })),
    updatedAt: String(ws.updated_at),
  };
}

export async function resetWorkspaceInSupabase(
  state: WorkspaceState
): Promise<boolean> {
  const env = getSupabaseEnv();
  if (!env) return false;

  const headers = buildHeaders(env);
  const wsParam = encodeURIComponent(state.workspaceId);
  await Promise.all([
    fetch(`${env.url}/rest/v1/bompilot_quotes?workspace_id=eq.${wsParam}`, {
      method: "DELETE",
      headers,
    }),
    fetch(`${env.url}/rest/v1/bompilot_audit_log?workspace_id=eq.${wsParam}`, {
      method: "DELETE",
      headers,
    }),
    fetch(`${env.url}/rest/v1/bompilot_outbox?workspace_id=eq.${wsParam}`, {
      method: "DELETE",
      headers,
    }),
  ]);

  return saveWorkspaceToSupabase(state);
}

export async function saveWorkspaceToSupabase(
  state: WorkspaceState
): Promise<boolean> {
  const env = getSupabaseEnv();
  if (!env) return false;

  const headers = buildHeaders(env);
  const wsRes = await fetch(`${env.url}/rest/v1/bompilot_workspaces`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      id: state.workspaceId,
      version: state.version,
      project_name: state.projectName,
      order_date: state.orderDate,
      need_by_date: state.needByDate,
      active_strategy: state.activeStrategy,
      premium_cap_pct: state.premiumCapPct,
      include_surplus_credit: state.includeSurplusCredit,
      rules: state.rules,
      bom_items: state.bomItems,
      award_signoff: state.awardSignoff,
      updated_at: new Date().toISOString(),
    }),
  });
  if (!wsRes.ok) return false;

  if (state.quotes.length === 0) {
    await fetch(
      `${env.url}/rest/v1/bompilot_quotes?workspace_id=eq.${encodeURIComponent(state.workspaceId)}`,
      { method: "DELETE", headers }
    );
  } else {
    const keepIds = state.quotes.map((q) => q.id).join(",");
    await fetch(
      `${env.url}/rest/v1/bompilot_quotes?workspace_id=eq.${encodeURIComponent(state.workspaceId)}&id=not.in.(${encodeURIComponent(keepIds)})`,
      { method: "DELETE", headers }
    );
    await fetch(`${env.url}/rest/v1/bompilot_quotes`, {
      method: "POST",
      headers,
      body: JSON.stringify(
        state.quotes.map((q) => ({
          id: q.id,
          workspace_id: state.workspaceId,
          vendor_name: q.vendorName,
          vendor_country: q.vendorCountry,
          quote_ref: q.quoteRef,
          raw_text: q.rawText,
          extraction_source: q.extractionSource,
          extraction_provider: q.extractionProvider,
          lines: q.lines,
          created_at: q.createdAt,
          updated_at: new Date().toISOString(),
        }))
      ),
    });
  }

  if (state.auditLog.length > 0) {
    await fetch(`${env.url}/rest/v1/bompilot_audit_log`, {
      method: "POST",
      headers,
      body: JSON.stringify(
        state.auditLog.slice(0, 40).map((a) => ({
          id: a.id,
          workspace_id: state.workspaceId,
          actor: a.actor,
          action: a.action,
          target_id: a.targetId,
          summary: a.summary,
          created_at: a.createdAt,
        }))
      ),
    });
  }

  if (state.outbox.length > 0) {
    await fetch(`${env.url}/rest/v1/bompilot_outbox`, {
      method: "POST",
      headers,
      body: JSON.stringify(
        state.outbox.slice(0, 40).map((o) => ({
          id: o.id,
          workspace_id: state.workspaceId,
          channel: o.channel,
          recipient: o.recipient,
          payload: o.payload,
          status: o.status,
          created_at: o.createdAt,
        }))
      ),
    });
  }

  return true;
}
