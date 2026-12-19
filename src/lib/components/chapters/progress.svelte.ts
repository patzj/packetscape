import { browser } from "$app/environment";
import { SvelteSet } from "svelte/reactivity";

// Which tasks the learner has completed, kept in this browser only.
// Keys are `series/chapter/step`.

const STORAGE_KEY = "packetscape.progress.v2";

export const completed = new SvelteSet<string>();

let loaded = false;

/** Reads saved progress once, in the browser. */
export function loadProgress(): void {
  if (!browser || loaded) return;
  loaded = true;
  let saved: unknown;
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
  } catch {
    // Unreadable progress is discarded; the learner starts afresh.
    return;
  }
  if (!Array.isArray(saved)) return;
  for (const key of saved) if (typeof key === "string") completed.add(key);
}

export function markCompleted(key: string): void {
  if (completed.has(key)) return;
  completed.add(key);
  if (browser)
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...completed]));
}

/** Key for a step; `scope` is `series/chapter`. */
export const progressKey = (scope: string, step: string) => `${scope}/${step}`;
