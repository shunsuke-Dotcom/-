import { BALANCE as B } from "../data/balance";
import { FACTION_BY_ID, REGION_BY_ID, TOLL_REGION } from "../data/scenario";
import { roll } from "./rng";
import type { AttackOrder, BattleReport, FactionId, GameState, LogEntry, Region, Tactic } from "./types";

interface Side {
  power: number;
  parts: Record<string, number>; // 要因の名前 → 倍率（人数だけは実数）
}

const moraleFactor = (m: number) => 0.5 + m / 100;

function side(count: number, parts: Record<string, number>): Side {
  return { power: Object.values(parts).reduce((a, b) => a * b, count), parts: { 数: count, ...parts } };
}

export function landSides(s: GameState, by: FactionId, soldiers: number, target: Region) {
  const d = target.owner;
  return {
    attack: side(soldiers, { 練度: B.landSkill[by], 士気: moraleFactor(s.factions[by].morale) }),
    defense: side(target.soldiers, {
      練度: B.landSkill[d],
      士気: moraleFactor(s.factions[d].morale),
      城壁: 1 + target.wall * B.wallBonus,
    }),
  };
}

export function seaSides(s: GameState, by: FactionId, ships: number, target: Region, tactic: Tactic) {
  const d = target.owner;
  const place = tactic === "lure" ? TOLL_REGION : target.id;
  const home = (id: FactionId) => (place === TOLL_REGION && id === "player" ? B.straitSeaBonus : 1);
  return {
    attack: side(ships, {
      練度: B.seaSkill[by],
      士気: moraleFactor(s.factions[by].morale),
      海峡の地の利: home(by),
      作戦: tactic === "lure" ? B.lureBonus : 1,
    }),
    defense: side(target.ships, {
      練度: B.seaSkill[d],
      士気: moraleFactor(s.factions[d].morale),
      海峡の地の利: home(d),
    }),
  };
}

export const winnerLossRate = (winner: number, loser: number): number =>
  winner <= 0 ? 0 : B.winnerLoss * Math.pow(Math.min(1, loser / winner), B.lossExponent);

export const isSeaRoute = (from: string, to: string): boolean =>
  !REGION_BY_ID[from].land.includes(to) && REGION_BY_ID[from].sea.includes(to);

/** 誘い込みは、海峡に隣接する敵の船を海峡から誘うときだけ使える */
export const canLure = (from: string, to: Region): boolean =>
  from === TOLL_REGION && to.ships > 0 && REGION_BY_ID[TOLL_REGION].sea.includes(to.id);

export interface Preview {
  sea: { attack: number; defense: number; expectedLoss: number } | null;
  land: { attack: number; defense: number; expectedLoss: number };
  outlook: "優勢" | "互角" | "劣勢";
  ratio: number; // 海戦と陸戦のうち、厳しいほうの戦力比
  good: string[];
  bad: string[];
}

function compare(a: Side, d: Side, good: string[], bad: string[], unit: string) {
  for (const k of new Set([...Object.keys(a.parts), ...Object.keys(d.parts)])) {
    const x = a.parts[k] ?? 1;
    const y = d.parts[k] ?? 1;
    if (Math.abs(Math.log((x + 0.01) / (y + 0.01))) < 0.05) continue;
    const label = k === "数" ? `${unit}の数（${Math.round(x)}対${Math.round(y)}）` : k;
    (x > y ? good : bad).push(label);
  }
}

