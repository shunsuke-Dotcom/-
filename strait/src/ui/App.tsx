import { useEffect, useReducer, useState } from "react";
import { BALANCE as B } from "../data/balance";
import { FACTION_IDS, REGION_BY_ID } from "../data/scenario";
import { budget, foodMonths, totals } from "../engine/economy";
import { newGame, ranking, step } from "../engine/turn";
import type { Action, GameState, LogEntry } from "../engine/types";
import { load, save, type Slot } from "../save/save";
import { dateOf, fmt, LOOK, signed } from "./look";
import { MapView } from "./MapView";
import { Bar, RegionSheet } from "./RegionSheet";
import { Amount, Sheet } from "./Sheet";

type Panel = null | "report" | "nations" | "log" | "settings" | "food" | "endTurn" | "ended" | { region: string };
interface View { game: GameState; panel: Panel; message: string; report: LogEntry[] }
type Msg = { type: "play"; action: Action } | { type: "open"; panel: Panel } | { type: "replace"; game: GameState; message: string } | { type: "say"; message: string };

const HINTS = [
  "地図の「海峡の都」を押すと、徴兵や攻撃ができます。1か月に2回まで行動できます。",
  "食料は毎月減ります。上の「食料」を押すと買い足せます。行動回数は使いません。",
  "食料が黒字の米の国の土地を取ると、食料の悩みが軽くなります。",
  "今月から首都も攻撃できます。海賊に攻められないよう、海峡に船と兵を残しましょう。",
  "海賊は船が強い相手です。海峡への「誘い込み」が役に立ちます。",
];

// 乱数の種だけは、新しく始めるときに時刻から作る（以後はエンジンの乱数を使う）
const start = () => newGame(Date.now() % 2147483647);

function reducer(v: View, m: Msg): View {
  switch (m.type) {
    case "open": return { ...v, panel: m.panel, message: "" };
    case "say": return { ...v, message: m.message };
    case "replace": return { game: m.game, panel: m.game.result === "playing" ? null : "ended", message: m.message, report: [] };
    case "play": {
      const r = step(v.game, m.action);
      if (r.error) return { ...v, message: r.error };
      if (m.action.type === "endTurn") return { game: r.state, panel: "report", message: "", report: r.logs };
      return { ...v, game: r.state, panel: null, message: r.logs.map((l) => l.text).join("") };
    }
  }
}

