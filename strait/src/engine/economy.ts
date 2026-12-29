import { BALANCE as B } from "../data/balance";
import { REGION_BY_ID, TOLL_REGION } from "../data/scenario";
import type { FactionId, GameState, LogEntry, Region } from "./types";

export const ownedRegions = (s: GameState, id: FactionId): Region[] =>
  Object.values(s.regions).filter((r) => r.owner === id);

export const regionFood = (r: Region): number => REGION_BY_ID[r.id].food * (1 + r.farm);

export function totals(s: GameState, id: FactionId) {
  const rs = ownedRegions(s, id);
  const orders = s.orders.filter((o) => o.by === id);
  const sum = (f: (r: Region) => number) => rs.reduce((a, r) => a + f(r), 0);
  return {
    regions: rs.length,
    population: sum((r) => r.population),
    soldiers: sum((r) => r.soldiers) + orders.reduce((a, o) => a + o.soldiers, 0),
    ships: sum((r) => r.ships) + orders.reduce((a, o) => a + o.ships, 0),
  };
}

export function budget(s: GameState, id: FactionId) {
  const rs = ownedRegions(s, id);
  const t = totals(s, id);
  const toll = s.regions[TOLL_REGION].owner === id ? B.tollIncome : 0;
  const goldIn = rs.reduce((a, r) => a + REGION_BY_ID[r.id].gold, 0) + toll;
  const goldOut = t.soldiers / B.soldiersPerGoldUpkeep + t.ships * B.shipUpkeep;
  const foodIn = rs.reduce((a, r) => a + regionFood(r), 0);
  const foodOut = t.population / B.populationPerFoodUnit + t.soldiers / B.soldiersPerFoodUnit;
  return { goldIn, goldOut, foodIn, foodOut, gold: goldIn - goldOut, food: foodIn - foodOut };
}

/** 食料の残り月数。黒字なら null（画面では「安定」） */
export function foodMonths(s: GameState, id: FactionId): number | null {
  const { food } = budget(s, id);
  return food >= 0 ? null : s.factions[id].food / -food;
}

function desert(s: GameState, id: FactionId, rate: number): number {
  let lost = 0;
  for (const r of ownedRegions(s, id)) {
    const n = Math.ceil(r.soldiers * rate);
    r.soldiers -= n;
    lost += n;
  }
  return lost;
}

/** 収入と食料の計算。s を直接書き換える（呼び出し側で複製しておく） */
export function applyEconomy(s: GameState): LogEntry[] {
  const logs: LogEntry[] = [];
  for (const f of Object.values(s.factions)) {
    if (!f.alive) continue;
    const b = budget(s, f.id);
    const gold = f.gold + b.gold;
    const food = f.food + b.food;
    f.gold = Math.max(0, Math.round(gold));
    f.food = Math.max(0, Math.round(food));
    if (food < 0) {
      f.morale = Math.max(0, f.morale + B.starvation.morale);
      const n = desert(s, f.id, B.starvation.desertion);
      logs.push({ turn: s.turn, kind: "warning", faction: f.id, text: `${f.name}で食料が尽きた。士気が下がり、兵${n}人が脱走した。` });
    }
    if (gold < 0) {
      f.morale = Math.max(0, f.morale + B.unpaid.morale);
      const n = desert(s, f.id, B.unpaid.desertion);
      logs.push({ turn: s.turn, kind: "warning", faction: f.id, text: `${f.name}は維持費を払えなかった。兵${n}人が去った。` });
    }
    if (food >= 0 && gold >= 0 && f.morale < B.initialMorale) f.morale = Math.min(B.initialMorale, f.morale + B.moraleRecovery);
    if (f.id === "player") {
      const sign = (n: number) => (n >= 0 ? "+" : "−") + Math.abs(Math.round(n));
      logs.push({ turn: s.turn, kind: "economy", faction: "player", text: `金 ${sign(b.gold)}、食料 ${sign(b.food)}。` });
    }
  }
  return logs;
}
