// Colour-vision check (SW-147, follow-up to SW-54). Drives the real built app in Chrome with
// Emulation.setEmulatedVisionDeficiency (protanopia, deuteranopia, tritanopia, achromatopsia, and
// none as the baseline), in light and dark, and checks the two screens whose note states are told
// apart by colour: the exercise (shape ladder, and the scrolling staff) and the summary. Every
// state must also carry a cue that isn't colour: a letter or symbol, or a size. The staff's H and ✕
// markers must not sit on a staff line, ledger line or stem. Screenshots go to the test output
// folder (git-ignored); the colour distances themselves are scripts/delta-e.mjs.
//
// The app is driven through its own `window.__snt` hook (state, go(), engine), so no microphone is
// needed: the page is put into a fixed state and the screen it draws is what gets checked.
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

const SCHEMES = ["light", "dark"] as const;
const MODES = ["none", "protanopia", "deuteranopia", "tritanopia", "achromatopsia"] as const;

/** Tenor settings in localStorage before the app starts, so it opens on the levels screen. */
async function openApp(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("snt.settings.v1", JSON.stringify({ voicePart: "T", doMidi: 60, alwaysMyDo: false, strict: false }));
  });
  await page.goto("/practice/");
  await expect(page.locator(".level").first()).toBeVisible();
  await page.evaluate(() => document.fonts.load("40px Bravura"));
}

const exerciseJs = (clef: string, doMidi: number, degrees: number[]) => `{
  level: 3, clef: ${JSON.stringify(clef)}, key: keyForDo(${doMidi}),
  melody: { degrees: ${JSON.stringify(degrees)}, rhythm: ${JSON.stringify(degrees.map(() => 1))} } }`;

/** The exercise screen with notes 0-3 done, helped, skipped, done, note 4 current and the rest ahead. */
async function showExercise(page: Page, opts: { staff: boolean }) {
  await page.evaluate(`(async () => {
    const { init } = await import("/js/core/scoring.js");
    const { keyForDo } = await import("/js/core/keys.js");
    const { S, go } = window.__snt;
    const exercise = ${exerciseJs("bass", 60, [0, 1, 2, 3, 4, 3, 2, 1])};
    const res = (outcome) => ({ outcome, cents: outcome === "skipped" ? null : 5, settleMs: outcome === "skipped" ? null : 900 });
    const base = init({ steps: exercise.melody.degrees, doHz: 440 * 2 ** ((60 - 69) / 12), strict: false }, 0);
    S.run = { exercise, phase: "sing", trace: [], showStaff: ${opts.staff}, keyChanged: false,
      scoring: { ...base, noteIndex: 4, results: [res("unaided"), res("helped"), res("skipped"), res("unaided")] } };
    go("exercise");
  })()`);
  await expect(page.locator("#say")).toBeVisible();
}

/** Feeds the ladder ball: in tune, or 90 cents sharp or flat of the current note (sol). */
async function setBall(page: Page, kind: "in" | "sharp" | "flat") {
  const cents = { in: 0, sharp: 90, flat: -90 }[kind];
  await page.evaluate(`(async () => {
    const { step } = await import("/js/core/scoring.js");
    const { newHold } = await import("/js/core/hold.js");
    const { S, engine } = window.__snt;
    const run = S.run;
    const hz = run.scoring.config.doHz * 2 ** ((700 + ${cents}) / 1200);
    let sc = { ...run.scoring, hold: newHold() };
    for (const t of [1000, 1040, 1080]) sc = step(sc, { type: "reading", t, hz });
    run.scoring = sc;
    run.trace = [{ t: engine.now(), pos: 4 + ${cents} / 180 }];
  })()`);
}

/** The summary screen: a mix of unaided, helped and skipped notes, some of them off the staff. */
async function showSummary(page: Page, clef: string, doMidi: number, outcomes = ["unaided", "helped", "skipped", "unaided", "helped", "skipped", "unaided", "unaided"]) {
  await page.evaluate(`(async () => {
    const { keyForDo } = await import("/js/core/keys.js");
    const { S, go } = window.__snt;
    const exercise = ${exerciseJs(clef, doMidi, [0, -3, -2, 2, 4, 7, 5, 0])};
    const r = (outcome) => ({ outcome, cents: outcome === "skipped" ? null : -8, settleMs: outcome === "skipped" ? null : 900 });
    const results = ${JSON.stringify(outcomes)}.map(r);
    S.last = { attempt: { exercise, results, strict: false, finishedAt: "2026-12-14T00:00:00.000Z" }, streak: 0, suggestUp: false };
    go("summary");
  })()`);
  await expect(page.locator("svg.staff text.mk").first()).toBeVisible();
}

