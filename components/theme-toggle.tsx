"use client";

import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const query = "(prefers-color-scheme: dark)";
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  const mq = window.matchMedia(query);
  mq.addEventListener("change", fn);
  return () => { listeners.delete(fn); mq.removeEventListener("change", fn); };
};
const isDark = () => (document.documentElement.dataset.theme ?? (window.matchMedia(query).matches ? "dark" : "light")) === "dark";

export function ThemeToggle() {
  // The server cannot know the theme, so it renders the light label and the client corrects it.
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  const label = dark ? "Use light theme" : "Use dark theme";
  return (
    <button
      type="button" aria-label={label} title={label}
      className="flex size-11 items-center justify-center rounded-lg hover:bg-sheet"
      onClick={() => {
        const next = dark ? "light" : "dark";
        document.documentElement.dataset.theme = next;
        try { localStorage.setItem("theme", next); } catch {}
        listeners.forEach((fn) => fn());
      }}
    >
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M10 3a7 7 0 010 14z" fill="currentColor" />
      </svg>
    </button>
  );
}
