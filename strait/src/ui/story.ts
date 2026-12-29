// 画面に出す文章と選択肢を作る。React には依存しない
import { BALANCE as B } from "../data/balance";
import { FACTION_BY_ID, FACTION_IDS, REGIONS, REGION_BY_ID } from "../data/scenario";
import { maxRecruit, maxShips, recruitCost, whyNot, type FactionAction } from "../engine/actions";
import { canLure, isSeaRoute, previewAttack } from "../engine/battle";
import { budget, foodMonths, ownedRegions, regionFood, totals } from "../engine/economy";
import { ranking } from "../engine/turn";
import type { Action, FactionId, GameState, LogEntry, Tactic } from "../engine/types";
import type { Slot } from "../save/save";

export type Menu =
  | { at: "main" | "attack" | "recruit" | "ships" | "farm" | "move" | "food" | "world" | "log" | "system" | "save" | "load" | "new" | "end" }
  | { at: "recruitN" | "shipsN"; region: string }
  | { at: "attackShips" | "moveShips"; from: string; to: string }
  | { at: "attackN" | "moveN"; from: string; to: string; ships: number }
  | { at: "confirm"; from: string; to: string; ships: number; soldiers: number };

export type Effect = { kind: "save" | "load"; slot: Slot } | { kind: "new" };
export interface Choice { label: string; detail?: string; to?: Menu; act?: Action; effect?: Effect }
export interface Screen { text: string[]; choices: Choice[]; /** 数字を入力したときの扱い */ amount?: (n: number) => Choice }
export type Slots = Record<string, number | null>; // 保存枠 → ターン

const MAIN: Menu = { at: "main" };
const BACK: Choice = { label: "戻る", to: MAIN };
const nm = (id: string) => REGION_BY_ID[id].name;
export const fmt = (n: number) => Math.round(n).toLocaleString("ja-JP");
const signed = (n: number) => (Math.round(n) >= 0 ? "+" : "−") + fmt(Math.abs(n));
export const dateOf = (t: number) => `${Math.floor((t - 1) / 12) + 1}年${((t - 1) % 12) + 1}月`;
const foodText = (g: GameState) => {
  const m = foodMonths(g, "player");
  return m === null ? "安定" : `約${m.toFixed(1)}か月分`;
};
const mine = (g: GameState) => ownedRegions(g, "player");
const near = (id: string) => [...REGION_BY_ID[id].land, ...REGION_BY_ID[id].sea];
const force = (g: GameState, id: string) => `兵${fmt(g.regions[id].soldiers)}${REGION_BY_ID[id].sea.length ? `、船${g.regions[id].ships}` : ""}`;

export const statusLine = (g: GameState) => `${dateOf(g.turn)}　行動 残り${g.actionsLeft}回\n金${fmt(g.factions.player.gold)}　食料${foodText(g)}　兵${fmt(totals(g, "player").soldiers)}　船${totals(g, "player").ships}`;

export interface Power {
  id: FactionId; name: string; alive: boolean; soldiers: number; ships: number; regions: number; morale: number;
  share: number; // 最も兵の多い国を1としたときの兵の割合
  versus: string; // 自国と比べた兵の数
  lands: { name: string; force: string }[];
}

/** 勢力の一覧。自国を先頭に、残りは兵の多い順、滅んだ国は最後 */
export function powers(g: GameState): Power[] {
  const all = FACTION_IDS.map((id) => ({ id, ...totals(g, id) }));
  const top = Math.max(1, ...all.map((x) => x.soldiers));
  const own = totals(g, "player").soldiers;
  const rank = (x: { id: FactionId; soldiers: number }) => (x.id === "player" ? Infinity : g.factions[x.id].alive ? x.soldiers : -1);
  return all.sort((a, b) => (rank(b) > rank(a) ? 1 : rank(b) < rank(a) ? -1 : 0)).map((x) => ({
    id: x.id, name: g.factions[x.id].name, alive: g.factions[x.id].alive, soldiers: x.soldiers, ships: x.ships, regions: x.regions,
    morale: g.factions[x.id].morale, share: x.soldiers / top,
    versus: x.id === "player" ? "あなた" : own > 0 ? `兵はあなたの${(x.soldiers / own).toFixed(1)}倍` : "",
    lands: ownedRegions(g, x.id).map((r) => ({ name: nm(r.id), force: force(g, r.id) })),
  }));
}

