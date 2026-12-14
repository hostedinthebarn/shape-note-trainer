// Colour-vision check (SW-147): are the app's state colours still apart under colour-vision
// deficiency? Reads --ok, --help, --skip, --cur and --warn from static/practice/index.html (both
// themes, never copies), simulates protanopia, deuteranopia and tritanopia at full severity
// (Machado, Oliveira & Fernandes 2009) plus achromatopsia (luminance only), and prints the CIE76
// ΔE in CIELAB for each pair. Fails when a floor pair drops below FLOOR. Colour is only one cue:
// every state also has a marker (H, ✕, ✓, ▲, ▼), which e2e/colour-blind.e2e.ts checks.
//   node scripts/delta-e.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const FLOOR = 25;   // hard floor, ΔE
export const TARGET = 30;  // aim; below this is reported as a warning, not a failure

const M = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
export const MODES = ["none", "protanopia", "deuteranopia", "tritanopia", "achromatopsia"];

const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLin = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const parse = (hex) => [1, 3, 5].map((i) => toLin(parseInt(hex.slice(i, i + 2), 16) / 255));

export function simulate(rgbLin, mode) {
  if (mode === "none") return rgbLin;
  if (mode === "achromatopsia") {
    const y = 0.2126 * rgbLin[0] + 0.7152 * rgbLin[1] + 0.0722 * rgbLin[2];
    return [y, y, y];
  }
  return M[mode].map((row) => Math.min(1, Math.max(0, row[0] * rgbLin[0] + row[1] * rgbLin[1] + row[2] * rgbLin[2])));
}

export function lab(rgbLin) {
  const [r, g, b] = rgbLin;
  const X = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const Y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const Z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const [fx, fy, fz] = [f(X), f(Y), f(Z)];
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
export const deltaE = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const distance = (hexA, hexB, mode) => deltaE(lab(simulate(parse(hexA), mode)), lab(simulate(parse(hexB), mode)));

/** The custom properties of both themes, read from the practice page's CSS. */
export function themeColours(html = readFileSync(fileURLToPath(new URL("../static/practice/index.html", import.meta.url)), "utf8")) {
  const grab = (block) => Object.fromEntries([...block.matchAll(/--([a-z]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));
  const light = html.match(/:root\s*\{([^}]*)\}/);
  const dark = html.match(/prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([^}]*)\}/);
  if (!light || !dark) throw new Error("delta-e: could not find the two :root blocks in static/practice/index.html");
  return { light: grab(light[1]), dark: { ...grab(light[1]), ...grab(dark[1]) } };
}

/** Pairs that must clear FLOOR (the ones a singer has to tell apart on screen), by theme. */
export const FLOOR_PAIRS = [
  { theme: "dark", a: "ok", b: "help", modes: ["protanopia", "deuteranopia"], why: "dark mode green vs amber" },
  { theme: "light", a: "ok", b: "help", modes: ["protanopia", "deuteranopia"], why: "light mode green vs amber" },
  { theme: "dark", a: "warn", b: "ok", modes: ["protanopia", "deuteranopia"], why: "dark mode ball: red vs green" },
  { theme: "light", a: "warn", b: "ok", modes: ["protanopia", "deuteranopia"], why: "light mode ball: red vs green" },
];

export function check(colours = themeColours()) {
  const rows = [];
  for (const theme of ["light", "dark"]) {
    const c = colours[theme];
    const names = ["ok", "help", "skip", "cur", "warn"];
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
      for (const mode of MODES.slice(1)) {
        const fp = FLOOR_PAIRS.find((p) => p.theme === theme && p.modes.includes(mode)
          && ((p.a === names[i] && p.b === names[j]) || (p.a === names[j] && p.b === names[i])));
        rows.push({ theme, pair: `${names[i]}/${names[j]}`, mode, de: distance(c[names[i]], c[names[j]], mode), floor: !!fp });
      }
    }
  }
  return rows;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rows = check();
  let bad = 0;
  for (const r of rows) {
    const flag = r.floor && r.de < FLOOR ? "FAIL" : r.floor && r.de < TARGET ? "low " : r.floor ? "ok  " : "info";
    if (flag === "FAIL") bad++;
    console.log(`${flag} ${r.theme.padEnd(5)} ${r.pair.padEnd(9)} ${r.mode.padEnd(13)} ΔE ${r.de.toFixed(1)}`);
  }
  console.log(bad ? `delta-e: ${bad} floor pair(s) under ΔE ${FLOOR}` : `delta-e: every floor pair is at ΔE ${FLOOR} or more (target ${TARGET})`);
  process.exit(bad ? 1 : 0);
}
