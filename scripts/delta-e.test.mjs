// Guards the colour choices in static/practice/index.html (SW-147): the pairs a singer has to tell
// apart must stay at ΔE 25 or more under protanopia and deuteranopia, in both themes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { check, themeColours, distance, FLOOR } from "./delta-e.mjs";

test("every floor pair clears the ΔE floor", () => {
  const low = check().filter((r) => r.floor && r.de < FLOOR).map((r) => `${r.theme} ${r.pair} ${r.mode} ${r.de.toFixed(1)}`);
  assert.deepEqual(low, []);
});

test("the check can fail: the old dark-mode green and amber were too close under protanopia", () => {
  const dark = themeColours().dark;
  assert.ok(distance("#3fb950", dark.help, "protanopia") < FLOOR);
});

test("black and white are far apart and a colour is zero from itself", () => {
  assert.ok(distance("#000000", "#ffffff", "achromatopsia") > 95);
  assert.equal(distance("#19665c", "#19665c", "deuteranopia"), 0);
});

test("both themes expose every state colour", () => {
  for (const t of Object.values(themeColours())) for (const k of ["ok", "help", "skip", "cur", "warn"]) assert.match(t[k], /^#[0-9a-f]{6}$/i);
});

test("a three-digit colour is read, not replaced by the light theme's", () => {
  const css = ":root { --skip:#a0a0a0; --ok:#19665c; } @media (prefers-color-scheme: dark) { :root { --skip:#666; } }";
  assert.deepEqual(themeColours(css).dark, { skip: "#666666", ok: "#19665c" });
});
