import type { FactionId } from "../engine/types";

// 国は色と文字の両方で区別する
export const LOOK: Record<FactionId, { mark: string; color: string; ink: string }> = {
  player: { mark: "峡", color: "#f6c453", ink: "#2b2412" },
  east: { mark: "米", color: "#3f7a4b", ink: "#ffffff" },
  pirate_a: { mark: "赤", color: "#b8322a", ink: "#ffffff" },
  pirate_b: { mark: "青", color: "#24558f", ink: "#ffffff" },
};

export const POSITION: Record<string, { x: number; y: number }> = {
  strait: { x: 78, y: 158 },
  east_border: { x: 168, y: 74 },
  east_cap: { x: 298, y: 74 },
  east_port: { x: 302, y: 186 },
  isle_a: { x: 212, y: 290 },
  isle_b: { x: 72, y: 296 },
};

export const fmt = (n: number) => Math.round(n).toLocaleString("ja-JP");
export const signed = (n: number) => (Math.round(n) >= 0 ? "+" : "−") + fmt(Math.abs(n));
export const dateOf = (turn: number) => `${Math.floor((turn - 1) / 12) + 1}年${((turn - 1) % 12) + 1}月`;