/** 乱数を1.0とみなした見込み。画面と他国の思考の両方が使う */
export function previewAttack(s: GameState, o: AttackOrder): Preview {
  const target = s.regions[o.to];
  const good: string[] = [];
  const bad: string[] = [];
  let soldiers = o.soldiers;
  let sea: Preview["sea"] = null;
  let ratio = Infinity;
  if (isSeaRoute(o.from, o.to) && target.ships > 0) {
    const { attack, defense } = seaSides(s, o.by, o.ships, target, o.tactic);
    compare(attack, defense, good, bad, "船");
    ratio = attack.power / defense.power;
    const rate = ratio >= 1 ? winnerLossRate(attack.power, defense.power) : B.loserLoss;
    soldiers *= 1 - rate;
    sea = { attack: attack.power, defense: defense.power, expectedLoss: Math.round(o.ships * rate) };
  }
  const { attack, defense } = landSides(s, o.by, soldiers, target);
  compare(attack, defense, good, bad, "兵");
  const landRatio = defense.power > 0 ? attack.power / defense.power : attack.power > 0 ? 99 : 0;
  ratio = Math.min(ratio, landRatio);
  const rate = landRatio >= 1 ? winnerLossRate(attack.power, defense.power) : B.loserLoss;
  const swing = B.luckMax / B.luckMin;
  return {
    sea,
    land: { attack: attack.power, defense: defense.power, expectedLoss: Math.round(o.soldiers - soldiers + soldiers * rate) },
    outlook: ratio >= swing ? "優勢" : ratio >= 1 / swing ? "互角" : "劣勢",
    ratio,
    good: [...new Set(good)],
    bad: [...new Set(bad)],
  };
}

function topFactors(winner: Side, loser: Side, luckW: number, luckL: number, unit: string): string[] {
  const w: Record<string, number> = { ...winner.parts, 運: luckW };
  const l: Record<string, number> = { ...loser.parts, 運: luckL };
  return [...new Set([...Object.keys(w), ...Object.keys(l)])]
    .map((k) => ({ k, r: ((w[k] ?? 1) + 0.01) / ((l[k] ?? 1) + 0.01) }))
    .filter((x) => x.r > 1.02)
    .sort((a, b) => b.r - a.r)
    .slice(0, 3)
    .map(({ k, r }) =>
      k === "数" ? `${unit}の数で上回った（${Math.round(w[k])}対${Math.round(l[k])}）` : `${k}で上回った（${r.toFixed(1)}倍）`);
}

const luck = (s: GameState) => B.luckMin + roll(s) * (B.luckMax - B.luckMin);
const shiftMorale = (s: GameState, id: FactionId, n: number) => {
  const f = s.factions[id];
  f.morale = Math.max(0, Math.min(100, f.morale + n));
};
const name = (id: FactionId) => FACTION_BY_ID[id].name;

/** 兵の退却先：陸でつながる自国領。なければ null（捕虜になる） */
const landRefuge = (s: GameState, id: FactionId, at: string) =>
  REGION_BY_ID[at].land.map((x) => s.regions[x]).find((r) => r.owner === id) ?? null;
const seaRefuge = (s: GameState, id: FactionId, at: string) =>
  REGION_BY_ID[at].sea.map((x) => s.regions[x]).find((r) => r.owner === id) ?? null;

/** 出撃した軍が出発地へ戻る。出発地を失っていれば隣の自国領、それもなければ失われる */
function sendHome(s: GameState, o: AttackOrder, soldiers: number, ships: number, victor: FactionId) {
  const home = s.regions[o.from];
  const base = home.owner === o.by ? home : (o.ships > 0 ? seaRefuge(s, o.by, o.from) : null) ?? landRefuge(s, o.by, o.from);
  const port = base && REGION_BY_ID[base.id].sea.length > 0 ? base : null;
  if (base) base.soldiers += soldiers;
  else s.factions[victor].captives += soldiers;
  if (port) port.ships += ships;
}

