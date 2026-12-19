// UI strings. The backend picks the language (setting, else Windows) and sends it in
// Snapshot.language; the dictionaries live in ./locales, English is the source of keys.

import type { Os } from "./api";
import en, { type Key, type Messages } from "./locales/en";

/** Same codes and order as `SUPPORTED_LANGUAGES` in src-tauri/src/app/i18n.rs. */
export const LANGUAGES: { code: string; name: string; load: () => Promise<Messages> }[] = [
  { code: "en", name: "English", load: async () => en },
  { code: "de", name: "Deutsch", load: () => import("./locales/de").then((m) => m.default) },
  { code: "es", name: "Español", load: () => import("./locales/es").then((m) => m.default) },
  { code: "fr", name: "Français", load: () => import("./locales/fr").then((m) => m.default) },
  { code: "it", name: "Italiano", load: () => import("./locales/it").then((m) => m.default) },
  { code: "pl", name: "Polski", load: () => import("./locales/pl").then((m) => m.default) },
  { code: "pt-BR", name: "Português (Brasil)", load: () => import("./locales/pt-BR").then((m) => m.default) },
  { code: "tr", name: "Türkçe", load: () => import("./locales/tr").then((m) => m.default) },
  { code: "uk", name: "Українська", load: () => import("./locales/uk").then((m) => m.default) },
  { code: "ru", name: "Русский", load: () => import("./locales/ru").then((m) => m.default) },
  { code: "ja", name: "日本語", load: () => import("./locales/ja").then((m) => m.default) },
  { code: "ko", name: "한국어", load: () => import("./locales/ko").then((m) => m.default) },
  { code: "zh-CN", name: "简体中文", load: () => import("./locales/zh-CN").then((m) => m.default) },
];

const loaded = new Map<string, Messages>([["en", en]]);
const inflight = new Map<string, Promise<Messages>>();

let dict: Messages = en;
let os: Os = "windows";

/** On Linux these keys give way to a sibling key; Windows never reads this map. */
const LINUX: Partial<Record<Key, Key>> = {
  "set.language.system": "set.language.system.linux",
  "set.launchAtLogin": "set.launchAtLogin.linux",
  "set.checkUpdates.hint": "set.checkUpdates.hint.linux",
  "status.adbMissing.hint": "status.adbMissing.hint.linux",
  "portable.camera.title": "portable.camera.title.linux",
  "portable.camera.hint": "portable.camera.hint.linux",
  "portable.camera.failed": "portable.camera.failed.linux",
  "set.mic.cable": "set.mic.cable.linux",
  "set.mic.soundSettings": "set.mic.soundSettings.linux",
};

export function setOs(code: Os) {
  os = code;
}

export async function ensureLanguage(code: string): Promise<string> {
  const lang = LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
  if (!loaded.has(lang.code)) {
    let pending = inflight.get(lang.code);
    if (!pending) {
      pending = lang.load().then((msgs) => {
        loaded.set(lang.code, msgs);
        inflight.delete(lang.code);
        return msgs;
      });
      inflight.set(lang.code, pending);
    }
    await pending;
  }
  return lang.code;
}

export function setLanguage(code: string) {
  const lang = LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
  dict = loaded.get(lang.code) ?? en;
  if (typeof document !== "undefined") {
    document.documentElement.lang = lang.code;
  }
}

/** For keys built at run time, e.g. from an error code. */
export function hasKey(key: string): key is Key {
  return key in en;
}

export function t(key: Key, params: Record<string, string | number> = {}): string {
  const text = dict[os === "linux" ? (LINUX[key] ?? key) : key];
  return text.replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? ""));
}
