import { useState } from "react";
import { BALANCE as B } from "../data/balance";
import { FACTION_BY_ID, REGION_BY_ID } from "../data/scenario";
import { maxRecruit, maxShips, recruitCost, whyNot, type FactionAction } from "../engine/actions";
import { canLure, isSeaRoute, previewAttack } from "../engine/battle";
import { regionFood } from "../engine/economy";
import type { GameState, Tactic } from "../engine/types";
import { fmt, LOOK } from "./look";
import { Amount, Sheet } from "./Sheet";

type Do = (a: FactionAction) => void;
type Mode = "menu" | "recruit" | "ships" | "farm" | { march: string };
const TERRAIN = { strait: "海峡", plain: "平地", island: "島" };

export function RegionSheet({ game, id, onDo, onSelect, onClose }: { game: GameState; id: string; onDo: Do; onSelect: (id: string) => void; onClose: () => void }) {
  const [mode, setMode] = useState<Mode>("menu");
  const r = game.regions[id];
  const d = REGION_BY_ID[id];
  const near = [...d.land, ...d.sea];
  const mine = r.owner === "player";
  const back = <button className="quiet" onClick={() => setMode("menu")}>戻る</button>;

  if (typeof mode === "object") return <March key={mode.march} game={game} from={id} to={mode.march} onDo={onDo} onBack={() => setMode("menu")} onClose={onClose} />;

  return (
    <Sheet title={d.name} onClose={onClose}>
      <p className="owner"><i style={{ background: LOOK[r.owner].color, color: LOOK[r.owner].ink }}>{LOOK[r.owner].mark}</i>{game.factions[r.owner].name}　{FACTION_BY_ID[r.owner].trait}</p>
      <dl className="facts">
        <div><dt>兵士</dt><dd>{fmt(r.soldiers)}</dd></div>
        <div><dt>船</dt><dd>{d.sea.length ? r.ships : "—"}</dd></div>
        <div><dt>城壁</dt><dd>{r.wall}</dd></div>
        <div><dt>地形</dt><dd>{TERRAIN[d.terrain]}</dd></div>
        <div><dt>人口</dt><dd>{fmt(r.population)}</dd></div>
        <div><dt>食料/月</dt><dd>{fmt(regionFood(r))}</dd></div>
        <div><dt>金/月</dt><dd>{d.gold}</dd></div>
        <div><dt>士気</dt><dd>{game.factions[r.owner].morale}</dd></div>
      </dl>

      {!mine && <>
        <h3>ここを攻められる自国の地域</h3>
        <div className="choices">
          {near.filter((n) => game.regions[n].owner === "player").map((n) => (
            <button key={n} onClick={() => onSelect(n)}><b>{REGION_BY_ID[n].name}</b><span>{isSeaRoute(n, id) ? "海路" : "陸路"}・兵{fmt(game.regions[n].soldiers)}。開いて攻撃先を選ぶ</span></button>
          ))}
          {!near.some((n) => game.regions[n].owner === "player") && <p>隣に自国の地域がないため、まだ攻められません。</p>}
        </div>
      </>}

      {mine && mode === "menu" && <>
        {game.actionsLeft === 0 && <p className="note">今月の行動は使い切りました。「ターン終了」で翌月へ進みます。</p>}
        <h3>内政</h3>
        <div className="choices two">
          <button disabled={!game.actionsLeft || maxRecruit(game, id) < 1} onClick={() => setMode("recruit")}><b>徴兵</b><span>100人につき{B.recruitCostPer100}金</span></button>
          {d.sea.length > 0 && <button disabled={!game.actionsLeft || maxShips(game, id) < 1} onClick={() => setMode("ships")}><b>造船</b><span>1隻{B.shipCost}金</span></button>}
          <button disabled={!game.actionsLeft || whyNot(game, "player", { type: "farm", region: id }) !== null} onClick={() => setMode("farm")}><b>農地開発</b><span>{B.farmCost}金・現在+{Math.round(r.farm * 100)}%</span></button>
        </div>
        <h3>軍を動かす</h3>
        <div className="choices">
          {near.map((n) => {
            const t = game.regions[n];
            const own = t.owner === "player";
            return (
              <button key={n} className={own ? "" : "war"} disabled={!game.actionsLeft || r.soldiers + r.ships === 0} onClick={() => setMode({ march: n })}>
                <b>{REGION_BY_ID[n].name}{own ? "へ移動" : "を攻撃"}</b>
                <span>{isSeaRoute(id, n) ? "海路" : "陸路"}・{game.factions[t.owner].name}・兵{fmt(t.soldiers)}{REGION_BY_ID[n].sea.length ? `・船${t.ships}` : ""}</span>
              </button>
            );
          })}
        </div>
      </>}

      {mine && mode === "recruit" && <Spend id="recruit" label="集める兵" unit="人" step={50} max={maxRecruit(game, id)} cost={recruitCost} verb="徴兵する"
        note={(n) => `人口が${fmt(n)}人減り、維持費が毎月${(n / B.soldiersPerGoldUpkeep).toFixed(0)}金増えます。`} onOk={(amount) => onDo({ type: "recruit", region: id, amount })} back={back} />}
      {mine && mode === "ships" && <Spend id="ships" label="造る船" unit="隻" step={1} max={maxShips(game, id)} cost={(n) => n * B.shipCost} verb="造船する"
        note={(n) => `兵を${fmt(n * B.soldiersPerShip)}人多く運べます。維持費が毎月${n * B.shipUpkeep}金増えます。`} onOk={(amount) => onDo({ type: "buildShips", region: id, amount })} back={back} />}
      {mine && mode === "farm" && <>
        <p>{d.name}の食料生産が毎月{fmt(d.food * B.farmStep)}増えます。費用は{B.farmCost}金です。</p>
        <div className="row">{back}<button className="main" onClick={() => onDo({ type: "farm", region: id })}>農地を広げる</button></div>
      </>}
    </Sheet>
  );
}

