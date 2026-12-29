// 調整用の数値はすべてここに置く。
// 【仕様】= 仕様書の値、【変更】= 仕様書から直した値、【追加】= 仕様書にないため決めた値
export const BALANCE = {
  version: 1,
  actionsPerTurn: 2, // 【仕様】
  maxTurns: 120, // 【仕様】

  // 人口と食料
  playerPopulation: 10000, // 【仕様】
  populationPerFood: 70, // 【変更】100 → 70。他国の食料が必ず赤字になっていたため
  minPopulation: 1000, // 【変更】3000 → 1000。海賊が養える人数に合わせた
  populationPerFoodUnit: 100, // 【仕様】
  soldiersPerFoodUnit: 50, // 【仕様】
  otherFoodMonths: 12, // 【仕様】
  playerFood: 460, // 【仕様】
  playerGold: 300, // 【仕様】
  otherGold: 500, // 【仕様】
  foodBuyPrice: 2, // 【仕様】
  starvation: { morale: -15, desertion: 0.05 }, // 【仕様】
  unpaid: { morale: -5, desertion: 0.05 }, // 【追加】維持費を払えないとき

  moraleRecovery: 3, // 【追加】食料も維持費も足りている月に、士気が初期値まで戻る量

  // 金
  tollIncome: 120, // 【仕様】
  soldiersPerGoldUpkeep: 20, // 【仕様】
  shipUpkeep: 1, // 【仕様】

  // 行動
  recruitCostPer100: 50, // 【仕様】
  recruitMaxRate: 0.03, // 【仕様】
  shipCost: 40, // 【仕様】
  shipsPerAction: 3, // 【仕様】
  farmCost: 80, // 【仕様】
  farmStep: 0.1, // 【仕様】
  farmMax: 0.5, // 【仕様】

  // 戦闘
  soldiersPerShip: 100, // 【仕様】
  wallBonus: 0.5, // 【仕様】
  landSkill: { player: 1, east: 0.8, pirate_a: 1, pirate_b: 1 }, // 【仕様】
  seaSkill: { player: 1, east: 1, pirate_a: 1.2, pirate_b: 1.2 }, // 【仕様】
  straitSeaBonus: 1.5, // 【仕様】
  lureBonus: 1.3, // 【仕様】
  luckMin: 0.9, // 【仕様】
  luckMax: 1.1, // 【仕様】
  winnerLoss: 0.3, // 【仕様】
  lossExponent: 1.5, // 【仕様】
  loserLoss: 0.5, // 【仕様】
  captureShipRate: 0.5, // 【仕様】
  winMorale: 10, // 【仕様】
  loseMorale: -15, // 【仕様】
  initialMorale: 50, // 【仕様】
  capitalProtectedTurns: 3, // 【仕様】

  // 他国の思考（すべて【追加】）
  ai: {
    garrisonRate: 0.25, // 攻撃時に残す兵の割合
    minRatio: { player: 1.15, east: 1.5, pirate_a: 1.1, pirate_b: 1.2 }, // 攻撃に必要な戦力比
    attackPersonality: { player: 10, east: -25, pirate_a: 20, pirate_b: 8 },
    recruitPersonality: { player: 10, east: 12, pirate_a: 4, pirate_b: 8 },
    navyPersonality: { player: 6, east: -6, pirate_a: 6, pirate_b: 8 },
    capitalValue: 40,
    foodReserveMonths: 4, // これを切ったら食料を買う
    goldReserve: 60,
  },
} as const;