const HINTS = [
  "まずは「兵を集める」か「攻める」を選んでみましょう。1か月に2回まで行動できます。",
  "食料は毎月減ります。買い足しても行動回数は減りません。",
  "食料が黒字の米の国の土地を取ると、食料の悩みが軽くなります。",
  "今月から首都も攻撃できます。海賊に備え、海峡の都に船と兵を残しましょう。",
  "海賊は船が強い相手です。海峡への誘い込みが役に立ちます。",
];

/** 上限から、選びやすい4段階の数を作る（大きい順） */
function portions(max: number, unit: number): { n: number; word: string }[] {
  const out: { n: number; word: string }[] = [];
  for (const [rate, word] of [[1, "すべて"], [0.75, "4分の3"], [0.5, "半分"], [0.25, "4分の1"]] as const) {
    const n = rate === 1 ? max : Math.floor((max * rate) / unit) * unit;
    if (n > 0 && !out.some((x) => x.n === n)) out.push({ n, word });
  }
  return out;
}

function pairs(g: GameState, own: boolean) {
  return mine(g).flatMap((r) => near(r.id).filter((n) => (g.regions[n].owner === "player") === own).map((to) => ({ from: r.id, to })));
}
const marchMenu = (kind: "attack" | "move", from: string, to: string): Menu =>
  isSeaRoute(from, to) ? { at: `${kind}Ships`, from, to } : { at: `${kind}N`, from, to, ships: 0 };

const attackAct = (from: string, to: string, ships: number, soldiers: number, tactic: Tactic = "front"): FactionAction => ({ type: "attack", from, to, soldiers, ships, tactic });
const outlook = (g: GameState, from: string, to: string, ships: number, soldiers: number) =>
  previewAttack(g, { by: "player", from, to, ships, soldiers, tactic: "front" }).outlook;

