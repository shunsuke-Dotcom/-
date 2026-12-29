// 保存。claude.ai で開いたときはアカウントの非公開領域、それ以外はこのブラウザに保存する。
const KEY = 'world-forecast-v1';
const readLocal = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const writeLocal = m => { try { localStorage.setItem(KEY, JSON.stringify(m)); return true; } catch { return false; } };

export function createStore(onChange) {
  let col = null, items = readLocal(), place = 'local';
  const emit = () => onChange(Object.values(items), place);
  async function connect() {
    if (!self.claude?.use) return;
    try {
      const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
      const id = db && user && await user.id();
      if (!id) return;
      const c = db.collection('data/users/' + id);
      const snap = await c.get();
      if (snap.metadata?.fromCache) return;
      const remote = {};
      for (const d of snap.docs) remote[d.id] = JSON.parse(JSON.stringify(d.data()));
      // 接続前にこの端末で作ったものを、アカウント側へ移す。
      for (const [k, v] of Object.entries(items)) if (!remote[k]) { await db.doc(`data/users/${id}/${k}`).set(v); remote[k] = v; }
      items = remote; writeLocal({});
      col = k => db.doc(`data/users/${id}/${k}`); place = 'account'; emit();
    } catch (e) { console.warn('アカウントの保存先に接続できません', e); }
  }
  return {
    start() { emit(); connect(); },
    async put(item) {
      if (col) await col(item.id).set(item);
      items = { ...items, [item.id]: item };
      if (!col && !writeLocal(items)) { emit(); throw new Error('このブラウザでは保存できません。ページを閉じると消えます。'); }
      emit();
    },
    async remove(id) {
      if (col) await col(id).delete();
      const { [id]: _, ...rest } = items; items = rest;
      if (!col) writeLocal(items);
      emit();
    },
  };
}
