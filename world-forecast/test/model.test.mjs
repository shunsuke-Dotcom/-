// 実行: node --test world-forecast/test/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as m from '../js/model.js';
import { project, spread } from '../js/geo.js';
const load = f => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url)));
const core = load('events.json'), eras = load('eras.json'), example = load('example-scenario.json');
const data = { core, own: [], scenarios: [example] };

test('データ: 事実には出典、予想には確率と根拠がある', () => {
  const ids = new Set(core.map(e => e.id));
  assert.equal(ids.size, core.length);
  for (const e of core) {
    assert.ok(m.safeUrl(e.sources?.[0]?.url), e.id + ' 出典');
    assert.ok(m.FIELDS[e.field] && e.start <= e.end && e.start >= m.MIN && e.end <= m.MAX, e.id);
    for (const t of e.affects) { assert.ok(ids.has(t), `${e.id} → ${t}`); assert.ok(core.find(x => x.id === t).end >= e.start, `${e.id} → ${t} の順番`); }
    assert.equal(e.eraId, m.eraAt(eras, e.start, 'mid').id, e.id);
    if (e.type === 'fact') assert.ok(!e.prob, e.id);
    else { assert.ok(e.basis, e.id); for (const p of Object.values(e.prob)) assert.ok(p > 0 && p < 1, e.id); }
  }
});
test('データ: どの年もすべての階層で1つの時代に入る', () => {
  for (const tier of Object.keys(m.TIERS)) for (let y = m.MIN; y <= m.MAX; y++)
    assert.equal(eras.filter(e => e.tier === tier && y >= e.start && y < e.end).length, 1, tier + y);
});
test('地図の投影が d3-geo の値と一致する', () => {
  for (const [ll, xy] of [[[139.7, 35.7], [476.067, 131.334]], [[-77, 38.9], [803.378, 121.604]], [[0, 51], [186.302, 87.272]]])
    project(...ll).forEach((v, i) => assert.ok(Math.abs(v - xy[i]) < .01));
});
test('シナリオで確率が変わる', () => {
  const p = (s, id) => m.visibleEvents(data, { scenario: s }).find(e => e.id === id)?.p;
  assert.equal(p('opt', 'f-sparc'), .7); assert.equal(p('base', 'f-sparc'), .5); assert.equal(p('example-fusion', 'f-sparc'), .97);
  assert.equal(p('base', 'f-recession'), undefined); assert.equal(p('pes', 'f-recession'), .3);
  assert.equal(m.visibleEvents(data, { scenario: 'example-fusion', overlay: false }).filter(e => e.type === 'forecast' && !e.what).length, 0);
});
test('比較は差のある予想と片方だけの予想を分ける', () => {
  const c = m.compare(data, 'base', 'example-fusion');
  assert.equal(c.changed.length, example.adjust.length); assert.equal(c.onlyB.length, example.events.length); assert.equal(c.onlyA.length, 0);
});
test('AIの答え: 欠けた予想を捨て、確率を1〜99%に収め、因果を結び直す', () => {
  const ok = { title: 'A', basis: 'b', region: 'r', field: 'econ', start: 2034, end: 2036, lat: 1, lng: 2, prob: 100 };
  const base = m.visibleEvents(data, { scenario: 'base' });
  const r = m.cleanAnswer({ events: [{ ...ok, key: 'a1' }, { ...ok, key: 'a2', causes: ['a1', 'f-iter', 'x'] }, { ...ok, basis: '' }, { ...ok, prob: null }, { ...ok, start: 1999 }, { ...ok, lat: null }],
    adjust: [{ id: 'f-iter', prob: 0 }, { id: 'un-1945', prob: 5 }, { id: 'zzz', prob: 5 }] }, 's1', base, 2026);
  assert.equal(r.events.length, 2); assert.equal(r.dropped, 4);
  assert.equal(r.events[0].prob, .99); assert.deepEqual(r.events[1].causes, ['s1-0', 'f-iter']);
  assert.deepEqual(r.adjust.map(a => [a.id, a.prob]), [['f-iter', .01]]);
});
test('途中で切れた答えからも完成した予想を拾う', () => {
  const t = '```json\n{"title":"x","events":[{"title":"a}\\"","n":{"k":1}},{"title":"b"},{"tit';
  assert.equal(m.partialEvents(t).length, 2); assert.equal(m.parseAnswer(t).cut, true);
});
test('自分の出来事: 事実は出典、予想は確率と根拠が必須', () => {
  const e = { title: 't', start: 2020, end: 2020, region: 'r', lat: 0, lng: 0 };
  assert.ok(m.checkEvent({ ...e, type: 'fact' }, 2026).url);
  const f = m.checkEvent({ ...e, type: 'forecast', prob: NaN, basis: '' }, 2026); assert.ok(f.prob && f.basis);
  assert.deepEqual(m.checkEvent({ ...e, type: 'forecast', prob: .4, basis: 'x' }, 2026), {});
});
test('因果の順番が逆なら受け付けない', () => {
  const e = { type: 'forecast', title: 't', start: 2028, end: 2028, region: 'r', lat: 0, lng: 0, prob: .4, basis: 'x' };
  assert.ok(m.checkEvent({ ...e, causes: ['f-iter'] }, 2026, core).cause);
  assert.deepEqual(m.checkEvent({ ...e, causes: ['hormuz-2026'], affects: ['f-iter'] }, 2026, core), {});
});
test('重なった印は離れる', () => {
  const p = spread([{ x: 50, y: 50 }, { x: 50, y: 50 }, { x: 51, y: 50 }], 20, 200, 200, 10);
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) assert.ok(Math.hypot(p[i].x - p[j].x, p[i].y - p[j].y) > 18);
});