export function screen(g: GameState, m: Menu, slots: Slots = {}): Screen {
  const gold = g.factions.player.gold;
  const b = budget(g, "player");
  if (g.result !== "playing" && !["world", "log", "system", "save", "load", "new"].includes(m.at)) return ended(g);

  switch (m.at) {
    case "main": {
      const choices: Choice[] = [];
      if (g.actionsLeft > 0) choices.push(
        { label: "攻める", detail: "隣の敵の土地を選ぶ", to: { at: "attack" } },
        { label: "兵を集める", detail: `100人につき${B.recruitCostPer100}金`, to: { at: "recruit" } },
        { label: "船を造る", detail: `1隻${B.shipCost}金`, to: { at: "ships" } },
        { label: "軍を動かす", detail: "自国の土地の間で移す", to: { at: "move" } },
        { label: "農地を広げる", detail: `${B.farmCost}金`, to: { at: "farm" } },
      );
      choices.push(
        { label: "食料を買う", detail: `1あたり${B.foodBuyPrice}金。行動回数は減らない`, to: { at: "food" } },
        { label: "情勢を見る", detail: "各国の特徴、城壁、道のつながり", to: { at: "world" } },
        { label: "翌月へ進む", detail: g.actionsLeft > 0 ? `行動があと${g.actionsLeft}回残っている` : "他国が動き、戦闘が行われる", to: g.actionsLeft > 0 ? { at: "end" } : undefined, act: g.actionsLeft > 0 ? undefined : { type: "endTurn" } },
        { label: "記録・保存・やり直し", to: { at: "system" } },
      );
      const text = [
        `${dateOf(g.turn)}。金は毎月${signed(b.gold)}、食料は毎月${signed(b.food)}。士気は${g.factions.player.morale}。`,
        ...g.orders.map((o) => `出撃中：${nm(o.from)}から${nm(o.to)}へ、兵${fmt(o.soldiers)}${o.ships ? `、船${o.ships}` : ""}`),
      ];
      const months = foodMonths(g, "player");
      if (months !== null && months < 3) text.push(`食料があと${foodText(g)}しかありません。`);
      if (g.actionsLeft === 0) text.push("今月の行動は使い切りました。翌月へ進めます。");
      else if (HINTS[g.turn - 1]) text.push(HINTS[g.turn - 1]);
      return { text, choices };
    }
    case "attack": {
      const all = pairs(g, false);
      const open = all.filter(({ from, to }) => g.regions[from].soldiers > 0 && !(isSeaRoute(from, to) && g.regions[from].ships === 0) && whyNot(g, "player", attackAct(from, to, isSeaRoute(from, to) ? 1 : 0, 1)) === null);
      const shut = all.filter((p) => !open.includes(p));
      return {
        text: ["どこを攻めますか？", ...shut.map(({ from, to }) => `${nm(to)}は、${nm(from)}からはまだ攻められません（${whyNot(g, "player", attackAct(from, to, isSeaRoute(from, to) ? 1 : 0, 1)) ?? "兵か船が足りません"}）。`)],
        choices: [...open.map(({ from, to }): Choice => ({ label: `${nm(to)}を攻める`, detail: `${nm(from)}から${isSeaRoute(from, to) ? "海路" : "陸路"}。相手は${g.factions[g.regions[to].owner].name}、${force(g, to)}、城壁${g.regions[to].wall}`, to: marchMenu("attack", from, to) })), BACK],
      };
    }
    case "attackShips":
      return {
        text: [`${nm(m.from)}から${nm(m.to)}へ、船を何隻出しますか？`, `手元に${g.regions[m.from].ships}隻、相手は${g.regions[m.to].ships}隻。1隻で兵${B.soldiersPerShip}人まで運べます。`, "出した分だけ、出発地の守りは薄くなります。"],
        choices: [...portions(g.regions[m.from].ships, 1).map(({ n, word }): Choice => ({ label: `${n}隻（${word}）`, detail: `兵を${fmt(Math.min(n * B.soldiersPerShip, g.regions[m.from].soldiers))}人まで運べる`, to: { ...m, at: "attackN", ships: n } })), { label: "戻る", to: { at: "attack" } }],
        amount: (n) => ({ label: `${n}隻`, to: { ...m, at: "attackN", ships: n } }),
      };
    case "attackN": {
      const have = g.regions[m.from].soldiers;
      const max = isSeaRoute(m.from, m.to) ? Math.min(have, m.ships * B.soldiersPerShip) : have;
      return {
        text: [`${nm(m.to)}へ、兵を何人出しますか？`, `${nm(m.from)}には${fmt(have)}人います。相手は${fmt(g.regions[m.to].soldiers)}人、城壁${g.regions[m.to].wall}。`],
        choices: [...portions(max, 10).map(({ n, word }): Choice => ({ label: `${fmt(n)}人（${word}）`, detail: `見込みは${outlook(g, m.from, m.to, m.ships, n)}。${nm(m.from)}に${fmt(have - n)}人残る`, to: { ...m, at: "confirm", soldiers: n } })), { label: "戻る", to: marchMenu("attack", m.from, m.to).at === "attackShips" ? { at: "attackShips", from: m.from, to: m.to } : { at: "attack" } }],
        amount: (n) => ({ label: `${fmt(n)}人`, to: { ...m, at: "confirm", soldiers: n } }),
      };
    }
    case "confirm": {
      const act = attackAct(m.from, m.to, m.ships, m.soldiers);
      const back: Choice = { label: "やめる", to: { at: "attack" } };
      const error = whyNot(g, "player", act);
      if (error) return { text: [`この攻撃はできません。${error}。`], choices: [back] };
      const lure = isSeaRoute(m.from, m.to) && canLure(m.from, g.regions[m.to]);
      const line = (tactic: Tactic) => {
        const p = previewAttack(g, { by: "player", from: m.from, to: m.to, ships: m.ships, soldiers: m.soldiers, tactic });
        const s = p.sea ? `海戦${fmt(p.sea.attack)}対${fmt(p.sea.defense)}、` : "";
        return { p, detail: `見込みは${p.outlook}。戦力は${s}陸戦${fmt(p.land.attack)}対${fmt(p.land.defense)}。予想損害は${p.sea ? `船${p.sea.expectedLoss}隻、` : ""}兵${fmt(p.land.expectedLoss)}人` };
      };
      const front = line("front");
      return {
        text: [`${nm(m.from)}から${nm(m.to)}へ、兵${fmt(m.soldiers)}人${m.ships ? `と船${m.ships}隻` : ""}で攻めます。`, `有利な点：${front.p.good.join("、") || "なし"}`, `不利な点：${front.p.bad.join("、") || "なし"}`, "運により、戦力は1割ほど上下します。宣言すると取り消せません。戦闘は翌月へ進むときに行われます。"],
        choices: [{ label: "正面から攻める", detail: front.detail, act }, ...(lure ? [{ label: "海峡へ誘い込んで攻める", detail: line("lure").detail, act: attackAct(m.from, m.to, m.ships, m.soldiers, "lure") }] : []), back],
      };
    }
    case "recruit":
      return { text: ["どこで兵を集めますか？", `金は${fmt(gold)}。集めた分だけ人口が減り、食料と維持費がかかります。`], choices: [...mine(g).filter((r) => maxRecruit(g, r.id) > 0).map((r): Choice => ({ label: nm(r.id), detail: `今は${force(g, r.id)}。最大${fmt(maxRecruit(g, r.id))}人`, to: { at: "recruitN", region: r.id } })), BACK] };
    case "recruitN": {
      const one = (n: number, word?: string): Choice => ({ label: `${fmt(n)}人集める${word ? `（${word}）` : ""}`, detail: `${fmt(recruitCost(n))}金。維持費は毎月+${(n / B.soldiersPerGoldUpkeep).toFixed(0)}金`, act: { type: "recruit", region: m.region, amount: n } });
      return { text: [`${nm(m.region)}で何人集めますか？ 最大${fmt(maxRecruit(g, m.region))}人です。`], choices: [...portions(maxRecruit(g, m.region), 10).map((x) => one(x.n, x.word)), { label: "戻る", to: { at: "recruit" } }], amount: (n) => one(n) };
    }
    case "ships":
      return { text: ["どこで船を造りますか？", `金は${fmt(gold)}。1回に${B.shipsPerAction}隻まで造れます。`], choices: [...mine(g).filter((r) => maxShips(g, r.id) > 0).map((r): Choice => ({ label: nm(r.id), detail: `今は船${r.ships}隻`, to: { at: "shipsN", region: r.id } })), BACK] };
    case "shipsN": {
      const one = (n: number): Choice => ({ label: `${n}隻造る`, detail: `${n * B.shipCost}金。維持費は毎月+${n * B.shipUpkeep}金`, act: { type: "buildShips", region: m.region, amount: n } });
      return { text: [`${nm(m.region)}で何隻造りますか？`], choices: [...Array.from({ length: maxShips(g, m.region) }, (_, i) => one(i + 1)), { label: "戻る", to: { at: "ships" } }], amount: one };
    }
    case "farm":
      return { text: ["どこの農地を広げますか？", `費用は${B.farmCost}金。その土地の食料が増えます。1つの土地で合計+${B.farmMax * 100}%までです。`], choices: [...mine(g).filter((r) => whyNot(g, "player", { type: "farm", region: r.id }) === null).map((r): Choice => ({ label: nm(r.id), detail: `食料は毎月${fmt(regionFood(r))}。広げると+${fmt(REGION_BY_ID[r.id].food * B.farmStep)}`, act: { type: "farm", region: r.id } })), BACK] };
    case "move": {
      const list = pairs(g, true).filter(({ from, to }) => g.regions[from].soldiers > 0 || (isSeaRoute(from, to) && g.regions[from].ships > 0));
      return { text: [list.length ? "どこからどこへ動かしますか？" : "動かせる先がありません。隣り合う自国の土地が2つ必要です。"], choices: [...list.map(({ from, to }): Choice => ({ label: `${nm(from)}から${nm(to)}へ`, detail: `${nm(from)}は${force(g, from)}。${nm(to)}は${force(g, to)}`, to: marchMenu("move", from, to) })), BACK] };
    }
    case "moveShips":
      return {
        text: [`${nm(m.from)}から${nm(m.to)}へ、船を何隻移しますか？`, "船を移さなくても、両方の港にある船で兵を運べます。"],
        choices: [{ label: "船は移さない", to: { ...m, at: "moveN", ships: 0 } }, ...portions(g.regions[m.from].ships, 1).map(({ n, word }): Choice => ({ label: `${n}隻（${word}）`, to: { ...m, at: "moveN", ships: n } })), { label: "戻る", to: { at: "move" } }],
        amount: (n) => ({ label: `${n}隻`, to: { ...m, at: "moveN", ships: n } }),
      };
    case "moveN": {
      const have = g.regions[m.from].soldiers;
      const max = isSeaRoute(m.from, m.to) ? Math.min(have, (g.regions[m.from].ships + g.regions[m.to].ships) * B.soldiersPerShip) : have;
      const one = (n: number, word?: string): Choice => ({ label: n ? `${fmt(n)}人移す${word ? `（${word}）` : ""}` : "兵は移さず、船だけ動かす", detail: `${nm(m.from)}に${fmt(have - n)}人残る`, act: { type: "move", from: m.from, to: m.to, ships: m.ships, soldiers: n } });
      return { text: [`${nm(m.to)}へ、兵を何人移しますか？`], choices: [...portions(max, 10).map((x) => one(x.n, x.word)), ...(m.ships ? [one(0)] : []), { label: "戻る", to: { at: "move" } }], amount: (n) => one(n) };
    }
    case "food": {
      const max = Math.floor(gold / B.foodBuyPrice);
      const need = Math.max(0, Math.ceil(-b.food));
      const one = (n: number, word?: string): Choice => ({ label: `${fmt(n)}買う${word ? `（${word}）` : ""}`, detail: `${fmt(n * B.foodBuyPrice)}金`, act: { type: "buyFood", amount: n } });
      const list = need > 0 ? [1, 2, 3].map((k) => ({ n: need * k, word: `不足${k}か月分` })).filter((x) => x.n < max) : [];
      return { text: [`食料の在庫は${fmt(g.factions.player.food)}、残りは${foodText(g)}。毎月の生産は${fmt(b.foodIn)}、消費は${fmt(b.foodOut)}です。`, `金は${fmt(gold)}。どれだけ買いますか？ 数字を入力しても買えます。`], choices: [...list.map((x) => one(x.n, x.word)), ...(max > 0 ? [one(max, "買えるだけ")] : []), BACK], amount: (n) => one(n) };
    }
    case "end":
      return { text: [`行動があと${g.actionsLeft}回残っています。このまま翌月へ進みますか？`], choices: [{ label: "翌月へ進む", act: { type: "endTurn" } }, BACK] };
    case "world":
      return {
        text: powers(g).filter((p) => p.alive).flatMap((p) => [`■${p.name}：${FACTION_BY_ID[p.id].trait}。士気${p.morale}`,
          ...ownedRegions(g, p.id).map((r) => {
            const d = REGION_BY_ID[r.id];
            const roads = [d.land.length ? `陸は${d.land.map(nm).join("と")}` : "", d.sea.length ? `海は${d.sea.map(nm).join("と")}` : ""].filter(Boolean).join("、");
            return `　${d.name}：城壁${r.wall}、食料${fmt(regionFood(r))}、金${d.gold}。${roads}に続く`;
          })]).concat("ほかの3国をすべて倒すと勝利、海峡の都を失うと敗北です。"),
        choices: [BACK],
      };
    case "system":
      return { text: ["毎月、自動でも保存しています。保存先はこの端末のブラウザです。"], choices: [{ label: "これまでの記録を読む", to: { at: "log" } }, ...(g.result === "playing" ? [{ label: "保存する", to: { at: "save" } } as Choice] : []), { label: "保存を読み込む", to: { at: "load" } }, { label: "最初からやり直す", to: { at: "new" } }, BACK] };
    case "log": {
      const list = g.log.filter((l) => l.kind !== "economy" && (l.kind !== "action" || l.faction === "player")).slice(-40);
      return { text: list.length ? list.map((l) => `${dateOf(l.turn)}　${l.text}`) : ["まだ記録はありません。"], choices: [BACK] };
    }
    case "save":
    case "load": {
      const saving = m.at === "save";
      const list = (["1", "2", "3"] as Slot[]).filter((s) => saving || slots[s] != null);
      return { text: [saving ? "どの枠に保存しますか？ 中身がある枠は上書きされます。" : list.length ? "どれを読み込みますか？ 今の対局は置き換わります。" : "保存した対局はありません。"], choices: [...list.map((slot): Choice => ({ label: `枠${slot}${saving ? "に保存する" : "を読み込む"}`, detail: slots[slot] != null ? dateOf(slots[slot]!) : "空き", effect: { kind: saving ? "save" : "load", slot } })), { label: "戻る", to: { at: "system" } }] };
    }
    case "new":
      return { text: ["今の対局を終えて、最初から始めますか？"], choices: [{ label: "最初から始める", effect: { kind: "new" } }, { label: "戻る", to: { at: "system" } }] };
  }
}