export function App() {
  const [v, send] = useReducer(reducer, null, (): View => {
    const game = load("auto") ?? start();
    return { game, panel: game.result === "playing" ? null : "ended", message: "", report: [] };
  });
  const { game, panel } = v;
  useEffect(() => { save("auto", game); }, [game]);

  const me = game.factions.player;
  const t = totals(game, "player");
  const b = budget(game, "player");
  const months = foodMonths(game, "player");
  const open = (p: Panel) => () => send({ type: "open", panel: p });
  const close = open(null);
  const over = game.result !== "playing";
  const endTurn = () => send({ type: "play", action: { type: "endTurn" } });

  return (
    <div className="app">
      <header className="top">
        <div className="title"><h1>海峡の小国</h1><span>{dateOf(game.turn)}</span><b>残り行動 {game.actionsLeft}/{B.actionsPerTurn}</b></div>
        <dl>
          <div><dt>金</dt><dd>{fmt(me.gold)}<small>{signed(b.gold)}/月</small></dd></div>
          <button className={months !== null && months < 3 ? "low" : ""} onClick={open("food")} disabled={over}><span>食料{months !== null && months < 3 ? "（不足）" : ""}</span><strong>{months === null ? "安定" : `約${months.toFixed(1)}か月`}<small>{fmt(me.food)}・買う</small></strong></button>
          <div><dt>兵士</dt><dd>{fmt(t.soldiers)}<small>士気 {me.morale}</small></dd></div>
          <div><dt>船</dt><dd>{t.ships}<small>領地 {t.regions}</small></dd></div>
        </dl>
      </header>

      <main><MapView game={game} selected={typeof panel === "object" && panel ? panel.region : null} onSelect={(region) => send({ type: "open", panel: { region } })} /></main>

      <p className="message" role="status">{v.message || (over ? "この対局は終わりました。設定から新しく始められます。" : HINTS[game.turn - 1] ?? `実線は陸路、点線は海路です。${game.orders.length ? "赤い矢印は宣言した攻撃です。" : "地域を押して命令します。"}`)}</p>

      <nav>
        <button onClick={open("nations")}>国力</button>
        <button onClick={open("log")}>記録</button>
        <button onClick={open("settings")}>設定</button>
        <button className="end" disabled={over} onClick={game.actionsLeft > 0 ? open("endTurn") : endTurn}>ターン終了</button>
      </nav>

      {typeof panel === "object" && panel && <RegionSheet key={panel.region} game={game} id={panel.region} onClose={close} onSelect={(region) => send({ type: "open", panel: { region } })} onDo={(action) => send({ type: "play", action })} />}
      {panel === "food" && <Food game={game} onClose={close} onBuy={(amount) => send({ type: "play", action: { type: "buyFood", amount } })} />}
      {panel === "endTurn" && (
        <Sheet title="ターンを終える" onClose={close}>
          <p>行動があと{game.actionsLeft}回残っています。このまま翌月へ進みますか？</p>
          <div className="row"><button className="quiet" onClick={close}>戻る</button><button className="main" onClick={endTurn}>翌月へ進む</button></div>
        </Sheet>
      )}
      {panel === "report" && <Report game={game} logs={v.report} onClose={over ? open("ended") : close} />}
      {panel === "ended" && <Ended game={game} onClose={close} onNew={() => send({ type: "replace", game: start(), message: "" })} />}
      {panel === "nations" && (
        <Sheet title="国力" onClose={close}>
          <table><thead><tr><th>国</th><th>領地</th><th>兵士</th><th>船</th><th>士気</th></tr></thead>
            <tbody>{FACTION_IDS.map((id) => { const x = totals(game, id); return (
              <tr key={id}><th><i className="mark" style={{ background: LOOK[id].color, color: LOOK[id].ink }}>{LOOK[id].mark}</i>{game.factions[id].name}{game.factions[id].alive ? "" : "（滅亡）"}</th><td>{x.regions}</td><td>{fmt(x.soldiers)}</td><td>{x.ships}</td><td>{game.factions[id].morale}</td></tr>); })}</tbody></table>
          <p>勝利の条件は、ほかの3国をすべて倒すこと。海峡の都を失うと敗北です。{B.maxTurns}か月で決着がつかなければ、領地の数で順位を決めます。</p>
        </Sheet>
      )}
      {panel === "log" && <Sheet title="記録" onClose={close}><Log logs={game.log} /></Sheet>}
      {panel === "settings" && <Settings game={game} onClose={close} onReplace={(g, message) => send({ type: "replace", game: g, message })} />}
    </div>
  );
}

function Food({ game, onClose, onBuy }: { game: GameState; onClose: () => void; onBuy: (n: number) => void }) {
  const b = budget(game, "player");
  const max = Math.floor(game.factions.player.gold / B.foodBuyPrice);
  const [n, setN] = useState(Math.min(max, Math.max(0, Math.ceil(-b.food))));
  return (
    <Sheet title="食料" onClose={onClose}>
      <p>毎月の生産は{fmt(b.foodIn)}、消費は{fmt(b.foodOut)}です。尽きると士気が下がり、兵が脱走します。</p>
      <Amount id="food" label="買う食料" unit="" step={10} max={max} value={n} onChange={setN} />
      <p>費用は{fmt(n * B.foodBuyPrice)}金。行動回数は使いません。</p>
      <div className="row"><button className="main" disabled={n < 1} onClick={() => onBuy(n)}>食料を買う</button></div>
    </Sheet>
  );
}