/** The most colour any pixel of a PNG has (max of |r-g| and |g-b|), measured in the page itself. */
async function maxChroma(page: Page, png: Buffer): Promise<number> {
  return page.evaluate(async (b64) => {
    const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
    const bmp = await createImageBitmap(blob);
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = c.getContext("2d")!;
    ctx.drawImage(bmp, 0, 0);
    const d = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
    let m = 0;
    for (let i = 0; i < d.length; i += 4) m = Math.max(m, Math.abs(d[i] - d[i + 1]), Math.abs(d[i + 1] - d[i + 2]));
    return m;
  }, png.toString("base64"));
}

/** Screenshot to the output folder, and check the emulation really is on (a grey picture in achromatopsia, a coloured one otherwise). */
async function shoot(page: Page, name: string, mode: string, testInfo: import("@playwright/test").TestInfo) {
  const png = await page.screenshot({ fullPage: true, path: testInfo.outputPath(`${name}.png`) });
  const chroma = await maxChroma(page, png);
  if (mode === "achromatopsia") expect(chroma, `${name}: achromatopsia screenshot should be grey`).toBeLessThanOrEqual(6);
  else expect(chroma, `${name}: ${mode} screenshot should still have colour`).toBeGreaterThan(40);
}

for (const scheme of SCHEMES) for (const mode of MODES) {
  test.describe(`${scheme} / ${mode}`, () => {
    test.use({ colorScheme: scheme, viewport: { width: 390, height: 844 } });

    test.beforeEach(async ({ page, context }) => {
      await openApp(page);
      const cdp = await context.newCDPSession(page);
      await cdp.send("Emulation.setEmulatedVisionDeficiency", { type: mode });
    });

    test("exercise ladder: every note state and the ball carry a cue that isn't colour", async ({ page }, testInfo) => {
      await showExercise(page, { staff: false });

      // Strip: done, helped, skipped, done, current, then three still to sing.
      const cues = await page.evaluate(() => [...document.querySelectorAll(".strip span")].map((el) => ({
        cls: el.className,
        mark: getComputedStyle(el, "::after").content.replace(/["']/g, ""),
        scale: getComputedStyle(el.querySelector("svg")!).transform,
      })));
      const sig = (c: (typeof cues)[number]) => `${c.mark}|${c.scale}`; // never the class: that isn't visible
      const states = new Map(cues.map((c) => [c.cls || "pending", sig(c)]));
      expect([...states.keys()].sort()).toEqual(["cur", "done", "helped", "pending", "skipped"]);
      expect(new Set(states.values()).size, "each strip state needs its own marker or size").toBe(5);
      const marks = Object.fromEntries(cues.map((c) => [c.cls || "pending", c.mark]));
      expect(marks).toMatchObject({ done: "✓", helped: "H", skipped: "✕" });

      // Ball: in tune is a ✓ on a solid disc; sharp and flat are arrows on a ring.
      const seen = new Map<string, { text: string; label: string | null; solid: boolean }>();
      for (const kind of ["in", "sharp", "flat"] as const) {
        await setBall(page, kind);
        const want = { in: "✓", sharp: "▼", flat: "▲" }[kind];
        await expect(page.locator("#ball")).toHaveText(want);
        await expect(page.locator("#ball")).not.toHaveClass(/\boff\b/);
        seen.set(kind, await page.evaluate(() => {
          const b = document.querySelector("#ball")!;
          return { text: b.textContent ?? "", label: b.getAttribute("aria-label"), solid: b.classList.contains("in") };
        }));
        await shoot(page, `ladder-ball-${kind}`, mode, testInfo);
      }
      expect(new Set([...seen.values()].map((s) => s.text)).size).toBe(3);
      expect(new Set([...seen.values()].map((s) => s.label)).size).toBe(3);
      expect(seen.get("in")!.solid).toBe(true);
      expect(seen.get("sharp")!.solid).toBe(false);
      expect(seen.get("flat")!.solid).toBe(false);
    });

    test("exercise staff: helped and skipped notes get distinct letters", async ({ page }, testInfo) => {
      await showExercise(page, { staff: true });
      await shoot(page, "exercise-staff", mode, testInfo);
      const marks = await page.evaluate(() => [...document.querySelectorAll("svg.staff text.mk")].map((t) => `${t.getAttribute("class")}:${t.textContent}`));
      expect(marks.sort()).toEqual(["mk helped:H", "mk skipped:✕"]);
    });

    test("summary: helped and skipped notes get distinct letters on the staff and in the list", async ({ page }, testInfo) => {
      await showSummary(page, "bass", 60);
      await shoot(page, "summary", mode, testInfo);
      const staffMarks = await page.evaluate(() => [...document.querySelectorAll("svg.staff text.mk")].map((t) => `${t.classList[1]}:${t.textContent}`));
      expect(staffMarks.sort()).toEqual(["helped:H", "helped:H", "skipped:✕", "skipped:✕"]);
      const listMarks = await page.evaluate(() => [...document.querySelectorAll(".mark")].map((t) => `${t.classList[1]}:${t.textContent}`));
      expect(listMarks.sort()).toEqual(["helped:H", "helped:H", "skipped:✕", "skipped:✕"]);
    });
  });
}

// Geometry: where the marker's ink sits against every line drawn in the same SVG. Doesn't depend on
// colour, so it runs once per theme-free viewport, at the narrowest phone, a normal phone and the
// widest the app lays out (520).
const COLLISION = `(() => {
  const ctx = document.createElement("canvas").getContext("2d");
  const hits = [];
  for (const svg of document.querySelectorAll("svg.staff")) {
    const scale = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
    const lines = [...svg.querySelectorAll("line")].map((l) => {
      const [x1, y1, x2, y2] = ["x1", "y1", "x2", "y2"].map((a) => +l.getAttribute(a));
      const w = +l.getAttribute("stroke-width") / 2;
      return { kind: l.getAttribute("class"), x0: Math.min(x1, x2) - w, x1: Math.max(x1, x2) + w, y0: Math.min(y1, y2) - w, y1: Math.max(y1, y2) + w };
    });
    for (const t of svg.querySelectorAll("text.mk")) {
      const cs = getComputedStyle(t);
      ctx.font = cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
      const m = ctx.measureText(t.textContent);
      const x = +t.getAttribute("x"), y = +t.getAttribute("y");
      const ink = { x0: x - m.actualBoundingBoxLeft, x1: x + m.actualBoundingBoxRight, y0: y - m.actualBoundingBoxAscent, y1: y + m.actualBoundingBoxDescent };
      const label = t.textContent + " at x=" + x.toFixed(0) + " (" + t.getAttribute("class") + ")";
      for (const l of lines) if (l.x0 < ink.x1 && l.x1 > ink.x0 && l.y0 < ink.y1 && l.y1 > ink.y0) hits.push(label + " touches a " + l.kind + " line");
      if (ink.y1 > svg.viewBox.baseVal.height || ink.y0 < 0) hits.push(label + " is clipped by the SVG edge");
    }
  }
  return hits;
})()`;

// The markers' boxes against every notehead: a head is one staff space tall, so its centre is enough.
const HEAD_COLLISION = `(() => {
  const hits = [];
  for (const svg of document.querySelectorAll("svg.staff")) {
    const marks = [...svg.querySelectorAll("text.mk")].map((t) => +t.getAttribute("y") - 9);
    const heads = [...svg.querySelectorAll("g.note text.g")].map((t) => +t.getAttribute("y") + +t.getAttribute("font-size") / 8);
    for (const m of marks) for (const h of heads) if (h > m && h - m < 20) hits.push("marker top " + m.toFixed(1) + " is above a notehead's foot at " + h.toFixed(1));
  }
  return hits;
})()`;

for (const width of [320, 390, 520]) {
  test.describe(`staff markers at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });
    for (const [clef, doMidi] of [["bass", 60], ["treble", 62]] as const) {
      test(`summary, ${clef} clef: no marker touches a line`, async ({ page }) => {
        await openApp(page);
        await showSummary(page, clef, doMidi);
        expect(await page.evaluate(COLLISION)).toEqual([]);
      });
    }
    // The lowest notes the app can set: alto, "Always my do" on a low do, so low la hangs on ledger lines.
    test("summary, notes far below the staff: no marker touches a line or a notehead", async ({ page }) => {
      await openApp(page);
      await showSummary(page, "treble", 55, ["helped", "skipped", "helped", "unaided", "unaided", "unaided", "unaided", "skipped"]);
      expect(await page.evaluate(COLLISION)).toEqual([]);
      expect(await page.evaluate(HEAD_COLLISION)).toEqual([]);
    });
    test("exercise staff: no marker touches a line", async ({ page }) => {
      await openApp(page);
      await showExercise(page, { staff: true });
      expect(await page.evaluate(COLLISION)).toEqual([]);
    });
  });
}
