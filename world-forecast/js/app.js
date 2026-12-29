import { FIELDS, CASES, esc, clamp, eraAt, visibleEvents, links, buildPrompt, parseAnswer, cleanAnswer, checkEvent, safeUrl, MIN, MAX } from './model.js';
import { PLACES } from './geo.js';
import { createMap } from './map.js';
import { createTimeline } from './timeline.js';
import { createStore } from './store.js';
import { getAI, askAI, errorText } from './ai.js';
import { detailHtml, compareHtml, editorHtml, readEditor, item, scenarioName } from './panels.js';

const $ = id => document.getElementById(id), thisYear = new Date().getFullYear();
const load = f => fetch(new URL('../data/' + f, import.meta.url)).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
const hot = self.claude?.hot;

async function main(restored = {}) {
  const [core, eras, land, example] = await Promise.all(['events.json', 'eras.json', 'land.json', 'example-scenario.json'].map(load));
  const data = { core, own: [], scenarios: [example] };
  const S = {
    year: clamp(thisYear, MIN, MAX), era: null, tier: 'mid', scenario: 'base', overlay: true, fields: new Set(Object.keys(FIELDS)),
    showLinks: false, selected: null, q: '', cmpA: 'base', cmpB: example.id, editing: null,
  };
  let events = [], where = 'local', job = null;
  const what = () => data.scenarios.find(s => s.id === S.scenario);
  const find = id => events.find(e => e.id === id);

  const map = createMap({ onPick: pick });
  const tl = createTimeline({ eras, thisYear, onPick: pick, onEra: pickEra, onYear: y => setYear(y) });
  map.land(land);

  // ---- 表示の更新 ----
  const picture = () => ({ ...S, events, links: links(events), eraName: eraAt(eras, S.year, S.tier)?.name || '' });
  function refresh() {
    if (S.scenario !== 'opt' && S.scenario !== 'pes' && !what()) S.scenario = 'base';
    events = visibleEvents(data, S).filter(e => S.fields.has(e.field));
    if (S.selected && !find(S.selected)) S.selected = null;
    chips(); info(); list(); comparison(); detail(); tl.draw(picture()); time();
  }
  function time() {
    const y = $('year'); y.value = S.year; y.setAttribute('aria-valuetext', S.year + '年');
    y.style.setProperty('--now', (thisYear - MIN) / (MAX - MIN) * 100 + '%');
    const e = S.era || eraAt(eras, S.year, S.tier);
    $('era-note').innerHTML = e ? `<strong>${esc(e.name)}</strong>（${e.start}〜${Math.min(e.end, MAX)}年）${esc(e.desc)}` : '';
    map.draw(picture()); tl.mark(S.year);
  }
  function chips() {
    $('scenarios').innerHTML = Object.entries(CASES).map(([k, n]) => `<button data-s="${k}" aria-pressed="${S.scenario === k}">${n}</button>`).join('')
      + data.scenarios.map(s => `<button class="what" data-s="${esc(s.id)}" aria-pressed="${S.scenario === s.id}">${esc(s.title)}</button>`).join('');
    $('filters').innerHTML = Object.entries(FIELDS).map(([k, f]) => `<button class="${k}" data-f="${k}" aria-pressed="${S.fields.has(k)}"><i class="f">${f.mark}</i>${f.name}</button>`).join('')
      + `<button class="plain" data-t="showLinks" aria-pressed="${S.showLinks}">因果の線をすべて表示</button>`
      + (what() ? `<button class="plain" data-t="overlay" aria-pressed="${S.overlay}">基本の予想も重ねる</button>` : '');
  }
  function info() {
    const s = what(), box = $('scenario-info'); box.hidden = !s; if (!s) return;
    box.innerHTML = `<strong>${esc(s.premise)}</strong><p>${esc(s.summary)}</p>${s.example ? '<p class="meta">使い方を見せるために用意した例です。</p>' : ''}
<div class="acts"><button data-act="rewrite">前提を書き換える</button><button data-act="compare">基本と比べる</button>${s.example ? '' : '<button data-act="drop">削除</button>'}</div>`;
  }
  function list() {
    const q = S.q.trim().toLowerCase(), hit = events.filter(e => !q || [e.title, e.region, e.desc, e.basis].join(' ').toLowerCase().includes(q));
    const next = hit.filter(e => e.type === 'forecast'), past = hit.filter(e => e.type === 'fact').reverse();
    $('list').innerHTML = [...next, ...past].map(item).join('') || '<li>当てはまる出来事はありません。</li>';
  }
  function comparison() {
    const all = [...Object.entries(CASES), ...data.scenarios.map(s => [s.id, s.title])];
    for (const k of ['cmpA', 'cmpB']) {
      if (!scenarioName(S[k], data.scenarios)) S[k] = k === 'cmpA' ? 'base' : 'pes';
      $(k).innerHTML = all.map(([id, n]) => `<option value="${esc(id)}"${id === S[k] ? ' selected' : ''}>${esc(n)}</option>`).join('');
    }
    $('cmp').innerHTML = compareHtml(data, S.cmpA, S.cmpB);
  }
  function detail() {
    const e = find(S.selected), box = $('detail'); box.hidden = !e;
    if (e) { box.innerHTML = detailHtml(e, events, { scenario: S.scenario, what: !!what() }); box.scrollTop = 0; }
  }

  // ---- 地図、年表、時代の連動 ----
  function setYear(y, scroll = true) { const had = S.era; S.year = clamp(y, MIN, MAX); S.era = null; if (had) tl.draw(picture()); time(); if (scroll) tl.show(S.year); }
  function pick(id) {
    const e = find(id); if (!e) return;
    S.selected = id; S.era = null;
    if (S.year < e.start || S.year > e.end) S.year = e.start;
    detail(); tl.draw(picture()); time(); tl.show(S.year);
  }
  function pickEra(id) {
    const e = eras.find(x => x.id === id);
    S.era = e; S.tier = e.tier; S.selected = null;
    if (S.year < e.start || S.year >= e.end) S.year = e.start;
    detail(); tl.draw(picture()); tl.toEra(e); time();
  }
  /** 比較や一覧から選んだとき。今のシナリオにない予想なら、ある側へ切り替える。 */
  function open(id) {
    if (!find(id)) {
      S.fields = new Set(Object.keys(FIELDS));
      const has = s => visibleEvents(data, { scenario: s, overlay: true }).some(e => e.id === id);
      const s = [S.scenario, S.cmpB, S.cmpA].find(has); if (!s) return;
      S.scenario = s; S.overlay = true; refresh();
    }
    pick(id); $('mapbox').scrollIntoView({ block: 'start' });
  }

  // ---- 操作 ----
  let timer;
  const stop = () => { clearInterval(timer); timer = 0; $('play').textContent = '再生'; };
  $('year').oninput = e => { stop(); setYear(+e.target.value); };
  $('prev').onclick = () => { stop(); setYear(S.year - 1); };
  $('next').onclick = () => { stop(); setYear(S.year + 1); };
  $('play').onclick = () => {
    if (timer) return stop();
    if (S.year >= MAX) setYear(MIN);
    $('play').textContent = '停止';
    timer = setInterval(() => S.year >= MAX ? stop() : setYear(S.year + 1), 450);
  };
  $('zoom').onclick = e => ({ fit: tl.fitAll, now: () => { setYear(thisYear, false); tl.around(thisYear + 3); }, in: () => tl.zoomBy(1.6), out: () => tl.zoomBy(1 / 1.6) })[e.target.dataset.z]?.();
  $('scenarios').onclick = e => {
    const s = e.target.closest('button')?.dataset.s; if (!s) return;
    S.scenario = s; if (what()) S.cmpB = s; refresh();
    if (what() && what().events[0]) { S.selected = null; detail(); setYear(what().events[0].start); }
  };
  $('filters').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.t) S[b.dataset.t] = !S[b.dataset.t];
    else if (b.dataset.f) { S.fields.has(b.dataset.f) ? S.fields.delete(b.dataset.f) : S.fields.add(b.dataset.f); }
    const at = $('filters').scrollLeft; refresh(); $('filters').scrollLeft = at;
  };
  $('q').oninput = e => { S.q = e.target.value; list(); };
  $('cmpA').onchange = $('cmpB').onchange = e => { S[e.target.id] = e.target.value; comparison(); };
  for (const id of ['list', 'cmp', 'detail']) $(id).addEventListener('click', e => { const b = e.target.closest('.item'); if (b) id === 'detail' ? pick(b.dataset.id) : open(b.dataset.id); });
  $('detail').addEventListener('click', e => {
    const act = e.target.dataset.act, ev = find(S.selected);
    if (act === 'close') { S.selected = null; detail(); tl.draw(picture()); time(); }
    if (act === 'edit') edit(data.own.find(x => x.id === ev.id));
    if (act === 'delete') drop(data.own.find(x => x.id === ev.id));
  });
  addEventListener('keydown', e => { if (e.key === 'Escape' && S.selected && !$('editor').open) $('detail').querySelector('.x')?.click(); });
  $('scenario-info').onclick = e => {
    const act = e.target.dataset.act, s = what();
    if (act === 'rewrite') { $('premise').value = s.premise; $('premise').focus(); mode(s.example ? null : s.id); }
    if (act === 'compare') { S.cmpA = 'base'; S.cmpB = s.id; comparison(); $('compare').scrollIntoView(); }
    if (act === 'drop') drop(s);
  };

  // ---- 保存と取り消し ----
  const store = createStore((items, place) => {
    where = place;
    const good = items.filter(x => x && typeof x === 'object');
    data.own = good.filter(x => x.kind === 'event' && FIELDS[x.field]);
    data.scenarios = [...good.filter(x => x.kind === 'scenario' && Array.isArray(x.events)).sort((a, b) => b.createdAt - a.createdAt), example];
    $('saved-where').textContent = where === 'account' ? '作ったシナリオと予想は、あなたのアカウントに保存され、ほかの人には見えません。' : '作ったシナリオと予想は、このブラウザに保存されます。別の端末では見られません。';
    refresh();
  });
  let bye;
  function toast(text, undo) {
    clearTimeout(bye); const t = $('toast'); t.hidden = false; t.textContent = text;
    if (undo) { const b = document.createElement('button'); b.textContent = '元に戻す'; b.onclick = () => { t.hidden = true; undo(); }; t.append(b); }
    bye = setTimeout(() => t.hidden = true, 8000);
  }
  const save = async x => { try { await store.put(x); return true; } catch (e) { console.warn(e); toast(e.message?.startsWith('この') ? e.message : '保存できませんでした。もう一度試してください。'); return false; } };
  async function drop(x) {
    try { await store.remove(x.id); } catch (e) { console.warn(e); return toast('削除できませんでした。'); }
    toast(`「${x.title}」を削除しました。`, () => save(x));
  }

  // ---- もしもの予想 ----
  let target = null; // 書き換え中のシナリオid
  function mode(id) {
    target = data.scenarios.some(s => s.id === id && !s.example) ? id : null;
    $('go').textContent = target ? '予想をやり直す' : '予想する';
    more();
  }
  const prompt = () => buildPrompt($('premise').value.trim(), visibleEvents(data, { scenario: 'base' }), thisYear);
  function more() {
    const s = data.scenarios.find(x => x.id === target);
    $('askmore').innerHTML = (s ? `<p>「${esc(s.title)}」を書き換えています。<button type="button" class="link" data-act="new">別のシナリオとして予想する</button></p>` : '')
      + `<details><summary>ほかのAIで予想する</summary><div><p>依頼文をコピーしてお使いのAIに渡し、返ってきた答えを下に貼り付けてください。</p><button type="button" data-act="copy">依頼文をコピー</button><textarea id="answer" rows="3" aria-label="AIの答え" placeholder="AIの答えを貼り付け"></textarea><button type="button" data-act="paste">答えを地図に加える</button></div></details>`;
    getAI().then(ai => { if (!ai) $('askmore').querySelector('details').open = !self.claude?.use; });
  }
  const status = (html, busy) => { $('status').hidden = !html; $('status').innerHTML = html || ''; $('status').setAttribute('aria-busy', !!busy); };
  async function accept(text, premise, into) {
    const id = into || 'sc-' + Date.now().toString(36);
    const r = cleanAnswer(parseAnswer(text), id, visibleEvents(data, { scenario: 'base' }), thisYear);
    if (!r.events.length) { status('予想として使える答えがありませんでした。もう一度試すか、前提をもう少し具体的に書いてください。'); return false; }
    const { dropped, cut, ...body } = r;
    const s = { ...body, id, kind: 'scenario', premise, title: r.title || premise.slice(0, 15), createdAt: data.scenarios.find(x => x.id === id)?.createdAt || Date.now() };
    if (!await save(s) && !data.scenarios.some(x => x.id === id)) data.scenarios.unshift(s);
    S.scenario = S.cmpB = id; S.cmpA = 'base'; S.selected = null; S.overlay = true; S.fields = new Set(Object.keys(FIELDS));
    mode(null); $('premise').value = ''; refresh(); setYear(Math.min(...s.events.map(e => e.start)));
    status(`${s.events.length}件の予想を地図と年表に加えました。${dropped ? `確率や根拠などが欠けた${dropped}件は除きました。` : ''}${cut ? '答えが途中で切れたため、届いた分だけを使っています。' : ''}`);
    return true;
  }
  $('ask').onsubmit = async e => {
    e.preventDefault();
    if (job) { job.abort(); return; }
    const premise = $('premise').value.trim();
    if (!premise) { status('前提を書いてください。例: もし2030年に核融合発電が実用化したら'); $('premise').focus(); return; }
    const into = target, label = $('go').textContent, mine = job = new AbortController();
    $('go').textContent = '中止'; $('premise').readOnly = true; status('前提から何が起きるかを考えています…', true);
    try {
      const text = await askAI(prompt(), mine.signal, d => { if (d.length) status(`${d.length}件の予想ができました…<ul>${d.map(x => `<li>${esc(x?.start)}年 ${esc(x?.title)}</li>`).join('')}</ul>`, true); });
      $('go').textContent = label;
      if (!mine.signal.aborted) await accept(text, premise, into);
    } catch (err) {
      $('go').textContent = label;
      if (mine.signal.aborted) status('予想を中止しました。');
      else if (err.message === 'unavailable') { status('このページではAIに直接頼めません。下の「ほかのAIで予想する」を使ってください。'); $('askmore').querySelector('details').open = true; }
      else { console.warn(err); status(esc(errorText(err))); }
    } finally { job = null; $('premise').readOnly = false; }
  };
  $('premise').onkeydown = e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) $('ask').requestSubmit(); };
  $('askmore').onclick = async e => {
    const act = e.target.dataset.act, premise = $('premise').value.trim();
    if (act === 'new') return mode(null);
    if (act !== 'copy' && act !== 'paste') return;
    if (!premise) { status('先に前提を書いてください。'); $('premise').focus(); return; }
    if (act === 'copy') {
      try { await navigator.clipboard.writeText(prompt()); status('依頼文をコピーしました。'); }
      catch { $('answer').value = prompt(); $('answer').select(); status('自動でコピーできませんでした。下の欄に出した依頼文を選んでコピーしてください。'); }
    } else await accept($('answer').value, premise, target);
  };

  // ---- 自分の予想 ----
  function edit(e, draft) {
    S.editing = e || {}; const d = $('editor');
    d.innerHTML = editorHtml(e || { type: 'forecast', start: Math.max(S.year, thisYear + 1), end: Math.max(S.year, thisYear + 1) }, data);
    const f = $('evform');
    if (draft) for (const [k, v] of Object.entries(draft)) { const el = f.elements[k]; if (el) el.value = v; }
    const kind = () => { for (const l of f.querySelectorAll('[data-for]')) l.hidden = f.elements.type.value !== l.dataset.for; };
    kind(); f.onchange = ev => {
      if (ev.target.name === 'type') kind();
      if (ev.target.name === 'place' && ev.target.value) { const [n, la, ln] = PLACES[ev.target.value]; f.elements.region.value = n; f.elements.lat.value = la; f.elements.lng.value = ln; }
    };
    f.oninput = ev => { const m = ev.target.closest('label')?.querySelector('.err'); if (m) m.textContent = ''; };
    f.onclick = ev => { if (ev.target.dataset.act === 'cancel') d.close(); };
    f.onsubmit = async ev => {
      ev.preventDefault();
      const x = readEditor(f, S.editing), bad = checkEvent(x, thisYear, [...core, ...data.own]);
      if (x.sources[0] && !safeUrl(x.sources[0].url)) bad.url ??= 'https:// で始まるURLを入れてください。';
      for (const s of f.querySelectorAll('[data-err]')) s.textContent = bad[s.dataset.err] || '';
      const first = Object.keys(bad)[0]; if (first) { f.elements[first]?.focus(); return; }
      x.eraId = eraAt(eras, x.start, 'mid').id;
      if (!await save(x) && !data.own.some(o => o.id === x.id)) { f.querySelector('[data-err=save]').textContent = '保存できませんでした。もう一度試してください。'; return; }
      d.close();
      if (x.scenario && x.scenario !== 'all') S.scenario = x.scenario;
      S.fields.add(x.field); S.overlay = true; refresh(); open(x.id);
    };
    if (!d.open) d.showModal();
  }
  $('editor').onclose = () => { S.editing = null; };
  $('add').onclick = () => edit();

  // ---- 開始。ページが更新されたときは、書きかけの内容を戻す ----
  if (restored.year) Object.assign(S, { year: restored.year, scenario: restored.scenario });
  refresh(); store.start(); mode(null);
  $('premise').value = restored.premise || '';
  tl.around(S.year + 3); tl.draw(picture());
  if (restored.form) edit(restored.editing?.id ? restored.editing : null, restored.form);
  hot?.snapshot?.(() => ({ year: S.year, scenario: S.scenario, premise: $('premise').value, editing: S.editing, form: S.editing && $('evform') ? Object.fromEntries(new FormData($('evform'))) : null }));
}
const start = d => main(d || {}).catch(e => { console.error(e); $('status').hidden = false; $('status').textContent = 'データを読み込めませんでした。ページを開き直してください。'; });
hot?.ready ? hot.ready(start) : start(hot?.data);
