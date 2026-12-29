// 詳細、比較、一覧、追加フォームの表示。文字列はすべて esc() を通す。
import { FIELDS, CASES, esc, pct, span, safeUrl, compare, visibleEvents, links, MIN, MAX } from './model.js';
import { PLACES } from './geo.js';

const icon = e => `<i class="f${e.type === 'forecast' ? ' fc' : ''}" aria-hidden="true">${FIELDS[e.field].mark}</i>`;
export const item = e => `<li><button class="item ${e.field}" data-id="${esc(e.id)}">${icon(e)}<span>${esc(e.title)}<small>${span(e)}・${esc(e.region)}</small></span><em>${e.type === 'forecast' ? pct(e.p) : '事実'}</em></button></li>`;

export function detailHtml(e, events, state) {
  const f = e.type === 'forecast', by = new Map(events.map(x => [x.id, x])), ls = links(events);
  const from = ls.filter(l => l.to === e.id).map(l => by.get(l.from)), to = ls.filter(l => l.from === e.id).map(l => by.get(l.to));
  const rel = (t, a) => a.length ? `<div><h3>${t}</h3><ul class="mini">${a.map(item).join('')}</ul></div>` : '';
  const cases = f && e.prob && typeof e.prob === 'object' ? Object.entries(CASES).filter(([k]) => e.prob[k] != null) : [];
  const now = state.what ? '' : state.scenario;
  return `<button class="x" data-act="close" aria-label="閉じる">×</button>
<div class="meta ${e.field}"><span class="tag${f ? ' fc' : ''}">${f ? '予想' : '事実'}</span>${icon(e)}${FIELDS[e.field].name}${e.own ? '<span>自分で追加</span>' : e.what ? '<span>もしもの予想</span>' : ''}</div>
<h2>${esc(e.title)}</h2>
<div class="meta"><span>${span(e)}</span><span>${esc(e.region)}</span></div>
${f ? `<div class="big">${pct(e.p)}<small>${e.before != null ? `前提がなければ ${pct(e.before)}` : e.what ? '前提が起きた場合に実現する確率' : 'この期間に実現する確率'}</small></div>` : ''}
${cases.length > 1 ? `<div class="bars">${cases.map(([k, n]) => `<span class="${k === now ? 'on' : ''}">${n}</span><div><i style="width:${e.prob[k] * 100}%"></i></div><span>${pct(e.prob[k])}</span>`).join('')}</div>` : ''}
${e.desc ? `<p>${esc(e.desc)}</p>` : ''}
${e.trigger ? `<div><h3>きっかけ</h3><p>${esc(e.trigger)}</p></div>` : ''}
${e.reason ? `<div><h3>前提で確率が変わる理由</h3><p>${esc(e.reason)}</p></div>` : ''}
${e.basis ? `<div><h3>根拠</h3><p>${esc(e.basis)}</p></div>` : ''}
${(e.sources || []).some(s => safeUrl(s.url)) ? `<div><h3>${f ? '参考にした資料' : '出典'}</h3>${e.sources.filter(s => safeUrl(s.url)).map(s => `<p><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title || s.url)}</a></p>`).join('')}</div>` : f ? '<p class="meta">出典はありません。推論による予想です。</p>' : ''}
${rel('この出来事のきっかけ', from)}${rel('この出来事が影響を与える先', to)}
${e.own ? '<div class="acts"><button data-act="edit">編集</button><button data-act="delete">削除</button></div>' : ''}`;
}

export const scenarioName = (id, scenarios) => CASES[id] || scenarios.find(s => s.id === id)?.title || '';

export function compareHtml(data, a, b) {
  if (a === b) return '<p>違うシナリオを二つ選んでください。</p>';
  const c = compare(data, a, b), A = esc(scenarioName(a, data.scenarios)), B = esc(scenarioName(b, data.scenarios));
  const col = (t, l) => l.length ? `<div><h3>${t}だけにある予想</h3><ul class="mini">${l.map(item).join('')}</ul></div>` : '';
  return `${c.changed.length ? `<div><h3>確率が変わる予想</h3><p class="meta">白い丸が「${A}」、色の丸が「${B}」${c.same ? `。ほか${c.same}件は同じ確率` : ''}</p><ul class="rows">${c.changed.map(r => `<li class="row"><strong>${esc(r.e.title)}</strong><div class="dumb"><span>${pct(r.a)}</span><div><s style="left:${Math.min(r.a, r.b) * 100}%;width:${Math.abs(r.a - r.b) * 100}%"></s><u style="left:${r.a * 100}%"></u><u class="b" style="left:${r.b * 100}%"></u></div><span>${pct(r.b)}</span></div>${r.reason ? `<p>${esc(r.reason)}</p>` : ''}</li>`).join('')}</ul></div>` : '<p>両方にある予想の確率はすべて同じです。</p>'}
${c.onlyA.length || c.onlyB.length ? `<div class="two">${col(A, c.onlyA)}${col(B, c.onlyB)}</div>` : ''}`;
}

