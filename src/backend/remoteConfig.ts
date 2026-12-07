// Öffentliche Betriebskonfiguration aus der Datenbank: Funktionsschalter,
// Wartungsmodus, Hinweis und ausgeblendete Schriften. Ohne Backend gelten die
// Standardwerte (alles aktiv).

import { useSyncExternalStore } from 'react';
import { getSupabase } from './client';

export type FlagKey = 'signup' | 'template_scan' | 'handwriting_creator' | 'feedback' | 'font_import' | 'ai_teaser';

export interface RemoteConfig {
  loaded: boolean;
  flags: Record<FlagKey, boolean>;
  flagInfo: { key: string; enabled: boolean; description: string }[];
  maintenance: { enabled: boolean; message: string };
  announcement: string;
  hiddenFonts: string[];
  /** Weihnachtsmodus zentral: auto (1.12.–6.1.), on, off */
  seasonal: 'auto' | 'on' | 'off';
  /** Standard-Intro, solange der Nutzer nichts gewählt hat */
  introDefault: 'auto' | 'full' | 'short' | 'off';
}

const DEFAULTS: RemoteConfig = {
  loaded: false,
  flags: { signup: true, template_scan: true, handwriting_creator: true, feedback: true, font_import: true, ai_teaser: true },
  flagInfo: [],
  maintenance: { enabled: false, message: '' },
  announcement: '',
  hiddenFonts: [],
  seasonal: 'auto',
  introDefault: 'auto',
};

const CACHE_KEY = 'scriptavelle.remoteConfig.v1';
let state: RemoteConfig = (() => {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw), loaded: false };
  } catch {
    /* ignorieren */
  }
  return DEFAULTS;
})();
const listeners = new Set<() => void>();

export function getRemoteConfig() {
  return state;
}

export function useRemoteConfig(): RemoteConfig {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

function pick<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

export async function refreshRemoteConfig() {
  const sb = await getSupabase().catch(() => null);
  if (!sb) {
    state = { ...state, loaded: true };
    listeners.forEach((l) => l());
    return;
  }
  const [flagsRes, cfgRes] = await Promise.all([sb.from('feature_flags').select('key, enabled, description').order('key'), sb.from('app_config').select('key, value')]);
  if (flagsRes.error || cfgRes.error) return;
  const flags = { ...DEFAULTS.flags };
  for (const f of flagsRes.data ?? []) if (f.key in flags) flags[f.key as FlagKey] = f.enabled === true;
  const cfg = new Map((cfgRes.data ?? []).map((r) => [r.key as string, r.value as unknown]));
  const m = (cfg.get('maintenance') ?? {}) as { enabled?: unknown; message?: unknown };
  const a = (cfg.get('announcement') ?? {}) as { text?: unknown };
  const hidden = cfg.get('hidden_fonts');
  state = {
    loaded: true,
    flags,
    flagInfo: (flagsRes.data ?? []).map((f) => ({ key: String(f.key), enabled: f.enabled === true, description: String(f.description ?? '') })),
    maintenance: { enabled: m.enabled === true, message: typeof m.message === 'string' ? m.message.slice(0, 500) : '' },
    announcement: typeof a.text === 'string' ? a.text.slice(0, 300) : '',
    hiddenFonts: Array.isArray(hidden) ? hidden.filter((x): x is string => typeof x === 'string').slice(0, 200) : [],
    seasonal: pick((cfg.get('seasonal') as { mode?: unknown } | undefined)?.mode, ['auto', 'on', 'off'] as const, 'auto'),
    introDefault: pick((cfg.get('intro') as { mode?: unknown } | undefined)?.mode, ['auto', 'full', 'short', 'off'] as const, 'auto'),
  };
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(state));
  } catch {
    /* ignorieren */
  }
  listeners.forEach((l) => l());
}
