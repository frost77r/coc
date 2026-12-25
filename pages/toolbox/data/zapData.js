'use strict';
// 官方闪震与大火球数值表（源自 ClashKing static_data.json）

const LIGHTNING_LEVELS = [{"level":1,"damage":150,"th":3},{"level":2,"damage":180,"th":3},{"level":3,"damage":210,"th":4},{"level":4,"damage":240,"th":5},{"level":5,"damage":270,"th":8},{"level":6,"damage":320,"th":9},{"level":7,"damage":400,"th":10},{"level":8,"damage":480,"th":11},{"level":9,"damage":560,"th":12},{"level":10,"damage":600,"th":15},{"level":11,"damage":640,"th":16},{"level":12,"damage":680,"th":17},{"level":13,"damage":720,"th":18},{"level":14,"damage":760,"th":19}];

const EARTHQUAKE_LEVELS = [{"level":1,"pct":14,"radius":3.5,"th":3},{"level":2,"pct":17,"radius":3.8,"th":8},{"level":3,"pct":21,"radius":4.1,"th":9},{"level":4,"pct":25,"radius":4.4,"th":10},{"level":5,"pct":29,"radius":4.7,"th":11},{"level":6,"pct":29,"radius":4.7,"th":14},{"level":7,"pct":29,"radius":4.7,"th":16},{"level":8,"pct":29,"radius":4.7,"th":18}];

const FIREBALL_DAMAGE = [1500,1550,1750,1800,1850,2050,2100,2150,2400,2450,2500,2750,2800,2850,3100,3150,3200,3400,3450,3500,3650,3700,3750,3900,3950,4000,4100];

const DEFENSES = [{"name":"Air Defense","nameCn":"防空火箭","category":"core","levels":[{"level":1,"hp":800,"th":4},{"level":2,"hp":850,"th":4},{"level":3,"hp":900,"th":5},{"level":4,"hp":950,"th":6},{"level":5,"hp":1000,"th":7},{"level":6,"hp":1050,"th":8},{"level":7,"hp":1100,"th":9},{"level":8,"hp":1210,"th":10},{"level":9,"hp":1300,"th":11},{"level":10,"hp":1400,"th":12},{"level":11,"hp":1500,"th":13},{"level":12,"hp":1650,"th":14},{"level":13,"hp":1750,"th":15},{"level":14,"hp":1850,"th":16},{"level":15,"hp":1950,"th":17},{"level":16,"hp":2050,"th":18},{"level":17,"hp":2150,"th":19}]},{"name":"Inferno Tower","nameCn":"地狱之塔","category":"core","levels":[{"level":1,"hp":1500,"th":10},{"level":2,"hp":1800,"th":10},{"level":3,"hp":2100,"th":10},{"level":4,"hp":2400,"th":11},{"level":5,"hp":2700,"th":11},{"level":6,"hp":3000,"th":12},{"level":7,"hp":3300,"th":13},{"level":8,"hp":3700,"th":14},{"level":9,"hp":4000,"th":15},{"level":10,"hp":4400,"th":16},{"level":11,"hp":4800,"th":17},{"level":12,"hp":5100,"th":18}]},{"name":"X-Bow","nameCn":"X连弩","category":"core","levels":[{"level":1,"hp":1500,"th":9},{"level":2,"hp":1900,"th":9},{"level":3,"hp":2300,"th":9},{"level":4,"hp":2700,"th":10},{"level":5,"hp":3100,"th":11},{"level":6,"hp":3400,"th":12},{"level":7,"hp":3700,"th":13},{"level":8,"hp":4000,"th":13},{"level":9,"hp":4200,"th":14},{"level":10,"hp":4400,"th":15},{"level":11,"hp":4600,"th":16},{"level":12,"hp":4800,"th":17},{"level":13,"hp":5000,"th":18},{"level":14,"hp":5450,"th":19}]},{"name":"Eagle Artillery","nameCn":"天鹰火炮","category":"core","levels":[{"level":1,"hp":4000,"th":11},{"level":2,"hp":4400,"th":11},{"level":3,"hp":4800,"th":12},{"level":4,"hp":5200,"th":13},{"level":5,"hp":5600,"th":14},{"level":6,"hp":5900,"th":15},{"level":7,"hp":6200,"th":16}]},{"name":"Scattershot","nameCn":"投石炮","category":"core","levels":[{"level":1,"hp":3600,"th":13},{"level":2,"hp":4200,"th":13},{"level":3,"hp":4800,"th":14},{"level":4,"hp":5100,"th":15},{"level":5,"hp":5410,"th":16},{"level":6,"hp":5600,"th":17},{"level":7,"hp":5800,"th":18}]},{"name":"Monolith","nameCn":"擎天巨柱","category":"core","levels":[{"level":1,"hp":4747,"th":15},{"level":2,"hp":5050,"th":15},{"level":3,"hp":5353,"th":16},{"level":4,"hp":5656,"th":17},{"level":5,"hp":5959,"th":18}]},{"name":"Spell Tower","nameCn":"法术塔","category":"core","levels":[{"level":1,"hp":2500,"th":15},{"level":2,"hp":2800,"th":15},{"level":3,"hp":3100,"th":15},{"level":4,"hp":3200,"th":17}]},{"name":"Ricochet Cannon","nameCn":"跳弹加农炮","category":"merged","levels":[{"level":1,"hp":5400,"th":16},{"level":2,"hp":5700,"th":16},{"level":3,"hp":6000,"th":17},{"level":4,"hp":6100,"th":18},{"level":5,"hp":6500,"th":19}]},{"name":"Multi-Archer Tower","nameCn":"多人箭塔","category":"merged","levels":[{"level":1,"hp":5000,"th":16},{"level":2,"hp":5200,"th":16},{"level":3,"hp":5400,"th":17},{"level":4,"hp":5500,"th":18},{"level":5,"hp":5900,"th":19}]},{"name":"Multi-Gear Tower","nameCn":"复合防御塔","category":"merged","levels":[{"level":1,"hp":4000,"th":17},{"level":2,"hp":4200,"th":17},{"level":3,"hp":4350,"th":18},{"level":4,"hp":4700,"th":19}]},{"name":"Firespitter","nameCn":"火焰喷射器","category":"merged","levels":[{"level":1,"hp":4500,"th":17},{"level":2,"hp":5000,"th":17},{"level":3,"hp":5300,"th":18}]},{"name":"Super Wizard Tower","nameCn":"超级法师塔","category":"merged","levels":[{"level":1,"hp":6000,"th":18},{"level":2,"hp":6300,"th":18}]},{"name":"Revenge Tower","nameCn":"反击之塔","category":"merged","levels":[{"level":1,"hp":5800,"th":18},{"level":2,"hp":6200,"th":18}]},{"name":"Spiky Tower","nameCn":"尖刺塔","category":"merged","levels":[{"level":1,"hp":5959,"th":19},{"level":2,"hp":6363,"th":19}]},{"name":"Clan Castle","nameCn":"部落城堡","category":"other","levels":[{"level":1,"hp":600,"th":3},{"level":2,"hp":1200,"th":4},{"level":3,"hp":1800,"th":6},{"level":4,"hp":2600,"th":8},{"level":5,"hp":3000,"th":9},{"level":6,"hp":3400,"th":10},{"level":7,"hp":4000,"th":11},{"level":8,"hp":4400,"th":12},{"level":9,"hp":4800,"th":13},{"level":10,"hp":5200,"th":14},{"level":11,"hp":5400,"th":15},{"level":12,"hp":5600,"th":16},{"level":13,"hp":5800,"th":17},{"level":14,"hp":6000,"th":18},{"level":15,"hp":6200,"th":19}]}];

