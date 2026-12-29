import { BALANCE as B } from "../data/balance";
import { FACTION_IDS, REGIONS } from "../data/scenario";
import type { GameState } from "../engine/types";

const KEY = "strait.save.";
export type Slot = "auto" | "1" | "2" | "3";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const count = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0;

export const serialize = (s: GameState): string => JSON.stringify(s);

/** 壊れたデータや古い版なら null を返す（例外は投げない） */
export function deserialize(text: string | null): GameState | null {
  if (!text) return null;
  try {
    const v: unknown = JSON.parse(text);
    if (!isObj(v) || v.version !== B.version) return null;
    if (!count(v.turn) || !count(v.actionsLeft) || typeof v.rngState !== "number") return null;
    if (!["playing", "won", "lost", "timeup"].includes(String(v.result))) return null;
    if (![v.log, v.orders, v.battles].every(Array.isArray) || !isObj(v.relations)) return null;
    const { factions, regions } = v;
    if (!isObj(factions) || !isObj(regions)) return null;
    for (const id of FACTION_IDS) {
      const f = factions[id];
      if (!isObj(f) || typeof f.name !== "string" || typeof f.alive !== "boolean") return null;
      if (![f.gold, f.food, f.morale, f.captives].every(count)) return null;
    }
    for (const { id } of REGIONS) {
      const r = regions[id];
      if (!isObj(r) || !FACTION_IDS.includes(r.owner as never)) return null;
      if (![r.population, r.wall, r.farm, r.soldiers, r.ships].every(count)) return null;
    }
    return v as unknown as GameState;
  } catch {
    return null;
  }
}

export function save(slot: Slot, s: GameState): boolean {
  try {
    localStorage.setItem(KEY + slot, serialize(s));
    return true;
  } catch {
    return false;
  }
}

export function load(slot: Slot): GameState | null {
  try {
    return deserialize(localStorage.getItem(KEY + slot));
  } catch {
    return null;
  }
}
