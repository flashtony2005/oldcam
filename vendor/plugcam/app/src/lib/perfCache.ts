// Lightweight memoization caches shared across the snapshot pipeline, preview renderer, and UI formatters.

import type { AspectOption, CameraView, ColorAdjust, FpsOption, OutputAspect, TierOption } from "./api";

const intlCache = new Map<string, Intl.NumberFormat>();

export function getCachedNumberFormat(
  locale: string,
  optionsKey: string,
  options: Intl.NumberFormatOptions,
): Intl.NumberFormat {
  const key = `${locale}|${optionsKey}`;
  let fmt = intlCache.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale, options);
    intlCache.set(key, fmt);
  }
  return fmt;
}

export function buildCssFilterString(color: ColorAdjust): string {
  if (color.brightness === 0 && color.contrast === 0 && color.saturation === 0 && color.warmth === 0) {
    return "none";
  }
  const bVal = Math.max(0.2, 1 + color.brightness / 100);
  const cVal = Math.max(0.2, 1 + color.contrast / 100);
  const sVal = Math.max(0, 1 + color.saturation / 100);
  const sepiaVal = color.warmth > 0 ? (color.warmth / 100) * 0.45 : 0;
  const hueVal = color.warmth < 0 ? (color.warmth / 100) * 35 : 0;
  return `brightness(${bVal}) contrast(${cVal}) saturate(${sVal}) sepia(${sepiaVal}) hue-rotate(${hueVal}deg)`;
}

export interface SnapshotMemo {
  getTiers(key: string, compute: () => TierOption[]): TierOption[];
  getAspects(key: string, compute: () => AspectOption[]): AspectOption[];
  getFpsOptions(key: string, compute: () => FpsOption[]): FpsOption[];
  getCameras(key: string, compute: () => CameraView[]): CameraView[];
  getHiddenCopy(key: string, compute: () => string[]): string[];
  stats(): { hits: number; misses: number };
  reset(): void;
}

export function createSnapshotMemo(): SnapshotMemo {
  let tiersEntry: { key: string; value: TierOption[] } | null = null;
  let aspectsEntry: { key: string; value: AspectOption[] } | null = null;
  let fpsEntry: { key: string; value: FpsOption[] } | null = null;
  let camerasEntry: { key: string; value: CameraView[] } | null = null;
  let hiddenEntry: { key: string; value: string[] } | null = null;
  let hits = 0;
  let misses = 0;

  return {
    getTiers(key, compute) {
      if (tiersEntry && tiersEntry.key === key) {
        hits += 1;
        return tiersEntry.value;
      }
      misses += 1;
      const value = compute();
      tiersEntry = { key, value };
      return value;
    },
    getAspects(key, compute) {
      if (aspectsEntry && aspectsEntry.key === key) {
        hits += 1;
        return aspectsEntry.value;
      }
      misses += 1;
      const value = compute();
      aspectsEntry = { key, value };
      return value;
    },
    getFpsOptions(key, compute) {
      if (fpsEntry && fpsEntry.key === key) {
        hits += 1;
        return fpsEntry.value;
      }
      misses += 1;
      const value = compute();
      fpsEntry = { key, value };
      return value;
    },
    getCameras(key, compute) {
      if (camerasEntry && camerasEntry.key === key) {
        hits += 1;
        return camerasEntry.value;
      }
      misses += 1;
      const value = compute();
      camerasEntry = { key, value };
      return value;
    },
    getHiddenCopy(key, compute) {
      if (hiddenEntry && hiddenEntry.key === key) {
        hits += 1;
        return hiddenEntry.value;
      }
      misses += 1;
      const value = compute();
      hiddenEntry = { key, value };
      return value;
    },
    stats() {
      return { hits, misses };
    },
    reset() {
      tiersEntry = null;
      aspectsEntry = null;
      fpsEntry = null;
      camerasEntry = null;
      hiddenEntry = null;
      hits = 0;
      misses = 0;
    },
  };
}

export function sizeForAspectTier(
  ratios: Record<OutputAspect, [number, number]>,
  aspect: OutputAspect,
  tier: 720 | 1080 | 1440 | 2160,
): [number, number] {
  const [aw, ah] = ratios[aspect];
  if (aspect === "9:16") {
    return [tier, Math.round((tier * ah) / aw)];
  }
  if (aspect === "1:1") return [tier, tier];
  return [Math.round((tier * aw) / ah), tier];
}
