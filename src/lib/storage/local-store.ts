import { createSeedWorkspaceState } from "@/lib/domain/seed";
import type { WorkspaceState } from "@/lib/domain/types";

const STORAGE_KEY = "bompilot.workspace.v1";

export function loadWorkspaceFromLocal(): WorkspaceState {
  if (typeof window === "undefined") {
    return createSeedWorkspaceState();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedWorkspaceState();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as WorkspaceState;
    if (!parsed || !Array.isArray(parsed.bomItems) || !Array.isArray(parsed.quotes)) {
      const seed = createSeedWorkspaceState();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    return parsed;
  } catch {
    return createSeedWorkspaceState();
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

export function clearLocalWorkspace(): WorkspaceState {
  const seed = createSeedWorkspaceState();
  saveWorkspaceToLocal(seed);
  return seed;
}