export function editorHtml(e, data) {
  const v = k => esc(e[k] ?? ''), opt = (o, s) => o.map(([k, n]) => `<option value="${esc(k)}"${k === s ? ' selected' : ''}>${esc(n)}</option>`).join('');
  const all = visibleEvents(data, { scenario: 'base' }).filter(x => x.id !== e.id).reverse().map(x => [x.id, `${x.start} ${x.title}`]);
  const er = k => `<span class="err" data-err="${k}"></span>`;
  return `<form id="evform" novalidate><h2>${e.id ? '編集する' : '自分の予想を追加'}</h2>
<fieldset><label><input type="radio" id="ev-forecast" name="type" value="forecast"${e.type !== 'fact' ? ' checked' : ''}>予想</label><label><input type="radio" id="ev-fact" name="type" value="fact"${e.type === 'fact' ? ' checked' : ''}>事実</label></fieldset>
<label>題名<input id="ev-title" name="title" maxlength="40" value="${v('title')}">${er('title')}</label>
<div class="g2"><label>分野<select id="ev-field" name="field">${opt(Object.entries(FIELDS).map(([k, f]) => [k, f.name]), e.field || 'econ')}</select></label>
<label data-for="forecast">シナリオ<select id="ev-scenario" name="scenario">${opt([['all', 'すべて'], ...Object.entries(CASES)], e.scenario || 'all')}</select></label></div>
<div class="g2"><label>開始年<input id="ev-start" name="start" type="number" inputmode="numeric" min="${MIN}" max="${MAX}" value="${v('start')}">${er('start')}</label><label>終了年<input id="ev-end" name="end" type="number" inputmode="numeric" min="${MIN}" max="${MAX}" value="${v('end')}">${er('end')}</label></div>
<label data-for="forecast">確率（%）<input id="ev-prob" name="prob" type="number" inputmode="numeric" min="1" max="99" value="${e.prob ? Math.round(e.prob * 100) : ''}">${er('prob')}</label>
<label data-for="forecast">根拠<textarea id="ev-basis" name="basis" maxlength="600">${v('basis')}</textarea>${er('basis')}</label>
<label>説明<textarea id="ev-desc" name="desc" maxlength="600">${v('desc')}</textarea></label>
<label>場所を選ぶ<select id="ev-place" name="place"><option value="">一覧から選ぶ</option>${PLACES.map((p, i) => `<option value="${i}"${p[0] === e.region ? ' selected' : ''}>${esc(p[0])}</option>`).join('')}</select></label>
<label>場所の名前<input id="ev-region" name="region" maxlength="40" value="${v('region')}">${er('region')}</label>
<div class="g2"><label>緯度<input id="ev-lat" name="lat" inputmode="text" value="${v('lat')}">${er('lat')}</label><label>経度<input id="ev-lng" name="lng" inputmode="text" value="${v('lng')}">${er('lng')}</label></div>
<label>出典のURL<input id="ev-url" name="url" type="url" value="${esc(e.sources?.[0]?.url || '')}">${er('url')}</label>
<label>きっかけになる出来事<select id="ev-cause" name="cause">${opt([['', 'なし'], ...all], e.causes?.[0] || '')}</select>${er('cause')}</label>
<label>影響を与える出来事<select id="ev-affect" name="affect">${opt([['', 'なし'], ...all], e.affects?.[0] || '')}</select>${er('affect')}</label>
<span class="err" data-err="save"></span>
<div class="acts"><button class="main">保存する</button><button type="button" data-act="cancel">やめる</button></div></form>`;
}
export function readEditor(form, old) {
  const d = Object.fromEntries(new FormData(form)), num = s => s === '' || s == null ? NaN : +s, fact = d.type === 'fact';
  const start = num(d.start), url = d.url.trim();
  return {
    id: old.id || 'own-' + Date.now().toString(36), kind: 'event', own: true, type: d.type, field: d.field, title: d.title.trim(), desc: d.desc.trim(),
    start, end: d.end === '' ? start : num(d.end), region: d.region.trim(), lat: num(d.lat), lng: num(d.lng),
    sources: url ? [{ title: '', url }] : [], causes: d.cause ? [d.cause] : [], affects: d.affect ? [d.affect] : [],
    ...(fact ? {} : { prob: num(d.prob) / 100, scenario: d.scenario, basis: d.basis.trim() }),
  };
}