function Report({ game, logs, onClose }: { game: GameState; logs: LogEntry[]; onClose: () => void }) {
  const others = logs.filter((l) => l.kind !== "battle" && !(l.kind === "action" && l.text.includes("食料")));
  return (
    <Sheet title={`${dateOf(game.turn)}の月報`} onClose={onClose}>
      {game.battles.map((x, i) => (
        <section className="battle" key={i}>
          <h3>{REGION_BY_ID[x.region].name}の{x.type === "sea" ? "海戦" : "陸戦"}：{game.factions[x.attackerWon ? x.attacker : x.defender].name}の勝ち</h3>
          <p>攻撃側は{game.factions[x.attacker].name}、守備側は{game.factions[x.defender].name}。</p>
          <Bar label="戦力" a={x.attackPower} d={x.defensePower} />
          <p>損害：攻撃側{fmt(x.attackerLoss)}、守備側{fmt(x.defenderLoss)}（{x.type === "sea" ? "隻" : "人"}）</p>
          <ol>{x.factors.map((f) => <li key={f}>{f}</li>)}</ol>
        </section>
      ))}
      <h3>各国の動き</h3>
      <ul className="log">{logs.filter((l) => l.kind === "battle").concat(others).map((l, i) => <li key={i} className={l.kind}>{l.text}</li>)}</ul>
      <div className="row"><button className="main" onClick={onClose}>{game.result === "playing" ? "次の月を始める" : "結果を見る"}</button></div>
    </Sheet>
  );
}

function Log({ logs }: { logs: LogEntry[] }) {
  const shown = logs.filter((l) => l.kind !== "economy" && (l.kind !== "action" || l.faction === "player")).slice(-150).reverse();
  return shown.length ? <ul className="log">{shown.map((l, i) => <li key={i} className={l.kind}><small>{dateOf(l.turn)}</small>{l.text}</li>)}</ul> : <p>まだ記録はありません。</p>;
}

function Ended({ game, onClose, onNew }: { game: GameState; onClose: () => void; onNew: () => void }) {
  const title = { won: "海峡を統一した", lost: "海峡の都は落ちた", timeup: "決着はつかなかった", playing: "" }[game.result];
  return (
    <Sheet title={title} onClose={onClose}>
      <p>{dateOf(game.turn)}、{game.turn}か月目で終わりました。</p>
      <ol>{ranking(game).map((r) => <li key={r.id}>{game.factions[r.id].name}：領地{r.regions}、人口{fmt(r.population)}</li>)}</ol>
      <h3>主な出来事</h3>
      <Log logs={game.log.filter((l) => l.kind === "battle" || l.kind === "result")} />
      <div className="row"><button className="quiet" onClick={onClose}>地図を見る</button><button className="main" onClick={onNew}>新しく始める</button></div>
    </Sheet>
  );
}

function Settings({ game, onClose, onReplace }: { game: GameState; onClose: () => void; onReplace: (g: GameState, message: string) => void }) {
  const [ask, setAsk] = useState<null | { text: string; verb: string; run: () => void }>(null);
  const [note, setNote] = useState("");
  const slots: Slot[] = ["1", "2", "3"];
  if (ask) return (
    <Sheet title="確認" onClose={onClose}><p>{ask.text}</p>
      <div className="row"><button className="quiet" onClick={() => setAsk(null)}>戻る</button><button className="main danger" onClick={() => { ask.run(); setAsk(null); }}>{ask.verb}</button></div>
    </Sheet>
  );
  return (
    <Sheet title="設定" onClose={onClose}>
      <h3>保存枠</h3>
      <p>毎月、自動でも保存しています。保存先はこの端末のブラウザです。</p>
      {slots.map((slot) => {
        const old = load(slot);
        const write = () => setNote(save(slot, game) ? `枠${slot}に保存しました。` : "保存できませんでした。ブラウザの保存機能が使えない状態です。");
        return (
          <div className="slot" key={slot}><span>枠{slot}：{old ? dateOf(old.turn) : "空き"}</span>
            <button onClick={() => (old ? setAsk({ text: `枠${slot}（${dateOf(old.turn)}）に上書きしますか？`, verb: "上書きする", run: write }) : write())}>保存</button>
            <button disabled={!old} onClick={() => old && setAsk({ text: `枠${slot}（${dateOf(old.turn)}）を読み込みますか？今の対局は置き換わります。`, verb: "読み込む", run: () => onReplace(old, `枠${slot}を読み込みました。`) })}>読み込み</button>
          </div>
        );
      })}
      {note && <p role="status">{note}</p>}
      <h3>新しい対局</h3>
      <div className="row"><button className="main danger" onClick={() => setAsk({ text: "今の対局を終えて、最初から始めますか？", verb: "最初から始める", run: () => onReplace(start(), "新しい対局を始めました。") })}>最初から始める</button></div>
    </Sheet>
  );
}
