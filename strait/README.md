# 海峡の小国

仕様は [GAME_SPEC.md](GAME_SPEC.md)。いまは第1段階（4国の最小版）。

```
npm install
npm run dev     # 遊ぶ
npm test        # テスト。勝率は npx vitest run --disable-console-intercept で表示
npm run build   # dist/ に出力
```

仕様書から変えた数値と追加した数値は `src/data/balance.ts` に【変更】【追加】と書いてある。

画面は利用者の希望により、仕様書16章の地図ではなく、文章と選択肢だけで作っている（`src/ui/story.ts`）。
