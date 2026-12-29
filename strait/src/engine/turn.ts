import { BALANCE as B } from "../data/balance";
import { FACTIONS, FACTION_IDS, REGIONS, RELATIONS, TOLL_REGION } from "../data/scenario";
import { perform, whyNot } from "./actions";
import { chooseAction, foodToBuy } from "./ai";
import { resolveAttack } from "./battle";
import { applyEconomy, budget, ownedRegions, totals } from "./economy";
import type { Action, Faction, FactionId, GameState, LogEntry, Region, StepResult } from "./types";

export function newGame(seed: number): GameState {
  const regions: Record<string, Region> = {};
  for (const d of REGIONS) {
    regions[d.id] = {
      id: d.id, owner: d.owner, wall: d.wall, farm: 0, soldiers: 0, ships: 0,
      population: d.owner === "player" ? B.playerPopulation : Math.max(B.minPopulation, d.food * B.populationPerFood),
    };
  }
  const factions = {} as Record<FactionId, Faction>;
  for (const f of FACTIONS) {
    const own = REGIONS.filter((r) => r.owner === f.id);
    const others = own.filter((r) => r.id !== f.capital);
    const each = others.length ? Math.floor((f.soldiers * 0.4) / others.length) : 0;
    for (const r of others) regions[r.id].soldiers = each;
    regions[f.capital].soldiers = f.soldiers - each * others.length;
    const ports = own.filter((r) => r.sea.length > 0);
    const shipsEach = Math.floor(f.ships / ports.length);
    for (const r of ports) regions[r.id].ships = shipsEach;
    regions[(ports.find((r) => r.id === f.capital) ?? ports[0]).id].ships += f.ships - shipsEach * ports.length;
    factions[f.id] = { id: f.id, name: f.name, alive: true, gold: B.otherGold, food: 0, morale: B.initialMorale, captives: 0 };
  }
  const s: GameState = {
    version: B.version, turn: 1, rngState: seed | 0, actionsLeft: B.actionsPerTurn,
    factions, regions, relations: { ...RELATIONS }, orders: [], battles: [], log: [], result: "playing",
  };
  for (const id of FACTION_IDS) factions[id].food = Math.round(budget(s, id).foodOut * B.otherFoodMonths);
  factions.player.gold = B.playerGold;
  factions.player.food = B.playerFood;
  return s;
}

function judge(s: GameState): LogEntry[] {
  const logs: LogEntry[] = [];
  for (const f of Object.values(s.factions)) {
    if (f.alive && ownedRegions(s, f.id).length === 0) {
      f.alive = false;
      logs.push({ turn: s.turn, kind: "result", faction: f.id, text: `${f.name}は滅んだ。` });
    }
  }
  const end = (result: GameState["result"], text: string) => {
    s.result = result;
    logs.push({ turn: s.turn, kind: "result", text });
  };
  if (s.regions[TOLL_REGION].owner !== "player") end("lost", "海峡の都を失った。");
  else if (FACTION_IDS.every((id) => id === "player" || !s.factions[id].alive)) end("won", "3つの国をすべて倒し、海峡を統一した。");
  else if (s.turn >= B.maxTurns) end("timeup", `${B.maxTurns}か月が過ぎ、決着はつかなかった。`);
  return logs;
}

/** 他国と同じ思考で1国ぶん行動する。自動対戦と未来予想では player にも使う */
export function autoAct(s: GameState, by: FactionId, times: number): LogEntry[] {
  const logs: LogEntry[] = [];
  const amount = foodToBuy(s, by);
  if (amount > 0) logs.push(perform(s, by, { type: "buyFood", amount }));
  for (let i = 0; i < times; i++) {
    const a = chooseAction(s, by);
    if (a) logs.push(perform(s, by, a));
  }
  return logs;
}

function endTurn(s: GameState): LogEntry[] {
  const logs: LogEntry[] = [];
  s.battles = [];
  for (const id of FACTION_IDS) if (id !== "player" && s.factions[id].alive) logs.push(...autoAct(s, id, 1));
  const orders = s.orders;
  s.orders = [];
  for (const o of orders) logs.push(...resolveAttack(s, o));
  logs.push(...judge(s));
  if (s.result === "playing") {
    s.turn += 1;
    s.actionsLeft = B.actionsPerTurn;
    logs.push(...applyEconomy(s));
  }
  return logs;
}

/** エンジンの入口。元の state は変えない */
export function step(state: GameState, action: Action): StepResult {
  if (state.result !== "playing") return { state, logs: [], error: "この対局は終わっています" };
  if (action.type !== "endTurn") {
    if (action.type !== "buyFood" && state.actionsLeft <= 0) return { state, logs: [], error: "今月の行動は使い切りました" };
    const error = whyNot(state, "player", action);
    if (error) return { state, logs: [], error };
  }
  const s = structuredClone(state);
  let logs: LogEntry[];
  if (action.type === "endTurn") logs = endTurn(s);
  else {
    logs = [perform(s, "player", action)];
    if (action.type !== "buyFood") s.actionsLeft -= 1;
  }
  s.log = [...s.log, ...logs];
  return { state: s, logs };
}

/** プレイヤーも自動で1か月進める */
export function autoTurn(state: GameState): StepResult {
  const s = structuredClone(state);
  const mine = autoAct(s, "player", s.actionsLeft);
  s.log.push(...mine);
  const r = step(s, { type: "endTurn" });
  return { ...r, logs: [...mine, ...r.logs] };
}

/** 時間切れのときの順位。地域数、同じなら人口で比べる（信用は第2段階から） */
export function ranking(s: GameState): { id: FactionId; regions: number; population: number }[] {
  return FACTION_IDS.map((id) => ({ id, ...totals(s, id) }))
    .sort((a, b) => b.regions - a.regions || b.population - a.population)
    .map(({ id, regions, population }) => ({ id, regions, population }));
}
