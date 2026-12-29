import { describe, expect, it } from "vitest";
import { FACTION_IDS, REGIONS, REGION_BY_ID } from "../src/data/scenario";
import { resolveAttack } from "../src/engine/battle";
import { budget, foodMonths, ownedRegions } from "../src/engine/economy";
import { autoTurn, newGame, step } from "../src/engine/turn";
import type { GameState } from "../src/engine/types";
import { deserialize, serialize } from "../src/save/save";

function assertSane(s: GameState) {
  const nums: [string, number][] = [];
  for (const f of Object.values(s.factions)) nums.push(["gold", f.gold], ["food", f.food], ["morale", f.morale], ["captives", f.captives]);
  for (const r of Object.values(s.regions)) nums.push(["pop", r.population], ["soldiers", r.soldiers], ["ships", r.ships]);
  for (const [k, n] of nums) if (!Number.isInteger(n) || n < 0) throw new Error(`${k}=${n} (turn ${s.turn})`);
  for (const r of Object.values(s.regions)) if (r.ships > 0 && !REGION_BY_ID[r.id].sea.length) throw new Error("内陸に船がある");
}

const play = (seed: number) => {
  let s = newGame(seed);
  while (s.result === "playing") {
    s = autoTurn(s).state;
    assertSane(s);
  }
  return s;
};

describe("データ", () => {
  it("隣接は双方向", () => {
    for (const r of REGIONS)
      for (const kind of ["land", "sea"] as const)
        for (const n of r[kind]) expect(REGION_BY_ID[n][kind], `${n} → ${r.id}`).toContain(r.id);
  });
  it("開始時の食料は約6か月分", () => {
    const s = newGame(1);
    expect(budget(s, "player").foodOut).toBe(116);
    expect(foodMonths(s, "player")).toBeCloseTo(6.05, 1);
  });
  it("米の国は食料が黒字で、海賊もすぐには飢えない", () => {
    const s = newGame(1);
    expect(budget(s, "east").food).toBeGreaterThan(0);
    for (const id of ["pirate_a", "pirate_b"] as const) expect(foodMonths(s, id) ?? Infinity).toBeGreaterThan(60);
  });
  it("兵と船の合計が仕様と一致する", () => {
    const s = newGame(1);
    const sum = (id: (typeof FACTION_IDS)[number], k: "soldiers" | "ships") => ownedRegions(s, id).reduce((a, r) => a + r[k], 0);
    expect(FACTION_IDS.map((id) => [sum(id, "soldiers"), sum(id, "ships")])).toEqual([[800, 10], [1500, 5], [300, 18], [200, 12]]);
  });
});

