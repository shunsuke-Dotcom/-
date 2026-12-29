import { describe, expect, it } from "vitest";
import { chooseAction, foodToBuy } from "../src/engine/ai";
import { nextRandom } from "../src/engine/rng";
import { newGame, step } from "../src/engine/turn";
import type { GameState } from "../src/engine/types";
import { interpret, powers, report, screen, type Menu } from "../src/ui/story";

const main: Menu = { at: "main" };

it("でたらめに選び続けても、選択肢がエラーにならず最後まで進む", () => {
  const ends = new Set<string>();
  for (let seed = 1; seed <= 60; seed++) {
    let g = newGame(seed), m: Menu = main, r = seed;
    for (let i = 0; i < 20000 && g.result === "playing"; i++) {
      const s = screen(g, m);
      expect(s.choices.length).toBeGreaterThan(0);
      expect(s.text.join() + s.choices.map((c) => c.label + c.detail).join().replaceAll("undefined", "")).not.toMatch(/NaN|undefined|Infinity/);
      const x = nextRandom(r);
      r = x.state;
      const c = s.choices[Math.floor(x.value * s.choices.length)];
      if (c.act) {
        const n = step(g, c.act);
        expect(n.error, `${m.at} ${c.label}`).toBeUndefined();
        expect(report(n.state, n.logs).join()).not.toMatch(/NaN|undefined/);
        g = n.state;
        m = main;
      } else m = c.to ?? main;
    }
    ends.add(g.result);
    expect(g.result).not.toBe("playing");
    expect(screen(g, main).choices[0].label).toBe("最初から始める");
  }
  expect(ends.has("lost")).toBe(true);
});

it("文字の命令だけで勝てる", () => {
  const names: Record<string, string> = { strait: "海峡の都", east_cap: "米の都", east_port: "東の港", east_border: "国境の平野", isle_a: "赤旗の島", isle_b: "青旗の島" };
  let wins = 0;
  for (let seed = 1; seed <= 20; seed++) {
    let g: GameState = newGame(seed);
    const say = (t: string) => {
      let c = interpret(g, main, t);
      if (c?.to?.at === "confirm") c = screen(g, c.to).choices[t.includes("誘い込") ? 1 : 0];
      if (c?.to?.at === "end") c = screen(g, c.to).choices[0];
      expect(c?.act, t).toBeTruthy();
      const n = step(g, c!.act!);
      expect(n.error, t).toBeUndefined();
      g = n.state;
      return c!.act;
    };
    while (g.result === "playing") {
      const f = foodToBuy(g, "player");
      if (f) say(`食料を${f}買う`);
      for (let i = 0; i < 2; i++) {
        const a = chooseAction(structuredClone(g), "player");
        if (!a || a.type === "buyFood") break;
        const t = a.type === "recruit" ? `${names[a.region]}で兵を${a.amount}人集める`
          : a.type === "buildShips" ? `${names[a.region]}で船を${a.amount}隻造る`
          : a.type === "farm" ? `${names[a.region]}の農地を広げる`
          : a.type === "move" ? `${names[a.from]}から${names[a.to]}へ${a.soldiers}人移す`
          : `${names[a.from]}から${names[a.to]}を${a.soldiers}人${a.ships ? `と${a.ships}隻` : ""}で攻める${a.tactic === "lure" ? "、誘い込み" : ""}`;
        expect(say(t), t).toEqual(a);
      }
      say("翌月へ");
    }
    if (g.result === "won") wins++;
  }
  expect(wins).toBeGreaterThan(0);
});

describe("命令の読み取り", () => {
  const g = newGame(1);
  it("番号、全角数字、文、戻る", () => {
    expect(interpret(g, main, "1")?.label).toBe("攻める");
    expect(interpret(g, main, "２")?.label).toBe("兵を集める");
    expect(interpret(g, main, "東の港を６００人で攻撃")?.to).toEqual({ at: "confirm", from: "strait", to: "east_port", ships: 10, soldiers: 600 });
    expect(interpret(g, main, "300人徴兵")?.act).toEqual({ type: "recruit", region: "strait", amount: 300 });
    expect(interpret(g, { at: "recruitN", region: "strait" }, "120")?.act).toEqual({ type: "recruit", region: "strait", amount: 120 });
    expect(interpret(g, { at: "recruit" }, "戻る")?.to).toEqual(main);
    expect(interpret(g, main, "こんにちは")).toBeNull();
    expect(interpret(g, main, "赤旗の島を攻める")?.to).toEqual({ at: "attack" });
  });
  it("多すぎる人数は、理由を出して断る", () => {
    expect(screen(g, interpret(g, main, "東の港を9999人で攻撃")!.to!).text[0]).toContain("できません");
  });
});

it("勢力の一覧は自国が先頭、ほかは兵の多い順、滅んだ国は最後", () => {
  const g = newGame(1);
  expect(powers(g).map((p) => p.id)).toEqual(["player", "east", "pirate_a", "pirate_b"]);
  expect(powers(g)[1].versus).toBe("兵はあなたの1.9倍");
  g.factions.pirate_a.alive = false;
  g.regions.isle_a.owner = "pirate_b";
  expect(powers(g).map((p) => p.id)).toEqual(["player", "east", "pirate_b", "pirate_a"]);
});
