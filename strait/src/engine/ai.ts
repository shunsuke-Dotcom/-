import { BALANCE as B } from "../data/balance";
import { FACTION_BY_ID, REGION_BY_ID, TOLL_REGION } from "../data/scenario";
import { maxRecruit, maxShips, recruitCost, whyNot, type FactionAction } from "./actions";
import { canLure, isSeaRoute, previewAttack } from "./battle";
import { budget, foodMonths, ownedRegions } from "./economy";
import { roll } from "./rng";
import type { AttackOrder, FactionId, GameState, Region } from "./types";

export interface Scored {
  action: FactionAction;
  score: number;
}

const relation = (s: GameState, a: FactionId, b: FactionId) => s.relations[[a, b].sort().join("|")] ?? 0;
const neighbors = (id: string) => [...REGION_BY_ID[id].land, ...REGION_BY_ID[id].sea];

/** その地域に、隣の敵が送りこめる兵の数の最大 */
function threat(s: GameState, r: Region): number {
  let max = 0;
  for (const id of neighbors(r.id)) {
    const n = s.regions[id];
    if (n.owner === r.owner) continue;
    max = Math.max(max, isSeaRoute(n.id, r.id) ? Math.min(n.soldiers, n.ships * B.soldiersPerShip) : n.soldiers);
  }
  return max;
}

const regionValue = (id: string, owner: FactionId) =>
  REGION_BY_ID[id].food / 4 + REGION_BY_ID[id].gold / 4 + (FACTION_BY_ID[owner].capital === id ? B.ai.capitalValue : 0) + (id === TOLL_REGION ? 30 : 0);

/** できる行動すべてに点数をつける。点数 = 国の利益 + 性格補正 - 危険度 */
export function scoreActions(s: GameState, by: FactionId): Scored[] {
  const out: Scored[] = [];
  const add = (action: FactionAction, score: number) => {
    if (whyNot(s, by, action) === null) out.push({ action, score });
  };
  const f = s.factions[by];
  const b = budget(s, by);
  const reserve = B.ai.goldReserve;

  for (const r of ownedRegions(s, by)) {
    const danger = threat(s, r);
    const wall = 1 + r.wall * B.wallBonus;
    const gap = danger / Math.max(1, r.soldiers * wall);

    for (const id of neighbors(r.id)) {
      const to = s.regions[id];
      if (to.owner === by) {
        // 前線へ兵を寄せる
        const need = threat(s, to);
        const surplus = Math.floor(r.soldiers * (danger === 0 ? 0.9 : 0.4));
        const sea = isSeaRoute(r.id, id);
        const n = sea ? Math.min(surplus, (r.ships + to.ships) * B.soldiersPerShip) : surplus;
        if (n >= 50 && danger < need) add({ type: "move", from: r.id, to: id, soldiers: n, ships: 0 }, 8 + Math.min(30, (n / Math.max(100, to.soldiers)) * 15));
        continue;
      }
      const sea = isSeaRoute(r.id, id);
      const keep = Math.ceil(r.soldiers * (danger > 0 ? B.ai.garrisonRate : 0.1));
      const ships = sea ? r.ships : 0;
      const n = Math.min(r.soldiers - keep, sea ? ships * B.soldiersPerShip : Infinity);
      if (n < 1) continue;
      for (const tactic of sea && canLure(r.id, to) ? (["front", "lure"] as const) : (["front"] as const)) {
        const order: AttackOrder = { by, from: r.id, to: id, soldiers: n, ships, tactic };
        const p = previewAttack(s, order);
        if (p.ratio < B.ai.minRatio[by]) continue;
        const risk = Math.max(0, 25 - (p.ratio - 1) * 30) + Math.min(25, (danger / Math.max(1, keep * wall)) * 4);
        add({ type: "attack", from: r.id, to: id, soldiers: n, ships, tactic },
          regionValue(id, to.owner) + B.ai.attackPersonality[by] - relation(s, by, to.owner) / 5 - risk);
      }
    }

    // 徴兵。養えないほど増やさない
    const amount = Math.min(maxRecruit(s, r.id), Math.floor(((f.gold - reserve) * 100) / B.recruitCostPer100));
    if (amount >= 20) {
      const unaffordable = b.gold - amount / B.soldiersPerGoldUpkeep < -10 ? 25 : 0;
      add({ type: "recruit", region: r.id, amount }, 10 + B.ai.recruitPersonality[by] + Math.min(25, gap * 10) + amount / 30 - unaffordable - recruitCost(amount) / 20);
    }
    // 造船。隣の敵船より少ないほど優先する
    const buildable = Math.min(maxShips(s, r.id), Math.floor((f.gold - reserve) / B.shipCost));
    if (buildable >= 1) {
      const rival = Math.max(0, ...REGION_BY_ID[r.id].sea.map((x) => (s.regions[x].owner === by ? 0 : s.regions[x].ships)));
      add({ type: "buildShips", region: r.id, amount: buildable },
        10 + B.ai.navyPersonality[by] + Math.max(-15, Math.min(20, (rival - r.ships) * 2)) - (b.gold < 0 ? 15 : 0));
    }
    // 農地。食料が赤字のときほど価値がある
    if (f.gold >= B.farmCost + reserve) {
      add({ type: "farm", region: r.id }, REGION_BY_ID[r.id].food * B.farmStep + (b.food < 0 ? 14 : 2));
    }
  }
  return out;
}

/** 食料が心細ければ買い足す量を返す（行動回数は使わない） */
export function foodToBuy(s: GameState, by: FactionId): number {
  const months = foodMonths(s, by);
  if (months === null || months >= B.ai.foodReserveMonths) return 0;
  const want = Math.ceil(-budget(s, by).food);
  return Math.min(want, Math.floor(s.factions[by].gold / B.foodBuyPrice));
}

/** 最高点の行動を選ぶ。同点は乱数で決める（s.rngState を進める） */
export function chooseAction(s: GameState, by: FactionId): FactionAction | null {
  const list = scoreActions(s, by);
  if (list.length === 0) return null;
  const best = Math.max(...list.map((x) => x.score));
  if (best <= 0) return null;
  const ties = list.filter((x) => x.score > best - 1e-9);
  return ties.length === 1 ? ties[0].action : ties[Math.floor(roll(s) * ties.length)].action;
}
