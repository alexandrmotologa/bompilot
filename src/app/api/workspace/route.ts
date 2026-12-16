import { NextRequest, NextResponse } from "next/server";
import { createSeedWorkspaceState } from "@/lib/domain/seed";
import {
  isSupabaseConfigured,
  loadWorkspaceFromSupabase,
  resetWorkspaceInSupabase,
  saveWorkspaceToSupabase,
} from "@/lib/storage/supabase-server";
import { WorkspaceStateSchema } from "@/lib/storage/workspace-schema";

function sanitizeWorkspaceId(raw: string | null): string {
  const clean = (raw ?? "ws-default").trim();
  if (/^[a-zA-Z0-9_-]{1,64}$/.test(clean)) return clean;
  return "ws-default";
}

export async function GET(req: NextRequest) {
  const workspaceId = sanitizeWorkspaceId(
    req.nextUrl.searchParams.get("workspaceId")
  );
  const reset = req.nextUrl.searchParams.get("reset") === "1";

  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      source: "local-seed",
      workspace: createSeedWorkspaceState(workspaceId),
    });
  }

  if (reset) {
    const seed = createSeedWorkspaceState(workspaceId);
    await resetWorkspaceInSupabase(seed);
    return NextResponse.json({ source: "supabase", workspace: seed });
  }

  const existing = await loadWorkspaceFromSupabase(workspaceId);
  if (existing) {
    return NextResponse.json({ source: "supabase", workspace: existing });
  }

  const seed = createSeedWorkspaceState(workspaceId);
  await saveWorkspaceToSupabase(seed);
  return NextResponse.json({ source: "supabase", workspace: seed });
}

export async function PUT(req: NextRequest) {
  try {
    const body = (await req.json()) as unknown;
    const parsed = WorkspaceStateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid workspace payload.",
          issues: parsed.error.issues.slice(0, 5),
        },
        { status: 400 }
      );
    }

    const savedToSupabase = isSupabaseConfigured()
      ? await saveWorkspaceToSupabase(parsed.data)
      : false;

    return NextResponse.json({
      ok: true,
      persisted: savedToSupabase ? "supabase" : "local",
      updatedAt: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      { error: "Malformed JSON workspace payload." },
      { status: 400 }
    );
  }
}