// 地震法术递增衰减总伤害占比：sum_{k=1..n} (pct/100) / (2k - 1)
function calcEqTotalRatio(eqPct, count) {
  if (!count || count <= 0) return 0;
  let ratio = 0;
  for (let k = 1; k <= count; k++) {
    ratio += (eqPct / 100) / (2 * k - 1);
  }
  return Math.min(1, ratio);
}

// 计算闪震方案（遍历 0..3 震，找所需最少闪电数）
function calcZapPlans(hp, lightningDmg, eqPct) {
  const plans = [];
  for (let eq = 0; eq <= 3; eq++) {
    const eqDmg = Math.floor(hp * calcEqTotalRatio(eqPct, eq));
    const remain = Math.max(0, hp - eqDmg);
    const zaps = remain === 0 ? 0 : Math.ceil(remain / lightningDmg);
    const totalSpace = eq + zaps;
    const totalDmg = eqDmg + zaps * lightningDmg;
    plans.push({
      eq,
      zaps,
      totalSpace,
      eqDmg,
      zapDmg: zaps * lightningDmg,
      totalDmg,
      overkill: totalDmg - hp,
      label: eq === 0 ? (zaps + ' 闪') : (zaps === 0 ? (eq + ' 震') : (zaps + ' 闪 + ' + eq + ' 震'))
    });
  }
  plans.sort((a, b) => a.totalSpace - b.totalSpace || a.eq - b.eq);
  return plans;
}

// 计算大火球 + 地震/补闪方案
function calcFireballPlans(hp, fireballDmg, lightningDmg, eqPct) {
  const plans = [];
  for (let eq = 0; eq <= 3; eq++) {
    const eqDmg = Math.floor(hp * calcEqTotalRatio(eqPct, eq));
    const remainAfterFbEq = Math.max(0, hp - fireballDmg - eqDmg);
    const extraZaps = remainAfterFbEq === 0 ? 0 : Math.ceil(remainAfterFbEq / lightningDmg);
    const spellSpace = eq + extraZaps;
    const totalDmg = fireballDmg + eqDmg + extraZaps * lightningDmg;
    const parts = ['1 火球'];
    if (eq > 0) parts.push(eq + ' 震');
    if (extraZaps > 0) parts.push(extraZaps + ' 闪');
    plans.push({
      eq,
      extraZaps,
      spellSpace,
      fireballDmg,
      eqDmg,
      totalDmg,
      overkill: totalDmg - hp,
      isOneShot: eq === 0 && extraZaps === 0,
      label: parts.join(' + ')
    });
  }
  plans.sort((a, b) => a.spellSpace - b.spellSpace || a.eq - b.eq);
  return plans;
}

module.exports = {
  LIGHTNING_LEVELS,
  EARTHQUAKE_LEVELS,
  FIREBALL_DAMAGE,
  DEFENSES,
  calcEqTotalRatio,
  calcZapPlans,
  calcFireballPlans
};
