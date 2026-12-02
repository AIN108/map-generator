// 그림 스타일(기본·실사): 기본 스타일은 예전과 같고, 실사는 같은 시드면 같은 결과, SVG·저장 파일이 온전하다.

import assert from "node:assert/strict";
import { test } from "node:test";
import { fitCamera } from "../src/camera.ts";
import { buildDrawList, computeForest, type DrawList } from "../src/drawlist.ts";
import { parseSavedFile, toSavedFile } from "../src/edit.ts";
import { generateLayout } from "../src/layout.ts";
import { makePalette, tone } from "../src/palette.ts";
import { posHash } from "../src/rng.ts";

/** posHash(12.5, -40.25, 3)의 값. 바뀌면 같은 시드의 실사 장식이 달라진다. */
const POS_HASH_FIXED = 0.4228155422024429;
import { DEFAULT_LAYERS, paint } from "../src/paint.ts";
import { deriveScene } from "../src/scene.ts";
import { generateSite, type CampusType } from "../src/site.ts";
import { asCanvas, SvgContext } from "../src/svg.ts";

function drawList(seed: string, campus: CampusType, look: "basic" | "real"): DrawList {
  const site = generateSite(seed, 16, { type: campus });
  const layout = generateLayout(site, { seed, buildings: 16, hospital: true, name: "" });
  const cam = fitCamera(site.boundary, "mid", 1600, 1200);
  const scene = deriveScene(site, layout, seed, "forest", cam);
  return buildDrawList(scene, cam, makePalette("spring", "day", look), seed, computeForest(scene, cam, seed));
}

const flatten = (dl: DrawList): string => JSON.stringify(dl.cmds, (_k, v) => (v instanceof Float32Array ? Array.from(v) : v));

test("기본 스타일 색표는 스타일을 넘기지 않았을 때와 같다", () => {
  assert.deepEqual(makePalette("autumn", "dusk", "basic"), makePalette("autumn", "dusk"));
  assert.equal(tone(makePalette("spring", "day"), [200, 100, 50]), "rgb(200,100,50)");
  assert.notEqual(tone(makePalette("spring", "day", "real"), [200, 100, 50]), "rgb(200,100,50)", "실사는 채도를 낮춘다");
});

test("장식 난수는 정수 연산이라 값이 고정이다 (브라우저마다 같다)", () => {
  assert.equal(posHash(12.5, -40.25, 3), POS_HASH_FIXED);
  assert.equal(posHash(12.5, -40.25, 3), posHash(12.51, -40.24, 3), "1/16 단위로 반올림");
  for (let i = 0; i < 1000; i++) { const v = posHash(i * 7.3, -i * 1.9, i % 5); assert.ok(v >= 0 && v < 1); }
});

test("실사: 같은 시드는 같은 그리기 목록, 다른 시드는 다른 지면", () => {
  const a = drawList("look-a", "river", "real"), b = drawList("look-a", "river", "real");
  assert.equal(flatten(a), flatten(b));
  assert.notEqual(flatten(a), flatten(drawList("look-b", "river", "real")));
  // 이름표 자리는 스타일과 무관하다
  assert.deepEqual(a.labels, drawList("look-a", "river", "basic").labels);
});

test("실사 조감도 SVG: 값이 유한하고 태그가 맞게 닫힌다", () => {
  const dl = drawList("look-svg", "river", "real");
  const s = new SvgContext(1600, 1200);
  paint(asCanvas(s), dl, { scale: 1, x: 0, y: 0, ratio: 1, textScale: 1 }, DEFAULT_LAYERS, { name: "시험대학교", nameEn: "SIHEOM UNIVERSITY" });
  const out = s.toString();
  assert.doesNotMatch(out, /NaN|undefined|Infinity/);
  // 간단한 짝 맞추기: 여는 태그와 닫는 태그가 차례대로 맞는지
  const stack: string[] = [];
  for (const m of out.replace(/<\?xml[^>]*\?>/, "").matchAll(/<(\/?)([a-zA-Z]+)[^>]*?(\/?)>/g)) {
    if (m[3]) continue;
    if (m[1]) assert.equal(stack.pop(), m[2]); else stack.push(m[2]);
  }
  assert.deepEqual(stack, []);
});

test("저장 파일: 실사일 때만 스타일을 적고, 예전 파일은 기본으로 읽는다", () => {
  const site = generateSite("look-file", 12);
  const layout = generateLayout(site, { seed: "look-file", buildings: 12, hospital: true, name: "" });
  const base = { seed: "look-file", buildings: 12, hospital: true, season: "spring", time: "day", view: "mid", surround: "forest" };
  const real = parseSavedFile(JSON.parse(JSON.stringify(toSavedFile({ ...base, look: "real" }, layout))));
  assert.equal(real.options.look, "real");
  const old = parseSavedFile(JSON.parse(JSON.stringify(toSavedFile(base, layout))));
  assert.equal(old.options.look, undefined);
  assert.equal(parseSavedFile({ ...toSavedFile(base, layout), options: { ...base, look: "<script>" } }).options.look, undefined, "모르는 값은 버린다");
});