function ended(g: GameState): Screen {
  const title = { won: "海峡を統一した。あなたの勝利です。", lost: "海峡の都は落ちた。あなたの敗北です。", timeup: "決着はつかなかった。", playing: "" }[g.result];
  return {
    text: [title, `${dateOf(g.turn)}、${g.turn}か月目で終わりました。`, ...ranking(g).map((r, i) => `${i + 1}位　${g.factions[r.id].name}：領地${r.regions}、人口${fmt(r.population)}`)],
    choices: [{ label: "最初から始める", effect: { kind: "new" } }, { label: "これまでの記録を読む", to: { at: "log" } }, { label: "保存を読み込む", to: { at: "load" } }],
  };
}

/** 翌月へ進んだときの月報 */
export function report(g: GameState, logs: LogEntry[]): string[] {
  const text = ["―― この月の出来事 ――"];
  for (const x of g.battles) {
    const unit = x.type === "sea" ? "隻" : "人";
    const who = (id: typeof x.attacker) => g.factions[id].name;
    text.push(`【${nm(x.region)}の${x.type === "sea" ? "海戦" : "陸戦"}】${who(x.attacker)}が${who(x.defender)}を攻め、${who(x.attackerWon ? x.attacker : x.defender)}が勝った。戦力${fmt(x.attackPower)}対${fmt(x.defensePower)}、損害は攻撃側${fmt(x.attackerLoss)}${unit}、守備側${fmt(x.defenderLoss)}${unit}。`);
    if (x.factors.length) text.push(`　決め手：${x.factors.join("、")}`);
  }
  for (const l of logs) if (l.kind !== "economy" && !(l.kind === "action" && l.text.includes("食料"))) text.push(l.text);
  const money = logs.find((l) => l.kind === "economy");
  if (money) text.push(`収支：${money.text}`);
  return text;
}

