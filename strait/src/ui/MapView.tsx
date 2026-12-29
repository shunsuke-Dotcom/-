import { REGIONS, REGION_BY_ID } from "../data/scenario";
import type { GameState } from "../engine/types";
import { fmt, LOOK, POSITION } from "./look";

const lines = REGIONS.flatMap((r) =>
  (["land", "sea"] as const).flatMap((kind) => r[kind].filter((n) => r.id < n).map((n) => ({ a: r.id, b: n, kind }))));

const LAND = "M0 0H360V252C344 246 338 232 316 230C290 230 262 226 256 202C250 176 238 150 212 138C184 126 160 132 142 146C132 158 134 190 112 204C90 216 52 214 34 202C20 192 12 178 0 176Z";
const ISLES = [
  "M160 292C158 268 184 252 214 254C244 254 268 270 264 294C262 318 238 334 208 332C182 332 162 316 160 292Z",
  "M24 300C20 276 44 260 72 262C100 262 122 278 120 300C118 324 94 336 70 334C46 334 28 322 24 300Z",
];
const ROSE = "M0 -20L4 -4L20 0L4 4L0 20L-4 4L-20 0L-4 -4Z";

export function MapView({ game, selected, onSelect }: { game: GameState; selected: string | null; onSelect: (id: string) => void }) {
  return (
    <svg className="map" viewBox="0 0 360 350" role="group" aria-label="海峡の地図">
      <defs>
        <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2c7480" /><stop offset="1" stopColor="#17505c" /></linearGradient>
        <linearGradient id="ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#d3c08a" /><stop offset="1" stopColor="#e9dcae" /></linearGradient>
        <pattern id="wave" width="44" height="22" patternUnits="userSpaceOnUse"><path d="M4 12q5 -5 10 0t10 0" fill="none" stroke="#fff" strokeOpacity=".13" /></pattern>
      </defs>
      <rect width="360" height="350" fill="url(#sea)" />
      <rect width="360" height="350" fill="url(#wave)" />
      <g stroke="#fff" strokeOpacity=".12" aria-hidden="true">
        {[0, 30, 60, 90, 120, 150].map((d) => <line key={d} x1="-400" x2="400" y1="0" y2="0" transform={`translate(146 232) rotate(${d})`} />)}
      </g>
      {[LAND, ...ISLES].map((d) => (
        <g key={d} strokeLinejoin="round">
          <path d={d} fill="none" stroke="#8fc4c0" strokeOpacity=".28" strokeWidth="18" />
          <path d={d} fill="none" stroke="#a9d6cf" strokeOpacity=".35" strokeWidth="8" />
          <path d={d} fill="url(#ground)" stroke="#5a4a24" strokeWidth="1.5" />
        </g>
      ))}
      <g fill="#b7a066" stroke="#7c6936" aria-hidden="true">
        {[[24, 44], [46, 34], [68, 46], [226, 30], [246, 22]].map(([x, y]) => <path key={x} d={`M${x - 15} ${y + 14}Q${x - 4} ${y - 14} ${x} ${y - 12}Q${x + 6} ${y - 10} ${x + 15} ${y + 14}Z`} />)}
      </g>
      <g stroke="#6e8a3c" strokeWidth="1.6" aria-hidden="true">
        {[[222, 104], [234, 110], [246, 104], [330, 128], [342, 122], [340, 34]].map(([x, y]) => <path key={`${x}${y}`} fill="none" d={`M${x} ${y}v-9M${x} ${y - 3}l-4 -5M${x} ${y - 3}l4 -5`} />)}
      </g>
      <g transform="translate(146 232)" aria-hidden="true"><circle r="13" fill="none" stroke="#f3e7bd" strokeOpacity=".6" /><path d={ROSE} fill="#f3e7bd" fillOpacity=".8" /></g>
      {lines.map(({ a, b, kind }) => (
        <line key={a + b} x1={POSITION[a].x} y1={POSITION[a].y} x2={POSITION[b].x} y2={POSITION[b].y}
          stroke={kind === "land" ? "#5a4a24" : "#fff6d8"} strokeWidth="2" strokeDasharray={kind === "land" ? undefined : "3 6"} strokeLinecap="round" />
      ))}
      {game.orders.map((o, i) => {
        const p = POSITION[o.from];
        const q = POSITION[o.to];
        const k = 1 - 27 / Math.hypot(q.x - p.x, q.y - p.y);
        const angle = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
        const [x, y] = [p.x + (q.x - p.x) * k, p.y + (q.y - p.y) * k];
        return <g key={i} aria-hidden="true"><line x1={p.x} y1={p.y} x2={x} y2={y} stroke="#d8391f" strokeWidth="5" /><path d="M7 0L-9 -9V9Z" fill="#d8391f" transform={`translate(${x} ${y}) rotate(${angle})`} /></g>;
      })}
      {REGIONS.map(({ id }) => {
        const r = game.regions[id];
        const look = LOOK[r.owner];
        const { x, y } = POSITION[id];
        const ships = REGION_BY_ID[id].sea.length > 0;
        const text = `兵${fmt(r.soldiers)}${ships ? `・船${r.ships}` : ""}`;
        const w = text.length * 8.6 + 10;
        return (
          <g key={id} className="node" role="button" tabIndex={0} transform={`translate(${x} ${y})`}
            aria-label={`${REGION_BY_ID[id].name}、${game.factions[r.owner].name}、兵${r.soldiers}${ships ? `、船${r.ships}` : ""}、城壁${r.wall}`}
            onClick={() => onSelect(id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(id); } }}>
            <rect x="-46" y="-42" width="92" height="82" fill="transparent" />
            <circle className="focus" r="25" fill="none" stroke={selected === id ? "#fff" : "transparent"} strokeWidth="3" />
            {Array.from({ length: r.wall }, (_, i) => <rect key={i} x={-r.wall * 5 + i * 10 + 1} y="-28" width="8" height="8" fill="#4b4231" stroke="#f3e7bd" />)}
            <circle r="20" fill={look.color} stroke="#2b2412" strokeWidth="2" />
            <text y="7" textAnchor="middle" fontSize="19" fontWeight="800" fill={look.ink} className="serif">{look.mark}</text>
            <text y="-32" textAnchor="middle" fontSize="13" fontWeight="800" className="serif label">{REGION_BY_ID[id].name}</text>
            <rect x={-w / 2} y="22" width={w} height="17" rx="3" fill="#1d2b2c" />
            <text y="35" textAnchor="middle" fontSize="12" fontWeight="700" fill="#fff">{text}</text>
          </g>
        );
      })}
    </svg>
  );
}