describe("行動", () => {
  it("元の state を変えず、同じ入力なら同じ結果になる", () => {
    const s = newGame(7);
    const before = serialize(s);
    const run = () => {
      let x = step(s, { type: "recruit", region: "strait", amount: 100 }).state;
      x = step(x, { type: "attack", from: "strait", to: "east_border", soldiers: 700, ships: 0, tactic: "front" }).state;
      return step(x, { type: "endTurn" }).state;
    };
    expect(run()).toEqual(run());
    expect(serialize(s)).toBe(before);
  });
  it("行動は1か月2回まで。食料の購入は数えない", () => {
    let s = newGame(1);
    s = step(s, { type: "recruit", region: "strait", amount: 10 }).state;
    s = step(s, { type: "recruit", region: "strait", amount: 10 }).state;
    expect(step(s, { type: "farm", region: "strait" }).error).toBeTruthy();
    expect(step(s, { type: "buyFood", amount: 10 }).error).toBeUndefined();
  });
  it("不正な数や条件外の攻撃を断る", () => {
    const s = newGame(1);
    for (const amount of [-1, 0, 1.5, NaN, Infinity, 1e9]) {
      expect(step(s, { type: "recruit", region: "strait", amount }).error).toBeTruthy();
      expect(step(s, { type: "buyFood", amount }).error).toBeTruthy();
    }
    const at = (to: string, soldiers: number, ships: number, tactic: "front" | "lure" = "front") =>
      step(s, { type: "attack", from: "strait", to, soldiers, ships, tactic }).error;
    expect(at("isle_a", 100, 5)).toContain("首都");
    expect(at("east_port", 600, 5)).toContain("船1隻");
    expect(at("east_cap", 100, 0)).toContain("隣");
    expect(at("east_border", 100, 0, "lure")).toContain("誘い込み");
    expect(at("east_border", 700, 0)).toBeUndefined();
  });
  it("勝った側が地域を取り、兵の総数は増えない", () => {
    const s = newGame(3);
    s.regions.strait.soldiers = 0;
    const total = () => Object.values(s.regions).reduce((a, r) => a + r.soldiers, 0) + Object.values(s.factions).reduce((a, f) => a + f.captives, 0);
    const before = total() + 800;
    resolveAttack(s, { by: "player", from: "strait", to: "east_border", soldiers: 800, ships: 0, tactic: "front" });
    expect(s.regions.east_border.owner).toBe("player");
    expect(s.battles[0].factors.length).toBeGreaterThan(0);
    expect(total()).toBeLessThan(before);
    assertSane(s);
  });
  it("海戦に負けても船の総数は増えない", () => {
    const s = newGame(3);
    s.regions.strait.ships = 0;
    resolveAttack(s, { by: "player", from: "strait", to: "isle_a", soldiers: 300, ships: 3, tactic: "front" });
    expect(s.battles[0].attackerWon).toBe(false);
    expect(s.regions.isle_a.ships + s.regions.strait.ships).toBeLessThan(21);
    assertSane(s);
  });
  it("海峡の都を失うと敗北、3国を倒すと勝利", () => {
    const lost = newGame(1);
    lost.regions.strait.owner = "east";
    expect(step(lost, { type: "endTurn" }).state.result).toBe("lost");
    const won = newGame(1);
    for (const r of Object.values(won.regions)) r.owner = "player";
    expect(step(won, { type: "endTurn" }).state.result).toBe("won");
  });
});

describe("経済", () => {
  it("飢えると士気と兵が減り、食料が戻れば士気も初期値まで戻る", () => {
    let s = newGame(1);
    s.factions.player.food = 0;
    s = step(s, { type: "endTurn" }).state;
    expect(s.factions.player.morale).toBe(35);
    expect(s.regions.strait.soldiers).toBe(760);
    s.factions.player.food = 5000;
    for (let i = 0; i < 8; i++) s = step(s, { type: "endTurn" }).state;
    expect(s.factions.player.morale).toBe(50);
  });
  it("何もしなければ、いずれ海峡の都を失う", () => {
    let s = newGame(1);
    while (s.result === "playing") s = step(s, { type: "endTurn" }).state;
    expect(s.result).toBe("lost");
  });
});

describe("保存", () => {
  it("往復で一致し、続きの結果も同じ", () => {
    let s = newGame(5);
    for (let i = 0; i < 10; i++) s = autoTurn(s).state;
    const back = deserialize(serialize(s))!;
    expect(back).toEqual(s);
    expect(autoTurn(back).state).toEqual(autoTurn(s).state);
  });
  it("壊れたデータで落ちない", () => {
    const good = newGame(1);
    for (const t of [null, "", "{", "null", "[]", "{}", serialize({ ...good, version: 99 }), serialize({ ...good, regions: {} })]) expect(deserialize(t)).toBeNull();
  });
});

it("自動対戦100回", () => {
  const ends = Array.from({ length: 100 }, (_, i) => play(i * 7919 + 1));
  const n = (r: string) => ends.filter((s) => s.result === r).length;
  const avg = ends.reduce((a, s) => a + s.turn, 0) / ends.length;
  const killers: Record<string, number> = {};
  for (const s of ends) if (s.result === "lost") killers[s.regions.strait.owner] = (killers[s.regions.strait.owner] ?? 0) + 1;
  console.log(`勝ち${n("won")} 負け${n("lost")} 時間切れ${n("timeup")} 平均${avg.toFixed(1)}ターン 敗因${JSON.stringify(killers)}`);
  expect(ends).toHaveLength(100);
}, 60000);
