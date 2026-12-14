// Second-cue letters under helped and skipped notes (SW-54, SW-147): they sit in one row below
// everything else drawn in the system, so no staff line, ledger line or stem can run through one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { staffSvg } from "./staff-svg.ts";
import { layoutStaff } from "../core/layout.ts";
import { keyForDo } from "../core/keys.ts";

const melody = { degrees: [0, -3, -2, 2, 4, 7, 5, 0], rhythm: [1, 1, 1, 1, 1, 1, 1, 1] };
const mark = (svg: string) => [...svg.matchAll(/<text class="mk (\w+)" x="([\d.]+)" y="([\d.]+)">(.)<\/text>/g)].map((m) => ({ cls: m[1], x: +m[2], y: +m[3], ch: m[4] }));
const lineYs = (svg: string) => [...svg.matchAll(/<line [^>]*y1="([\d.]+)"[^>]*y2="([\d.]+)"/g)].flatMap((m) => [+m[1], +m[2]]);

for (const clef of ["bass", "treble"] as const) {
  test(`${clef}: markers are H and ✕ only on helped and skipped notes, below every line`, () => {
    const layout = layoutStaff(melody, clef, keyForDo(clef === "bass" ? 60 : 62), 40);
    const cls = ["", "helped", "skipped", "", "helped", "skipped", "", ""];
    const st = staffSvg(layout, { sp: 8.5, padTop: 5, padBottom: 5, classOf: (i) => cls[i] });
    const marks = mark(st.svg);
    assert.deepEqual(marks.map((m) => m.ch + m.cls), ["Hhelped", "✕skipped", "Hhelped", "✕skipped"]);
    const sys = (y: number) => Math.floor(y / ((5 + 4 + 5) * 8.5));
    for (const m of marks) {
      const lowest = Math.max(...lineYs(st.svg).filter((y) => sys(y) === sys(m.y)));
      assert.ok(m.y - 8.5 * 0.6 > lowest, `marker at y=${m.y} should clear the lowest line at y=${lowest}`);
      assert.ok(m.y < st.height, "marker stays inside the SVG");
    }
  });
}

test("no markers when nothing is helped or skipped", () => {
  const st = staffSvg(layoutStaff(melody, "bass", keyForDo(60), 40), { sp: 8.5, classOf: () => "" });
  assert.deepEqual(mark(st.svg), []);
});

test("notes far below the staff: the system grows, and the marker stays under the lowest head and ledger line", () => {
  const low = { degrees: [-3, 0, -3, 0], rhythm: [1, 1, 1, 1] };
  const layout = layoutStaff(low, "treble", keyForDo(55), 40), sp = 8.5;
  const st = staffSvg(layout, { sp, padTop: 5, padBottom: 5, classOf: (i) => (i === 0 ? "skipped" : "") });
  const [m] = mark(st.svg);
  const foot = Math.max(...lineYs(st.svg), ...layout.anchors.map((_, i) => st.anchor(i).y + sp / 2));
  assert.ok(m.y - 9 > foot, `marker top ${m.y - 9} should clear the lowest thing drawn, at ${foot}`);
  assert.ok(m.y < st.height, "marker stays inside the SVG");
});

test("the staff is the same height before and after a marker appears", () => {
  const layout = layoutStaff({ degrees: [-3, 0, 0, 0], rhythm: [1, 1, 1, 1] }, "treble", keyForDo(55), 40);
  const h = (cls: string) => staffSvg(layout, { sp: 12, padTop: 8, padBottom: 4, classOf: () => cls }).height;
  assert.equal(h(""), h("helped"));
});
