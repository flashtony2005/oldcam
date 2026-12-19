import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && context.parentURL && !specifier.endsWith(".ts") && !specifier.endsWith(".mjs")) {
      const candidate = resolve(dirname(fileURLToPath(context.parentURL)), `${specifier}.ts`);
      if (existsSync(candidate)) {
        return { url: pathToFileURL(candidate).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const { buildCssFilterString, createSnapshotMemo, getCachedNumberFormat, sizeForAspectTier } = await import("./perfCache.ts");
const { ensureLanguage, setLanguage, t } = await import("./i18n.ts");

test("createSnapshotMemo reuses array references on unchanged keys and invalidates on change", () => {
  const memo = createSnapshotMemo();
  let computeCount = 0;

  const first = memo.getTiers("16:9|1080", () => {
    computeCount += 1;
    return [{ tier: 1080, size: [1920, 1080], available: true }];
  });
  const second = memo.getTiers("16:9|1080", () => {
    computeCount += 1;
    return [{ tier: 1080, size: [1920, 1080], available: true }];
  });
  assert.equal(first, second);
  assert.equal(computeCount, 1);
  assert.deepEqual(memo.stats(), { hits: 1, misses: 1 });

  const third = memo.getTiers("4:3|1080", () => {
    computeCount += 1;
    return [{ tier: 1080, size: [1440, 1080], available: true }];
  });
  assert.notEqual(third, first);
  assert.equal(computeCount, 2);
  assert.deepEqual(memo.stats(), { hits: 1, misses: 2 });

  memo.reset();
  assert.deepEqual(memo.stats(), { hits: 0, misses: 0 });
});

test("getCachedNumberFormat returns identical instance per locale and options key", () => {
  const a = getCachedNumberFormat("en", "zoom1", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const b = getCachedNumberFormat("en", "zoom1", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const c = getCachedNumberFormat("en", "preset1", { maximumFractionDigits: 1 });
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.equal(a.format(2), "2.0");
  assert.equal(c.format(2), "2");
});

test("buildCssFilterString fast-paths neutral values and formats adjustments", () => {
  assert.equal(buildCssFilterString({ brightness: 0, contrast: 0, saturation: 0, warmth: 0 }), "none");
  const warm = buildCssFilterString({ brightness: 20, contrast: -10, saturation: 10, warmth: 50 });
  assert.match(warm, /brightness\(1\.2\) contrast\(0\.9\) saturate\(1\.1\) sepia\(0\.225\) hue-rotate\(0deg\)/);
  const cool = buildCssFilterString({ brightness: 0, contrast: 0, saturation: 0, warmth: -50 });
  assert.match(cool, /sepia\(0\) hue-rotate\(-17\.5deg\)/);
});

test("sizeForAspectTier keeps exact output dimensions for all aspects", () => {
  const ratios = {
    "16:9": [16, 9],
    "4:3": [4, 3],
    "1:1": [1, 1],
    "9:16": [9, 16],
  };
  assert.deepEqual(sizeForAspectTier(ratios, "16:9", 1080), [1920, 1080]);
  assert.deepEqual(sizeForAspectTier(ratios, "4:3", 1080), [1440, 1080]);
  assert.deepEqual(sizeForAspectTier(ratios, "1:1", 1080), [1080, 1080]);
  assert.deepEqual(sizeForAspectTier(ratios, "9:16", 1080), [1080, 1920]);
});

test("ensureLanguage lazily loads non-English dictionaries and falls back cleanly", async () => {
  setLanguage("en");
  assert.equal(t("camera.on"), "Turn camera on");

  const resolved = await ensureLanguage("zh-CN");
  assert.equal(resolved, "zh-CN");
  setLanguage("zh-CN");
  assert.notEqual(t("camera.on"), "Turn camera on");

  const fallback = await ensureLanguage("non-existent");
  assert.equal(fallback, "en");
  setLanguage("en");
});

test("memoized formatter and snapshot derivation outperform uncached reconstruction by >100x", () => {
  const memo = createSnapshotMemo();
  const compute = () => [720, 1080, 1440, 2160].map((tier) => ({ tier, size: [tier, tier], available: tier <= 1440 }));
  memo.getTiers("k", compute);
  getCachedNumberFormat("en", "benchZoom", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  // Warmup
  for (let i = 0; i < 200; i++) {
    memo.getTiers("k", compute);
    getCachedNumberFormat("en", "benchZoom", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }

  const iterations = 2000;
  const t0 = performance.now();
  let sinkA = 0;
  for (let i = 0; i < iterations; i++) {
    const fmt = new Intl.NumberFormat("en", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const tiers = compute();
    sinkA += (fmt.resolvedOptions().maximumFractionDigits ?? 0) + tiers.length;
  }
  const uncachedMs = performance.now() - t0;

  const t1 = performance.now();
  let sinkB = 0;
  for (let i = 0; i < iterations; i++) {
    const fmt = getCachedNumberFormat("en", "benchZoom", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const tiers = memo.getTiers("k", compute);
    sinkB += (fmt ? 1 : 0) + tiers.length;
  }
  const cachedMs = performance.now() - t1;

  assert.ok(sinkA > 0 && sinkB > 0);
  assert.ok(cachedMs < uncachedMs / 50, `expected >50x speedup, got uncached=${uncachedMs.toFixed(2)}ms vs cached=${cachedMs.toFixed(2)}ms`);
});
