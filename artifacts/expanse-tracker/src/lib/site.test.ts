import assert from "node:assert/strict";
import { test } from "node:test";
import { contrast, hslToken, readableUnderWhite } from "./site-colors.ts";
import { DEFAULT_SITE, appCss, publicPageVars, siteFrom } from "./site.ts";

test("cleared wording goes back to the built-in one, switches stay as set", () => {
  const site = siteFrom({ heroTitle: "", brandName: "Hisab", features: [], showSteps: false });
  assert.equal(site.heroTitle, DEFAULT_SITE.heroTitle);
  assert.equal(site.brandName, "Hisab");
  assert.deepEqual(site.features, DEFAULT_SITE.features);
  assert.equal(site.showSteps, false);
});

test("without chosen colors nothing is overridden", () => {
  assert.equal(appCss(DEFAULT_SITE), "");
  assert.deepEqual(publicPageVars(DEFAULT_SITE), {});
});

test("colors become theme tokens, and only for the light look", () => {
  assert.equal(hslToken("#253b4c"), "206 35% 22%");
  assert.equal(hslToken("#ffffff"), "0 0% 100%");
  assert.match(appCss({ ...DEFAULT_SITE, buttonColor: "#253b4c" }), /^:root:not\(\.dark\)\{--primary:|--primary:206 35% 22%/);
});

test("a pale button color is darkened until white text can be read on it", () => {
  assert.ok(contrast(readableUnderWhite("#ffee88"), "#ffffff") >= 4.5);
  assert.equal(readableUnderWhite("#253b4c"), "#253b4c");
});
