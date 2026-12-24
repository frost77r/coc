'use strict';
// 部落对战联赛 (CWL) 18 段位官方奖章与额外奖励表

const CWL_LEAGUES = [
  { key: 'Champion League I', name: '冠军联赛 I', baseBonuses: 4, bonusSize: 105, rewards: [508, 501, 494, 487, 480, 473, 466, 459] },
  { key: 'Champion League II', name: '冠军联赛 II', baseBonuses: 4, bonusSize: 100, rewards: [466, 459, 452, 445, 438, 431, 424, 417] },
  { key: 'Champion League III', name: '冠军联赛 III', baseBonuses: 4, bonusSize: 95, rewards: [424, 417, 410, 403, 396, 389, 382, 375] },
  { key: 'Master League I', name: '大师联赛 I', baseBonuses: 3, bonusSize: 90, rewards: [382, 376, 370, 364, 358, 352, 346, 340] },
  { key: 'Master League II', name: '大师联赛 II', baseBonuses: 3, bonusSize: 85, rewards: [346, 340, 334, 328, 322, 316, 310, 304] },
  { key: 'Master League III', name: '大师联赛 III', baseBonuses: 3, bonusSize: 80, rewards: [310, 304, 298, 292, 286, 280, 274, 268] },
  { key: 'Crystal League I', name: '水晶联赛 I', baseBonuses: 2, bonusSize: 75, rewards: [274, 269, 264, 259, 254, 249, 244, 239] },
  { key: 'Crystal League II', name: '水晶联赛 II', baseBonuses: 2, bonusSize: 70, rewards: [244, 239, 234, 229, 224, 219, 214, 209] },
  { key: 'Crystal League III', name: '水晶联赛 III', baseBonuses: 2, bonusSize: 65, rewards: [214, 209, 204, 199, 194, 189, 184, 179] },
  { key: 'Gold League I', name: '黄金联赛 I', baseBonuses: 2, bonusSize: 60, rewards: [184, 180, 176, 172, 168, 164, 160, 156] },
  { key: 'Gold League II', name: '黄金联赛 II', baseBonuses: 2, bonusSize: 55, rewards: [160, 156, 152, 148, 144, 140, 136, 132] },
  { key: 'Gold League III', name: '黄金联赛 III', baseBonuses: 2, bonusSize: 50, rewards: [136, 132, 128, 124, 120, 116, 112, 108] },
  { key: 'Silver League I', name: '白银联赛 I', baseBonuses: 1, bonusSize: 45, rewards: [112, 109, 106, 103, 100, 97, 94, 91] },
  { key: 'Silver League II', name: '白银联赛 II', baseBonuses: 1, bonusSize: 40, rewards: [94, 91, 88, 85, 82, 79, 76, 73] },
  { key: 'Silver League III', name: '白银联赛 III', baseBonuses: 1, bonusSize: 35, rewards: [76, 73, 70, 67, 64, 61, 58, 55] },
  { key: 'Bronze League I', name: '青铜联赛 I', baseBonuses: 1, bonusSize: 35, rewards: [58, 56, 54, 52, 50, 48, 46, 44] },
  { key: 'Bronze League II', name: '青铜联赛 II', baseBonuses: 1, bonusSize: 35, rewards: [46, 44, 42, 40, 38, 36, 34, 32] },
  { key: 'Bronze League III', name: '青铜联赛 III', baseBonuses: 1, bonusSize: 35, rewards: [34, 32, 30, 28, 26, 24, 22, 20] }
];

// 个人星数比例：0星=20%，每+1星+10%，8星及以上=100%
function calcStarFactor(stars) {
  const s = Math.max(0, Math.min(8, Number(stars) || 0));
  return (20 + s * 10) / 100;
}

function calcMedals(leagueIndex, rank, stars, wins) {
  const league = CWL_LEAGUES[leagueIndex] || CWL_LEAGUES[0];
  const r = Math.max(1, Math.min(8, Number(rank) || 1));
  const w = Math.max(0, Math.min(7, Number(wins) || 0));
  const maxMedals = league.rewards[r - 1];
  const factor = calcStarFactor(stars);
  const personalMedals = Math.round(maxMedals * factor);
  const totalBonusSlots = league.baseBonuses + w;
  const withBonusMedals = personalMedals + league.bonusSize;
  return {
    leagueName: league.name,
    maxMedals,
    factorPct: Math.round(factor * 100),
    personalMedals,
    bonusSize: league.bonusSize,
    baseBonuses: league.baseBonuses,
    totalBonusSlots,
    withBonusMedals,
    hammersNormal: Math.floor(personalMedals / 120),
    hammersHero: Math.floor(personalMedals / 165),
    hammersWithBonus: Math.floor(withBonusMedals / 120)
  };
}

module.exports = {
  CWL_LEAGUES,
  calcStarFactor,
  calcMedals
};
