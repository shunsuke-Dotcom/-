import { BALANCE as B } from "../data/balance";
import { FACTION_BY_ID, REGION_BY_ID } from "../data/scenario";
import { canLure, isSeaRoute } from "./battle";
import type { Action, FactionId, GameState, LogEntry } from "./types";

export type FactionAction = Exclude<Action, { type: "endTurn" }>;

const whole = (n: number) => Number.isInteger(n) && n >= 0;

export const maxRecruit = (s: GameState, region: string): number => {
  const r = s.regions[region];
  const cap = Math.floor(r.population * B.recruitMaxRate);
  return Math.max(0, Math.min(cap, Math.floor((s.factions[r.owner].gold * 100) / B.recruitCostPer100)));
};
export const recruitCost = (amount: number): number => Math.ceil((amount * B.recruitCostPer100) / 100);
export const maxShips = (s: GameState, region: string): number =>
  REGION_BY_ID[region].sea.length === 0 ? 0 : Math.min(B.shipsPerAction, Math.floor(s.factions[s.regions[region].owner].gold / B.shipCost));

export const isProtected = (s: GameState, region: string): boolean => {
  const owner = s.regions[region].owner;
  return s.turn <= B.capitalProtectedTurns && FACTION_BY_ID[owner].capital === region;
};

/** できない理由を日本語で返す。できるなら null */
export function whyNot(s: GameState, by: FactionId, a: FactionAction): string | null {
  const f = s.factions[by];
  if (a.type === "buyFood") {
    if (!whole(a.amount) || a.amount < 1) return "量が正しくありません";
    return f.gold < a.amount * B.foodBuyPrice ? "金が足りません" : null;
  }
  if (a.type === "move" || a.type === "attack") {
    const from = s.regions[a.from];
    const to = s.regions[a.to];
    if (!from || !to || from.owner !== by) return "自国の地域から出発してください";
    if (!whole(a.soldiers) || !whole(a.ships)) return "人数が正しくありません";
    const d = REGION_BY_ID[a.from];
    const sea = isSeaRoute(a.from, a.to);
    if (!sea && !d.land.includes(a.to)) return "隣の地域ではありません";
    if (a.soldiers > from.soldiers || a.ships > from.ships) return "兵か船が足りません";
    if (a.type === "move") {
      if (to.owner !== by) return "移動先は自国の地域だけです";
      if (a.soldiers + a.ships === 0) return "動かす兵か船を選んでください";
      if (a.ships > 0 && !d.sea.includes(a.to)) return "船は海路だけを進めます";
      if (sea && a.soldiers > (from.ships + to.ships) * B.soldiersPerShip) return `船1隻で運べるのは${B.soldiersPerShip}人までです`;
      return null;
    }
    if (to.owner === by) return "自国の地域は攻撃できません";
    if (a.soldiers < 1) return "兵を1人以上選んでください";
    if (sea && a.soldiers > a.ships * B.soldiersPerShip) return `船1隻で運べるのは${B.soldiersPerShip}人までです`;
    if (!sea && a.ships > 0) return "陸路に船は使えません";
    if (isProtected(s, a.to)) return `首都は${B.capitalProtectedTurns}ターン目まで攻撃できません`;
    if (a.tactic === "lure" && !(sea && canLure(a.from, to))) return "誘い込みは、海峡から隣の敵船に対してだけ使えます";
    return null;
  }
  const r = s.regions[a.region];
  if (!r || r.owner !== by) return "自国の地域ではありません";
  if (a.type === "farm") {
    if (r.farm >= B.farmMax - 1e-9) return "農地はこれ以上広げられません";
    return f.gold < B.farmCost ? "金が足りません" : null;
  }
  if (!whole(a.amount) || a.amount < 1) return "数が正しくありません";
  if (a.type === "recruit") return a.amount > maxRecruit(s, a.region) ? "金か人口が足りません" : null;
  if (REGION_BY_ID[a.region].sea.length === 0) return "海に面していません";
  return a.amount > maxShips(s, a.region) ? "金が足りないか、一度に造れる数を超えています" : null;
}

/** 確認済みの行動を s に直接反映する */
export function perform(s: GameState, by: FactionId, a: FactionAction): LogEntry {
  const f = s.factions[by];
  const log = (text: string, region?: string): LogEntry => ({ turn: s.turn, kind: "action", faction: by, region, text: `${f.name}：${text}` });
  const nm = (id: string) => REGION_BY_ID[id].name;
  switch (a.type) {
    case "buyFood":
      f.gold -= a.amount * B.foodBuyPrice;
      f.food += a.amount;
      return log(`食料${a.amount}を買った。`);
    case "recruit":
      f.gold -= recruitCost(a.amount);
      s.regions[a.region].population -= a.amount;
      s.regions[a.region].soldiers += a.amount;
      return log(`${nm(a.region)}で兵${a.amount}人を集めた。`, a.region);
    case "buildShips":
      f.gold -= a.amount * B.shipCost;
      s.regions[a.region].ships += a.amount;
      return log(`${nm(a.region)}で船${a.amount}隻を造った。`, a.region);
    case "farm":
      f.gold -= B.farmCost;
      s.regions[a.region].farm = Math.min(B.farmMax, Math.round((s.regions[a.region].farm + B.farmStep) * 100) / 100);
      return log(`${nm(a.region)}の農地を広げた。`, a.region);
    case "move":
      s.regions[a.from].soldiers -= a.soldiers;
      s.regions[a.from].ships -= a.ships;
      s.regions[a.to].soldiers += a.soldiers;
      s.regions[a.to].ships += a.ships;
      return log(`${nm(a.from)}から${nm(a.to)}へ軍を移した。`, a.to);
    case "attack":
      s.regions[a.from].soldiers -= a.soldiers;
      s.regions[a.from].ships -= a.ships;
      s.orders.push({ by, from: a.from, to: a.to, soldiers: a.soldiers, ships: a.ships, tactic: a.tactic });
      return log(`${nm(a.to)}への攻撃を宣言した。`, a.to);
  }
}
