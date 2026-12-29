// AIへの依頼。claude.ai で開いたときだけ直接頼める。
import { partialEvents } from './model.js';
let ready;
export const getAI = () => ready ??= self.claude?.use ? claude.use('sample').catch(() => null) : Promise.resolve(null);

export async function askAI(prompt, signal, onProgress) {
  const sample = await getAI();
  if (!sample) throw Object.assign(new Error('unavailable'), { code: 'not_granted' });
  let n = -1;
  const r = await sample(prompt, { signal, cache: false, onText: ({ text }) => {
    const done = partialEvents(text);
    if (done.length !== n) { n = done.length; onProgress(done); }
  } });
  return r.text;
}
export const errorText = e => ({
  not_granted: 'AIの利用が許可されていません。もう一度押して許可するか、「ほかのAIで予想する」を使ってください。',
  rate_limited: 'AIの利用上限に達しました。しばらく待ってから、もう一度試してください。',
}[e?.code] || 'AIから答えを受け取れませんでした。もう一度試してください。');