/** 1つの攻撃を解決する。s を直接書き換える */
export function resolveAttack(s: GameState, o: AttackOrder): LogEntry[] {
  const logs: LogEntry[] = [];
  const target = s.regions[o.to];
  const place = REGION_BY_ID[o.to].name;
  const say = (text: string) => logs.push({ turn: s.turn, kind: "battle", region: o.to, faction: o.by, text });
  const bySea = isSeaRoute(o.from, o.to);
  let { soldiers, ships } = o;

  // 先の戦闘で味方の土地になっていたら、そのまま合流する
  if (target.owner === o.by) {
    target.soldiers += soldiers;
    sendHome(s, o, 0, ships, o.by);
    return logs;
  }
  const enemy = target.owner;

  const record = (type: "land" | "sea", a: Side, d: Side, la: number, ld: number, won: boolean, lossA: number, lossD: number) => {
    const report: BattleReport = {
      turn: s.turn, type, region: o.to, attacker: o.by, defender: enemy, attackerWon: won,
      attackPower: Math.round(a.power * la), defensePower: Math.round(d.power * ld),
      attackerLoss: lossA, defenderLoss: lossD,
      factors: won ? topFactors(a, d, la, ld, type === "sea" ? "船" : "兵") : topFactors(d, a, ld, la, type === "sea" ? "船" : "兵"),
    };
    s.battles.push(report);
    shiftMorale(s, o.by, won ? B.winMorale : B.loseMorale);
    shiftMorale(s, enemy, won ? B.loseMorale : B.winMorale);
  };

  if (bySea && target.ships > 0) {
    const { attack, defense } = seaSides(s, o.by, ships, target, o.tactic);
    const la = luck(s);
    const ld = luck(s);
    const pa = attack.power * la;
    const pd = defense.power * ld;
    if (pa > pd) {
      const rate = winnerLossRate(pa, pd);
      const sunk = Math.round(ships * rate);
      const enemySunk = Math.ceil(target.ships * B.loserLoss);
      const left = target.ships - enemySunk;
      record("sea", attack, defense, la, ld, true, sunk, enemySunk);
      const refuge = seaRefuge(s, enemy, o.to);
      const captured = refuge ? Math.ceil(left * B.captureShipRate) : left;
      if (refuge) refuge.ships += left - captured;
      target.ships = 0;
      soldiers -= Math.round(soldiers * rate); // 沈んだ船の兵は失われる
      ships += captured - sunk;
      say(`${name(o.by)}が${place}の海戦で${name(enemy)}を破った。船${captured}隻を捕獲。`);
    } else {
      const lost = Math.ceil(target.ships * winnerLossRate(pd, pa));
      const sunk = Math.ceil(ships * B.loserLoss);
      const captured = Math.ceil((ships - sunk) * B.captureShipRate);
      record("sea", attack, defense, la, ld, false, sunk, Math.min(lost, target.ships));
      const back = ships - sunk - captured;
      const survivors = Math.floor((soldiers * back) / ships);
      s.factions[enemy].captives += Math.floor((soldiers * captured) / ships);
      target.ships = Math.max(0, target.ships - lost) + captured;
      sendHome(s, o, survivors, back, enemy);
      say(`${name(o.by)}は${place}沖の海戦で${name(enemy)}に敗れた。`);
      return logs;
    }
  }

  const { attack, defense } = landSides(s, o.by, soldiers, target);
  const la = luck(s);
  const ld = luck(s);
  const pa = attack.power * la;
  const pd = defense.power * ld;
  if (pa > pd) {
    const lost = Math.min(soldiers, Math.round(soldiers * winnerLossRate(pa, pd)));
    const dead = Math.ceil(target.soldiers * B.loserLoss);
    const rest = target.soldiers - dead;
    record("land", attack, defense, la, ld, true, lost, dead);
    const refuge = landRefuge(s, enemy, o.to);
    if (refuge) refuge.soldiers += rest;
    else s.factions[o.by].captives += rest;
    // 陸から港を落としたとき、港の船は海へ逃げるか捕獲される
    const port = seaRefuge(s, enemy, o.to);
    const left = target.ships;
    const captured = port ? Math.ceil(left * B.captureShipRate) : left;
    if (port) port.ships += left - captured;
    target.ships = captured;
    target.owner = o.by;
    target.soldiers = soldiers - lost;
    if (bySea) sendHome(s, o, 0, ships, o.by);
    say(`${name(o.by)}が${name(enemy)}から${place}を奪った。${refuge || rest === 0 ? "" : `捕虜${rest}人。`}`);
  } else {
    const lost = Math.min(target.soldiers, Math.round(target.soldiers * winnerLossRate(pd, pa)));
    const dead = Math.ceil(soldiers * B.loserLoss);
    record("land", attack, defense, la, ld, false, dead, lost);
    target.soldiers -= lost;
    sendHome(s, o, soldiers - dead, ships, enemy);
    say(`${name(enemy)}が${place}で${name(o.by)}の攻撃を退けた。`);
  }
  return logs;
}
