import type { FactionId, Terrain } from "../engine/types";

export interface RegionDef {
  id: string;
  name: string;
  owner: FactionId;
  terrain: Terrain;
  wall: number;
  food: number;
  gold: number;
  land: string[];
  sea: string[];
}

export interface FactionDef {
  id: FactionId;
  name: string;
  short: string;
  capital: string;
  soldiers: number;
  ships: number;
  trait: string;
}

export const FACTIONS: FactionDef[] = [
  { id: "player", name: "海峡の国", short: "海峡", capital: "strait", soldiers: 800, ships: 10, trait: "通行税が取れる。海峡の海戦に強い" },
  { id: "east", name: "米の国", short: "米", capital: "east_cap", soldiers: 1500, ships: 5, trait: "食料が豊富。練度が低い" },
  { id: "pirate_a", name: "海賊・赤旗派", short: "赤旗", capital: "isle_a", soldiers: 300, ships: 18, trait: "海戦に強い。青旗派と対立" },
  { id: "pirate_b", name: "海賊・青旗派", short: "青旗", capital: "isle_b", soldiers: 200, ships: 12, trait: "砦が堅い。赤旗派と対立" },
];

// 仕様書4章のうち、第1段階の4国が持つ6地域。まだ登場しない地域への隣接は省いている
export const REGIONS: RegionDef[] = [
  { id: "strait", name: "海峡の都", owner: "player", terrain: "strait", wall: 1, food: 40, gold: 20, land: ["east_border"], sea: ["east_port", "isle_a", "isle_b"] },
  { id: "east_cap", name: "米の都", owner: "east", terrain: "plain", wall: 1, food: 150, gold: 50, land: ["east_border", "east_port"], sea: [] },
  { id: "east_port", name: "東の港", owner: "east", terrain: "plain", wall: 0, food: 60, gold: 60, land: ["east_cap"], sea: ["strait"] },
  { id: "east_border", name: "国境の平野", owner: "east", terrain: "plain", wall: 0, food: 90, gold: 20, land: ["strait", "east_cap"], sea: [] },
  { id: "isle_a", name: "赤旗の島", owner: "pirate_a", terrain: "island", wall: 0, food: 15, gold: 30, land: [], sea: ["strait", "isle_b"] },
  { id: "isle_b", name: "青旗の島", owner: "pirate_b", terrain: "island", wall: 2, food: 15, gold: 30, land: [], sea: ["strait", "isle_a"] },
];

export const RELATIONS: Record<string, number> = {
  "pirate_a|pirate_b": -60,
  "pirate_a|player": -20,
  "pirate_b|player": -20,
};

export const TOLL_REGION = "strait";
export const FACTION_IDS = FACTIONS.map((f) => f.id);
export const REGION_BY_ID: Record<string, RegionDef> = Object.fromEntries(REGIONS.map((r) => [r.id, r]));
export const FACTION_BY_ID = Object.fromEntries(FACTIONS.map((f) => [f.id, f])) as Record<FactionId, FactionDef>;
