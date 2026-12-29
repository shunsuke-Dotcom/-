import { useEffect, useLayoutEffect, useReducer, useRef, useState, type FormEvent } from "react";
import { newGame, step } from "../engine/turn";
import type { GameState } from "../engine/types";
import { load, save, type Slot } from "../save/save";
import { FACTIONS } from "../data/scenario";
import { fmt, interpret, powers, report, screen, statusLine, type Choice, type Menu, type Slots } from "./story";

interface Entry { id: number; said: string | null; text: string[] }
interface View { game: GameState; menu: Menu; entries: Entry[]; slots: Slots }
type Msg =
  | { type: "choose"; choice: Choice }
  | { type: "unknown"; said: string }
  | { type: "replace"; said: string; game: GameState; note: string }
  | { type: "saved"; said: string; slots: Slots; note: string };

const MAIN: Menu = { at: "main" };
// 乱数の種だけは、新しく始めるときに時刻から作る（以後はエンジンの乱数を使う）
const start = () => newGame(Date.now() % 2147483647);
const readSlots = (): Slots => Object.fromEntries((["1", "2", "3"] as Slot[]).map((s) => [s, load(s)?.turn ?? null]));

/** 新しい場面の文章を足す。古い文章は30場面ぶんだけ残す */
function show(v: View, said: string | null, before: string[], game: GameState, menu: Menu, slots = v.slots): View {
  const id = (v.entries.at(-1)?.id ?? 0) + 1;
  return { game, menu, slots, entries: [...v.entries, { id, said, text: [...before, ...screen(game, menu, slots).text] }].slice(-30) };
}

function reducer(v: View, m: Msg): View {
  switch (m.type) {
    case "unknown":
      return show(v, m.said, ["うまく読み取れませんでした。番号か、「東の港を600人で攻める」のような文で入力してください。"], v.game, v.menu);
    case "replace": return show(v, m.said, [m.note], m.game, MAIN);
    case "saved": return show(v, m.said, [m.note], v.game, MAIN, m.slots);
    case "choose": {
      const { label, act, to } = m.choice;
      if (!act) return show(v, label, [], v.game, to ?? MAIN);
      const r = step(v.game, act);
      if (r.error) return show(v, label, [`できませんでした。${r.error}。`], v.game, v.menu);
      return show(v, label, act.type === "endTurn" ? report(r.state, r.logs) : r.logs.map((l) => l.text), r.state, MAIN);
    }
  }
}

const NAMES = new RegExp(`(${FACTIONS.map((f) => f.name).join("|")})`);
/** 文章の中の国名に、国ごとの色を付ける */
function Rich({ text }: { text: string }) {
  return text.split(NAMES).map((part, i) => {
    const f = FACTIONS.find((x) => x.name === part);
    return f ? <strong key={i} className={f.id}>{part}</strong> : part;
  });
}

function Powers({ game }: { game: GameState }) {
  return (
    <ul className="powers" aria-label="勢力">
      {powers(game).map((p) => (
        <li key={p.id} className={p.id}>
          <div><strong>{p.name}</strong>{p.alive ? <><b>兵{fmt(p.soldiers)}</b><b>船{p.ships}</b></> : <b>滅亡</b>}</div>
          {p.alive && <>
            <i style={{ width: `${Math.max(1, p.share * 100)}%` }} />
            <p>{p.versus}・領地{p.regions}</p>
            {p.lands.map((l) => <p key={l.name} className="land"><span>{l.name}</span><span>{l.force}</span></p>)}
          </>}
        </li>
      ))}
    </ul>
  );
}

export function App() {
  const [v, send] = useReducer(reducer, null, (): View => {
    const old = load("auto");
    const game = old ?? start();
    const hello = old ? ["前回の続きから始めます。"] : ["あなたは海峡の小国の主。北東には米の国、海には2つの海賊がいる。3国をすべて倒せば勝ち、海峡の都を失えば負け。", "番号の付いた選択肢を押すか、下の欄に文字で命令してください。"];
    return show({ game, menu: MAIN, entries: [], slots: readSlots() }, null, hello, game, MAIN);
  });
  const { game, menu, entries, slots } = v;
  const [draft, setDraft] = useState("");
  const latest = useRef<HTMLElement>(null);
  useEffect(() => { save("auto", game); }, [game]);
  const last = entries.at(-1)!;
  useLayoutEffect(() => { if (last.id > 1) latest.current?.scrollIntoView({ block: "start" }); }, [last.id]);

  const pick = (c: Choice) => {
    const e = c.effect;
    if (!e) return send({ type: "choose", choice: c });
    if (e.kind === "new") return send({ type: "replace", said: c.label, game: start(), note: "新しい対局を始めました。" });
    if (e.kind === "save") {
      const ok = save(e.slot, game);
      return send({ type: "saved", said: c.label, slots: readSlots(), note: ok ? `枠${e.slot}に保存しました。` : "保存できませんでした。ブラウザの保存機能が使えない状態です。" });
    }
    const old = load(e.slot);
    if (old) send({ type: "replace", said: c.label, game: old, note: `枠${e.slot}を読み込みました。` });
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const said = draft.trim();
    if (!said) return;
    setDraft("");
    const c = interpret(game, menu, said, slots);
    if (c) pick(c);
    else send({ type: "unknown", said });
  };

  return (
    <div className="app">
      <header><h1>海峡の小国</h1><p>{statusLine(game)}</p></header>
      <main>
        <div role="log" aria-live="polite">
          {entries.map((x) => (
            <section key={x.id} ref={x.id === last.id ? latest : undefined} className={x.id === last.id ? "now" : ""}>
              {x.said && <p className="said">＞ {x.said}</p>}
              {x.text.map((t, i) => <p key={i}><Rich text={t} /></p>)}
            </section>
          ))}
        </div>
        {(menu.at === "main" || menu.at === "world") && <Powers game={game} />}
        <ol className="choices" key={last.id}>
          {screen(game, menu, slots).choices.map((c, i) => (
            <li key={i}><button onClick={() => pick(c)}><b>{i + 1}</b><span>{c.label}{c.detail && <small><Rich text={c.detail} /></small>}</span></button></li>
          ))}
        </ol>
      </main>
      <form onSubmit={submit}>
        <input id="command" aria-label="命令を入力" placeholder="番号か文で命令" autoComplete="off" enterKeyHint="send" value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button disabled={!draft.trim()}>送る</button>
      </form>
    </div>
  );
}