function Spend({ id, label, unit, step, max, cost, verb, note, onOk, back }: { id: string; label: string; unit: string; step: number; max: number; cost: (n: number) => number; verb: string; note: (n: number) => string; onOk: (n: number) => void; back: React.ReactNode }) {
  const [n, setN] = useState(max);
  return <>
    <Amount id={id} label={label} unit={unit} step={step} max={max} value={n} onChange={setN} />
    <p>費用は{fmt(cost(n))}金。{note(n)}</p>
    <div className="row">{back}<button className="main" disabled={n < 1} onClick={() => onOk(n)}>{verb}</button></div>
  </>;
}

function March({ game, from, to, onDo, onBack, onClose }: { game: GameState; from: string; to: string; onDo: Do; onBack: () => void; onClose: () => void }) {
  const a = game.regions[from];
  const t = game.regions[to];
  const own = t.owner === "player";
  const sea = isSeaRoute(from, to);
  const [ships, setShips] = useState(sea && !own ? a.ships : 0);
  const carriers = own ? a.ships + t.ships : ships;
  const maxSoldiers = sea ? Math.min(a.soldiers, carriers * B.soldiersPerShip) : a.soldiers;
  const [wanted, setSoldiers] = useState(Math.floor(maxSoldiers * 0.75));
  const soldiers = Math.min(wanted, maxSoldiers);
  const [tactic, setTactic] = useState<Tactic>("front");
  const lure = sea && canLure(from, t);
  const act: FactionAction = own ? { type: "move", from, to, soldiers, ships } : { type: "attack", from, to, soldiers, ships, tactic };
  const error = whyNot(game, "player", act);
  const p = !own && soldiers > 0 ? previewAttack(game, { by: "player", from, to, soldiers, ships, tactic }) : null;
  const name = REGION_BY_ID[to].name;

  return (
    <Sheet title={own ? `${name}へ移動` : `${name}を攻撃`} onClose={onClose}>
      {sea && <Amount id="march-ships" label={own ? "移す船" : "出す船"} unit="隻" max={a.ships} value={ships} onChange={setShips} />}
      <Amount id="march-soldiers" label={own ? "移す兵" : "出す兵"} unit="人" step={50} max={maxSoldiers} value={soldiers} onChange={setSoldiers} />
      <p>{REGION_BY_ID[from].name}には兵{fmt(a.soldiers - soldiers)}人{REGION_BY_ID[from].sea.length ? `、船${a.ships - ships}隻` : ""}が残ります。{sea ? `船1隻で${B.soldiersPerShip}人まで運べます。` : ""}</p>
      {lure && !own && (
        <fieldset><legend>作戦</legend>
          <label><input type="radio" name="tactic" checked={tactic === "front"} onChange={() => setTactic("front")} />正面から攻める</label>
          <label><input type="radio" name="tactic" checked={tactic === "lure"} onChange={() => setTactic("lure")} />海峡へ誘い込む（船の戦力{B.lureBonus}倍、海峡の地の利{B.straitSeaBonus}倍）</label>
        </fieldset>
      )}
      {p && (
        <section className="forecast">
          <h3>見込みは<strong>{p.outlook}</strong></h3>
          {p.sea && <Bar label="海戦" a={p.sea.attack} d={p.sea.defense} />}
          <Bar label="陸戦" a={p.land.attack} d={p.land.defense} />
          <p>予想損害：{p.sea ? `船${fmt(p.sea.expectedLoss)}隻、` : ""}兵{fmt(p.land.expectedLoss)}人。運により各軍の戦力は1割ほど上下します。</p>
          <p>有利な点：{p.good.join("、") || "なし"}</p>
          <p>不利な点：{p.bad.join("、") || "なし"}</p>
        </section>
      )}
      {error && <p className="note">{error}</p>}
      <div className="row"><button className="quiet" onClick={onBack}>戻る</button><button className={own ? "main" : "main danger"} disabled={!!error} onClick={() => onDo(act)}>{own ? "移動する" : "攻撃を宣言する"}</button></div>
      {!own && <p className="small">宣言は取り消せません。戦闘は「ターン終了」の後に行われます。</p>}
    </Sheet>
  );
}

export function Bar({ label, a, d }: { label: string; a: number; d: number }) {
  const max = Math.max(a, d, 1);
  return (
    <div className="bars"><b>{label}</b>
      <div><span>攻撃側</span><i style={{ width: `${(a / max) * 100}%` }} /><em>{fmt(a)}</em></div>
      <div><span>守備側</span><i className="def" style={{ width: `${(d / max) * 100}%` }} /><em>{fmt(d)}</em></div>
    </div>
  );
}