const VERBS: [RegExp, Menu["at"]][] = [
  [/攻|襲|奪/, "attack"], [/食料|食べ物/, "food"], [/徴兵|集|募/, "recruit"], [/造|作/, "ships"], [/農/, "farm"],
  [/移|動か/, "move"], [/情勢|国力|地図/, "world"], [/翌月|次の月|ターン|進む/, "end"], [/記録/, "log"], [/保存|セーブ/, "save"], [/読み込|ロード/, "load"], [/やり直/, "new"],
];

/** 入力された文を選択肢に直す。分からなければ null */
export function interpret(g: GameState, m: Menu, raw: string, slots: Slots = {}): Choice | null {
  const text = raw.normalize("NFKC").replace(/[\s,、。]/g, "");
  if (!text) return null;
  const now = screen(g, m, slots);
  if (/^\d+$/.test(text)) {
    const n = Number(text);
    if (n >= 1 && n <= now.choices.length) return now.choices[n - 1];
    return now.amount?.(n) ?? null;
  }
  const exact = now.choices.find((c) => c.label.replace(/[\s,、]/g, "") === text);
  if (exact) return exact;
  if (/^(戻る|もどる|やめる)$/.test(text)) return now.choices.find((c) => /^(戻る|やめる)$/.test(c.label)) ?? BACK;
  if (g.result !== "playing") return null;

  // 「東の港を600人で攻撃」「兵を100人集める」のような文
  const places = REGIONS.filter((r) => text.includes(r.name)).sort((a, b) => text.indexOf(a.name) - text.indexOf(b.name)).map((r) => r.id);
  const num = (unit: string) => { const x = text.match(new RegExp(`(\\d+)${unit}`)); return x ? Number(x[1]) : null; };
  const men = num("人");
  const ships = num("隻");
  const verb = VERBS.find(([re]) => re.test(text))?.[1];
  if (!verb) return now.choices.find((c) => c.label.includes(text)) ?? null;
  const go = (to: Menu): Choice => ({ label: raw.trim(), to });
  const actionUsed = ["attack", "recruit", "ships", "farm", "move"].includes(verb);
  if (actionUsed && g.actionsLeft === 0) return go(MAIN);
  if (verb === "end") return g.actionsLeft === 0 ? { label: raw.trim(), act: { type: "endTurn" } } : go({ at: "end" });

  if (verb === "attack" || verb === "move") {
    const all = pairs(g, verb === "move").filter((p) => places.includes(p.to) && (places.length < 2 || places.includes(p.from)));
    // 「AからBへ」なら出発地は先に書かれたほう
    const list = all.filter((p) => places.length < 2 || places.indexOf(p.from) < places.indexOf(p.to) || !all.some((q) => q.from === p.to));
    if (list.length !== 1) return go({ at: verb });
    const { from, to } = list[0];
    const sea = isSeaRoute(from, to);
    if (verb === "attack" && whyNot(g, "player", attackAct(from, to, sea ? 1 : 0, 1))) return go({ at: "attack" });
    if (men === null) return go(marchMenu(verb, from, to));
    const fleet = !sea ? 0 : ships ?? (verb === "attack" ? g.regions[from].ships : 0);
    return verb === "attack" ? go({ at: "confirm", from, to, ships: fleet, soldiers: men })
      : { label: raw.trim(), act: { type: "move", from, to, ships: fleet, soldiers: men } };
  }
  if (verb === "food") {
    const n = num("");
    return n === null ? go({ at: "food" }) : { label: raw.trim(), act: { type: "buyFood", amount: n } };
  }
  if (verb === "recruit" || verb === "ships" || verb === "farm") {
    const can = mine(g).filter((r) => verb !== "ships" || REGION_BY_ID[r.id].sea.length > 0).map((r) => r.id);
    const region = places.find((p) => can.includes(p)) ?? (places.length === 0 && can.length === 1 ? can[0] : null);
    if (!region) return go({ at: verb });
    if (verb === "farm") return { label: raw.trim(), act: { type: "farm", region } };
    const n = verb === "recruit" ? men : ships;
    if (n === null) return go({ at: verb === "recruit" ? "recruitN" : "shipsN", region });
    return { label: raw.trim(), act: { type: verb === "recruit" ? "recruit" : "buildShips", region, amount: n } };
  }
  return go({ at: verb } as Menu);
}
