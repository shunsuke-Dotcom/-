import { FIELDS, TIERS, MIN, MAX, esc, clamp, layoutLane, pct } from './model.js';
const $ = id => document.getElementById(id);
const ERA_H = 32, AXIS = ERA_H * 3 + 2, TOP = AXIS + 24, ROW = 32, HEAD = 26;

export function createTimeline({ eras, thisYear, onPick, onEra, onYear }) {
  const box = $('tl'), can = $('tlc');
  let px = 22, last, places = new Map();
  const x = y => (y - MIN) * px;
  const fit = () => box.clientWidth / (MAX - MIN + 1);
  const short = t => t.length > 14 ? t.slice(0, 13) + '…' : t;
  const width = t => [...t].reduce((w, c) => w + (c.charCodeAt(0) < 256 ? 8.4 : 14.2), 0);

  can.onclick = e => {
    const ev = e.target.closest('.ev'), er = e.target.closest('.era');
    if (ev) return onPick(ev.dataset.id);
    if (er) return onEra(er.dataset.id);
    onYear(clamp(Math.floor(MIN + (e.clientX - can.getBoundingClientRect().left) / px), MIN, MAX));
  };

  function setZoom(next, year) {
    // 画面中央（または指定の年）を保ったまま拡大する
    const mid = year ?? MIN + (box.scrollLeft + box.clientWidth / 2) / px;
    px = clamp(next, fit(), 64); draw(last); box.scrollLeft = x(mid) - box.clientWidth / 2;
  }
  const show = (year, force) => {
    const l = x(year + .5) - box.scrollLeft, w = box.clientWidth;
    if (force || l < 50 || l > w - 90) box.scrollTo({ left: x(year) - w * .35, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  };

  function draw(state) {
    if (!state || !box.clientWidth) return;
    last = state;
    px = Math.max(px, fit());
    const { events, links, selected, showLinks, tier, era } = state, W = x(MAX + 1), labels = px >= 9;
    const pieces = [], lanes = []; places = new Map();
    let y = TOP;
    for (const f of Object.keys(FIELDS)) {
      if (!state.fields.has(f)) continue;
      const items = events.filter(e => e.field === f);
      const w = e => Math.max((e.end - e.start + 1) * px, labels ? 36 + width(short(e.title)) + (e.type === 'forecast' ? 34 : 0) : 24);
      const laid = layoutLane(items, x, w, labels ? 6 : 2);
      const rows = Math.max(1, ...laid.map(i => i.row + 1)), h = HEAD + rows * ROW + 4;
      lanes.push(`<div class="lane ${f}" style="top:${y}px;height:${h}px;width:${W}px"><b><i class="f">${FIELDS[f].mark}</i>${FIELDS[f].name}</b></div>`);
      for (const { e, left, row } of laid) {
        const top = y + HEAD + row * ROW, fc = e.type === 'forecast';
        places.set(e.id, [left + 13, top + 15]);
        pieces.push(`<button class="ev ${f}${fc ? ' fc' : ''}${labels ? '' : ' dot'}${e.what ? ' what' : ''}${e.id === selected ? ' on' : ''}" data-id="${esc(e.id)}" title="${esc(e.title)}" aria-label="${fc ? '予想' : '事実'} ${e.start}年 ${esc(e.title)}" style="left:${left}px;top:${top}px;--w:${Math.max(24, (e.end - e.start + 1) * px)}px"><i class="f${fc ? ' fc' : ''}">${FIELDS[f].mark}</i>${labels ? esc(short(e.title)) + (fc ? `<small>${pct(e.p)}</small>` : '') : ''}</button>`);
      }
      y += h;
    }
    const step = [1, 2, 5, 10, 20, 50].find(s => s * px >= 46) || 50, ticks = [];
    for (let t = Math.ceil(MIN / step) * step; t <= MAX; t += step) ticks.push(`<span class="tick" style="left:${x(t)}px;top:${AXIS}px;height:${y - AXIS}px">${t}</span>`);
    const eraRows = Object.keys(TIERS).map((k, i) => eras.filter(e => e.tier === k).map(e =>
      `<button class="era" data-id="${e.id}" title="${esc(e.name)}" aria-pressed="${era?.id === e.id}" style="left:${x(e.start)}px;top:${i * ERA_H}px;width:${x(e.end) - x(e.start)}px"><span>${esc(e.name)}</span></button>`).join('')).join('');
    const shade = eras.filter(e => e.tier === tier).filter((_, i) => i % 2).map(e => `<div class="shade" style="left:${x(e.start)}px;top:${AXIS}px;width:${x(e.end) - x(e.start)}px;height:${y - AXIS}px"></div>`).join('');
    const lines = links.map(l => {
      const on = l.from === selected || l.to === selected, a = places.get(l.from), b = places.get(l.to);
      if (!a || !b || !(on || showLinks)) return '';
      const c = Math.max(24, Math.abs(b[0] - a[0]) * .4), bx = b[0] - 14;
      return `<path class="arc${on ? ' on' : ''}" d="M${a[0]} ${a[1]}C${a[0] + c} ${a[1]} ${bx - c} ${b[1]} ${bx - 6} ${b[1]}"/><path class="tip${on ? ' on' : ''}" d="M${bx} ${b[1]}l-9 -5v10z"/>`;
    }).join('');
    can.style.width = W + 'px'; can.style.height = y + 'px';
    can.innerHTML = eraRows + shade + `<div class="future" style="left:${x(thisYear + 1)}px;top:${AXIS}px;width:${W - x(thisYear + 1)}px;height:${y - AXIS}px"></div>`
      + ticks.join('') + lanes.join('') + `<svg id="tlinks" width="${W}" height="${y}" aria-hidden="true">${lines}</svg>` + pieces.join('') + `<div id="cursor"><b></b></div>`;
    mark(state.year);
  }
  function mark(year) {
    const c = $('cursor'); if (!c) return;
    c.style.cssText = `left:${x(year + .5) - 1}px;top:${AXIS}px;height:${can.clientHeight - AXIS}px`;
    c.firstChild.textContent = year; if (last) last.year = year;
  }
  let w0 = 0;
  new ResizeObserver(() => { if (box.clientWidth !== w0) { w0 = box.clientWidth; draw(last); } }).observe(box);
  return {
    draw, mark, show,
    zoomBy: k => setZoom(px * k), fitAll: () => setZoom(0),
    around: (year, span = 16) => setZoom(box.clientWidth / Math.min(span, 40), year),
    toEra(e) { px = clamp(box.clientWidth / (Math.min(e.end, MAX + 1) - e.start) * .96, fit(), 64); draw(last); box.scrollLeft = x(e.start) - 6; },
  };
}
