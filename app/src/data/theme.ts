// Color-scheme and reading typography preferences.
// Follows Modern Web Guidance dark-mode-toggle semantics:
// - <meta name="color-scheme"> holds "light dark" (system), "light", or "dark"
// - localStorage stores only explicit overrides ("light" | "dark"); removed for system
// - Two-state quick toggle switches to the opposite of currently rendered scheme,
//   reverting to system if that opposite matches OS preference.
import { useCallback, useEffect, useState } from "react";

export type ThemeChoice = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

const SCHEME_KEY = "color-scheme";
const PREFS_KEY = "sensus-reading-prefs";

function readStoredChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(SCHEME_KEY);
    if (v === "light" || v === "dark") return v;
  } catch {
    // ignore
  }
  return "system";
}

function getSystemScheme(): ResolvedTheme {
  if (typeof window === "undefined" || !window.matchMedia) return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function syncMeta(choice: ThemeChoice): void {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", choice === "system" ? "light dark" : choice);
  }
}

export function useTheme() {
  const [choice, setChoiceState] = useState<ThemeChoice>(() => readStoredChoice());
  const [system, setSystem] = useState<ResolvedTheme>(() => getSystemScheme());

  const resolved: ResolvedTheme = choice === "system" ? system : choice;

  useEffect(() => {
    syncMeta(choice);
  }, [choice]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setSystem(e.matches ? "dark" : "light");
    mq.addEventListener("change", onChange);

    const onStorage = (e: StorageEvent) => {
      if (e.key === SCHEME_KEY) {
        const next = e.newValue === "light" || e.newValue === "dark" ? e.newValue : "system";
        setChoiceState(next);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      mq.removeEventListener("change", onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const setChoice = useCallback((next: ThemeChoice) => {
    setChoiceState(next);
    syncMeta(next);
    try {
      if (next === "system") localStorage.removeItem(SCHEME_KEY);
      else localStorage.setItem(SCHEME_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  // Two-state quick toggle: opposite of currently rendered scheme;
  // if that matches the OS preference, remove override so it follows system again.
  const quickToggle = useCallback(() => {
    const target: ResolvedTheme = resolved === "dark" ? "light" : "dark";
    if (target === system) {
      setChoice("system");
    } else {
      setChoice(target);
    }
  }, [resolved, system, setChoice]);

  return { choice, resolved, system, setChoice, quickToggle };
}

export type ReadingPrefs = {
  fontSize: number; // px, 15..22
  measure: "compact" | "comfortable" | "wide";
  showMarginHints: boolean;
};

const DEFAULT_PREFS: ReadingPrefs = {
  fontSize: 17,
  measure: "comfortable",
  showMarginHints: true,
};

export function useReadingPrefs() {
  const [prefs, setPrefs] = useState<ReadingPrefs>(() => {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<ReadingPrefs>) };
    } catch {
      // ignore
    }
    return DEFAULT_PREFS;
  });

  const update = useCallback((patch: Partial<ReadingPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  return { prefs, update };
}
