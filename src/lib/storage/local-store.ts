import { createSeedWorkspaceState } from "@/lib/domain/seed";
import type { WorkspaceState } from "@/lib/domain/types";

const STORAGE_KEY = "bompilot.workspace.v1";
const WORKSPACE_ID_KEY = "bompilot.workspaceId.v1";

export function getOrCreateSessionWorkspaceId(): string {
  if (typeof window === "undefined") return "ws-default";
  try {
    const existing = window.localStorage.getItem(WORKSPACE_ID_KEY)?.trim();
    if (existing && /^[a-zA-Z0-9_-]{3,64}$/.test(existing) && existing !== "ws-default") {
      return existing;
    }
    const generated = `ws-${crypto.randomUUID().slice(0, 8)}`;
    window.localStorage.setItem(WORKSPACE_ID_KEY, generated);
    return generated;
  } catch {
    return "ws-default";
  }
}

export function loadWorkspaceFromLocal(): WorkspaceState {
  if (typeof window === "undefined") {
    return createSeedWorkspaceState();
  }
  const sessionId = getOrCreateSessionWorkspaceId();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedWorkspaceState(sessionId);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as WorkspaceState;
    if (!parsed || !Array.isArray(parsed.bomItems) || !Array.isArray(parsed.quotes)) {
      const seed = createSeedWorkspaceState(sessionId);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    if (parsed.workspaceId !== sessionId) {
      const migrated = { ...parsed, workspaceId: sessionId };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
      return migrated;
    }
    return parsed;
  } catch {
    return createSeedWorkspaceState(sessionId);
  }
}

export function saveWorkspaceToLocal(state: WorkspaceState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearLocalWorkspace(workspaceId?: string): WorkspaceState {
  const sessionId = workspaceId || getOrCreateSessionWorkspaceId();
  const seed = createSeedWorkspaceState(sessionId);
  saveWorkspaceToLocal(seed);
  return seed;
}
