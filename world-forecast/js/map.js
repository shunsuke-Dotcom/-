import { FIELDS, esc, onMap, clamp, pct } from './model.js';
import { project, spread, REGIONS } from './geo.js';
const $ = id => document.getElementById(id);

export function createMap({ onPick }) {
  const box = $('mapbox'), view = { ...pos('world'), region: 'world' };
  let last;
  function pos(k) { const [, x, y, w] = REGIONS[k]; return { x, y, w }; }
  // 地図全体が入るように、幅と高さの小さいほうに合わせる
  const room = () => box.clientHeight - (box.clientWidth < 700 ? 118 : 0); // 狭い画面では下に年の表示を置く
  const scale = () => Math.min(box.clientWidth / view.w, room() / (view.w * .44));
  $('regions').innerHTML = Object.entries(REGIONS).map(([k, r]) => `<button data-r="${k}">${r[0]}</button>`).join('');
  $('regions').onclick = e => { const k = e.target.dataset.r; if (k) { Object.assign(view, pos(k), { region: k }); draw(); } };
  $('marks').onclick = e => { const b = e.target.closest('.mk'); if (b) onPick(b.dataset.id); };

  let drag = null;
  box.addEventListener('pointerdown', e => { if (!e.target.closest('button')) drag = { px: e.clientX, py: e.clientY, x: view.x, y: view.y }; });
  addEventListener('pointermove', e => {
    if (!drag) return;
    const s = scale(), dx = e.clientX - drag.px, dy = e.clientY - drag.py;
    if (Math.hypot(dx, dy) < 4) return;
    box.classList.add('dragging');
    view.x = clamp(drag.x - dx / s, 20, 980); view.y = clamp(drag.y - dy / s, 20, 430); view.region = ''; draw();
  });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { drag = null; box.classList.remove('dragging'); });

  function draw(state = last) {
    if (!state) return;
    last = state;
    const { events, links, year, era, selected, showLinks } = state;
    const W = box.clientWidth, H = box.clientHeight, s = scale();
    const tx = W / 2 - view.x * s, ty = room() / 2 - view.y * s;
    $('mapg').style.transform = `translate(${tx}px,${ty}px) scale(${s})`;
    for (const b of $('regions').children) b.setAttribute('aria-pressed', b.dataset.r === view.region);

    const near = selected && links.filter(l => l.from === selected || l.to === selected);
    const shown = onMap(events, { year, era });
    const have = new Set(shown.map(o => o.e.id));
    // 選んだ出来事と、線でつながる出来事は、年の範囲外でも表示する
    if (selected) for (const id of [selected, ...near.flatMap(l => [l.from, l.to])]) {
      const e = !have.has(id) && events.find(x => x.id === id);
      if (e) { have.add(id); shown.push({ e, now: id === selected }); }
    }
    const pts = shown.map(o => { const [x, y] = project(o.e.lng, o.e.lat); return { ...o, x: x * s + tx, y: y * s + ty }; })
      .filter(p => p.x > -10 && p.x < W + 10 && p.y > -10 && p.y < room() + 10);
    const placed = spread(pts, 31, W, Math.min(H - 44, room()), 16), at = new Map(placed.map(p => [p.e.id, p]));

    const old = new Map([...$('marks').children].map(b => [b.dataset.id, b]));
    for (const p of placed) {
      const { e, now } = p, f = e.type === 'forecast';
      let b = old.get(e.id);
      if (!b) { b = document.createElement('button'); b.dataset.id = e.id; $('marks').append(b); }
      old.delete(e.id);
      b.className = `mk ${e.field}${f ? ' fc' : ''}${now ? '' : ' dim'}${e.what ? ' what' : ''}${e.id === selected ? ' on' : ''}${p.x < 110 ? ' l' : p.x > W - 110 ? ' r' : ''}`;
      b.style.left = p.x + 'px'; b.style.top = p.y + 'px'; b.style.setProperty('--p', f ? e.p * 100 : 0);
      b.setAttribute('aria-label', `${f ? '予想' : '事実'} ${e.start}年 ${e.title}${f ? ' ' + pct(e.p) : ''}`);
      b.innerHTML = `${FIELDS[e.field].mark}<span>${esc(e.title)}${f ? ' ' + pct(e.p) : ''}</span>`;
    }
    old.forEach(b => b.remove());

    const lead = placed.filter(p => Math.hypot(p.x - p.ox, p.y - p.oy) > 10).map(p => `<line class="lead" x1="${p.ox}" y1="${p.oy}" x2="${p.x}" y2="${p.y}"/>`);
    const arcs = (showLinks ? links : near || []).map(l => {
      const a = at.get(l.from), b = at.get(l.to);
      if (!a || !b) return '';
      const on = l.from === selected || l.to === selected ? ' on' : '';
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, k = Math.min(60, d * .22);
      const mx = (a.x + b.x) / 2, my = Math.max(4, (a.y + b.y) / 2 - k), an = Math.atan2(b.y - my, b.x - mx);
      const ex = b.x - Math.cos(an) * 17, ey = b.y - Math.sin(an) * 17, q = t => `${ex - Math.cos(an + t) * 9} ${ey - Math.sin(an + t) * 9}`;
      return `<path class="arc${on}" d="M${a.x} ${a.y}Q${mx} ${my} ${ex} ${ey}"/><path class="tip${on}" d="M${ex} ${ey}L${q(.45)}L${q(-.45)}Z"/>`;
    });
    $('arcs').innerHTML = lead.join('') + arcs.join('');
    const nF = shown.filter(o => o.e.type === 'fact').length;
    $('when').innerHTML = `<b>${era ? `${era.start}–${Math.min(era.end, 2100)}` : year}</b>${esc(era ? era.name : state.eraName)}<br>事実${nF}件・予想${shown.length - nF}件${era ? '' : '（前後2年を含む）'}`;
  }
  new ResizeObserver(() => draw()).observe(box);
  return { draw, land(d) { $('land').setAttribute('d', d.land); $('borders').setAttribute('d', d.borders); } };
}
