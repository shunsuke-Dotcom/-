// 第1段階の4国のみ。国を増やすときはここと scenario.ts に足す
export type FactionId = "player" | "east" | "pirate_a" | "pirate_b";
export type Terrain = "strait" | "plain" | "island";
export type Tactic = "front" | "lure";

export interface Faction {
  id: FactionId;
  name: string;
  alive: boolean;
  gold: number;
  food: number;
  morale: number; // 0〜100
  captives: number; // 第1段階では数えるだけ
}

export interface Region {
  id: string;
  owner: FactionId;
  population: number;
  wall: number; // 0〜3
  farm: number; // 農地開発による食料生産の上乗せ（0〜0.5）
  soldiers: number;
  ships: number;
}

/** 宣言済みの攻撃。兵と船は宣言した時点で出発地から離れる */
export interface AttackOrder {
  by: FactionId;
  from: string;
  to: string;
  soldiers: number;
  ships: number; // 0なら陸路
  tactic: Tactic;
}

export interface LogEntry {
  turn: number;
  kind: "economy" | "action" | "battle" | "warning" | "result";
  text: string;
  region?: string;
  faction?: FactionId;
}

export interface BattleReport {
  turn: number;
  type: "land" | "sea";
  region: string;
  attacker: FactionId;
  defender: FactionId;
  attackerWon: boolean;
  attackPower: number;
  defensePower: number;
  attackerLoss: number;
  defenderLoss: number;
  factors: string[]; // 勝敗を分けた要因の上位3つ
}

export interface GameState {
  version: number;
  turn: number;
  rngState: number;
  actionsLeft: number;
  factions: Record<FactionId, Faction>;
  regions: Record<string, Region>;
  relations: Record<string, number>;
  orders: AttackOrder[];
  battles: BattleReport[]; // 直前のターンの戦闘
  log: LogEntry[];
  result: "playing" | "won" | "lost" | "timeup";
}

export type Action =
  | { type: "recruit"; region: string; amount: number }
  | { type: "buildShips"; region: string; amount: number }
  | { type: "farm"; region: string }
  | { type: "move"; from: string; to: string; soldiers: number; ships: number }
  | { type: "attack"; from: string; to: string; soldiers: number; ships: number; tactic: Tactic }
  | { type: "buyFood"; amount: number }
  | { type: "endTurn" };

export interface StepResult {
  state: GameState;
  logs: LogEntry[];
  error?: string;
}
