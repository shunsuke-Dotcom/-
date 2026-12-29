/** mulberry32。状態は32ビット整数1つなので GameState にそのまま保存できる */
export function nextRandom(state: number): { value: number; state: number } {
  const s = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, state: s };
}

/** state.rngState を進めて 0〜1 の値を返す（複製済みの state に対してだけ使う） */
export function roll(holder: { rngState: number }): number {
  const r = nextRandom(holder.rngState);
  holder.rngState = r.state;
  return r.value;
}
