'use strict';
// 夜世界（第二大本营 BH1-BH10）建筑/城墙/陷阱/兵种/英雄满级表 + 第六工人（B.O.B）解锁判定

// caps: 长度 10 数组，下标 (bh - 1) 对应 BH1..BH10 的最高等级
const BUILDER_META = {
  // ===== 建筑（buildings2） =====
  1000033: { n: '夜世界城墙', c: 'wall', def: false, caps: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
  1000034: { n: '建筑大师大本营', c: 'bld', def: false, caps: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
  1000035: { n: '圣水收集器', c: 'bld', def: false, caps: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
  1000036: { n: '圣水瓶', c: 'bld', def: false, caps: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
  1000037: { n: '金矿', c: 'bld', def: false, caps: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
  1000038: { n: '储金罐', c: 'bld', def: false, caps: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
  1000039: { n: '建筑大师训练营', c: 'bld', def: false, caps: [2, 3, 5, 6, 7, 8, 9, 10, 11, 12] },
  1000040: { n: '建筑大师小屋', c: 'bld', def: false, caps: [1, 2, 3, 4, 5, 6, 7, 8, 9, 12] },
  1000041: { n: '箭塔', c: 'bld', def: true, caps: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
  1000042: { n: '兵营', c: 'bld', def: false, caps: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1] },
  1000043: { n: '双管加农炮', c: 'bld', def: true, caps: [0, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
  1000044: { n: '加农炮', c: 'bld', def: true, caps: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
  1000045: { n: '时光钟楼', c: 'bld', def: false, caps: [0, 0, 0, 4, 5, 6, 7, 8, 9, 10] },
  1000046: { n: '星空实验室', c: 'bld', def: false, caps: [0, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
  1000048: { n: '防空火炮', c: 'bld', def: true, caps: [0, 0, 3, 4, 5, 6, 7, 8, 9, 10] },
  1000049: { n: '宝石矿井', c: 'bld', def: false, caps: [0, 0, 3, 4, 5, 6, 7, 8, 9, 10] },
  1000050: { n: '隐形电磁塔', c: 'bld', def: true, caps: [0, 0, 3, 4, 5, 6, 7, 8, 9, 10] },
  1000051: { n: '多管迫击炮', c: 'bld', def: true, caps: [0, 0, 0, 0, 5, 6, 7, 8, 9, 10] },
  1000052: { n: '撼地巨石', c: 'bld', def: true, caps: [0, 0, 3, 4, 5, 6, 7, 8, 9, 10] },
  1000053: { n: '战斗机器祭坛', c: 'bld', def: false, caps: [0, 0, 0, 0, 1, 1, 1, 1, 1, 1] },
  1000054: { n: '防空炸弹发射器', c: 'bld', def: true, caps: [0, 0, 0, 4, 5, 6, 7, 8, 9, 10] },
  1000055: { n: '守卫岗哨', c: 'bld', def: true, caps: [0, 0, 0, 4, 5, 6, 7, 8, 9, 10] },
  1000056: { n: '熔岩火炮', c: 'bld', def: true, caps: [0, 0, 0, 0, 0, 6, 7, 8, 9, 10] },
  1000057: { n: '巨型电磁塔', c: 'bld', def: true, caps: [0, 0, 0, 0, 0, 0, 0, 8, 9, 10] },
  1000058: { n: '熔岩发射器', c: 'bld', def: true, caps: [0, 0, 0, 0, 0, 0, 0, 0, 9, 10] },
  1000063: { n: '治疗小屋', c: 'bld', def: false, caps: [0, 0, 0, 0, 0, 5, 5, 5, 5, 5] },
  1000065: { n: 'O.T.T.O前哨站', c: 'bld', def: true, caps: [0, 0, 0, 0, 0, 6, 7, 8, 9, 10] },
  1000078: { n: 'X连弩(夜)', c: 'bld', def: true, caps: [0, 0, 0, 0, 0, 0, 0, 0, 0, 5] },
  1000080: { n: '战斗直升机祭坛', c: 'bld', def: false, caps: [0, 0, 0, 0, 0, 0, 0, 1, 1, 1] },
  1000081: { n: '增援营', c: 'bld', def: false, caps: [0, 0, 0, 0, 0, 5, 5, 5, 5, 5] },
  1000082: { n: '增援营', c: 'bld', def: false, caps: [0, 0, 0, 0, 0, 6, 6, 6, 6, 6] },

  // ===== 陷阱（traps2） =====
  12000010: { n: '隐形弹簧', c: 'trap', def: false, caps: [0, 0, 1, 2, 3, 4, 4, 5, 5, 5] },
  12000011: { n: '弹射陷阱', c: 'trap', def: false, caps: [0, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
  12000013: { n: '地雷', c: 'trap', def: false, caps: [0, 0, 3, 4, 5, 6, 7, 8, 9, 10] },
  12000014: { n: '巨型地雷', c: 'trap', def: false, caps: [0, 0, 0, 4, 5, 6, 7, 8, 9, 10] },

  // ===== 兵种（units2） =====
  4000031: { n: '狂暴野蛮人', c: 'unit', def: false, caps: [2, 4, 6, 8, 10, 12, 14, 16, 18, 20] },
  4000032: { n: '隐秘弓箭手', c: 'unit', def: false, caps: [2, 4, 6, 8, 10, 12, 14, 16, 18, 20] },
  4000033: { n: '巨人拳击手', c: 'unit', def: false, caps: [0, 0, 6, 8, 10, 12, 14, 16, 18, 20] },
  4000034: { n: '异变亡灵', c: 'unit', def: false, caps: [0, 0, 6, 8, 10, 12, 14, 16, 18, 20] },
  4000035: { n: '炸弹兵', c: 'unit', def: false, caps: [0, 0, 0, 8, 10, 12, 14, 16, 18, 20] },
  4000036: { n: '飞龙宝宝', c: 'unit', def: false, caps: [0, 0, 0, 8, 10, 12, 14, 16, 18, 20] },
  4000037: { n: '加农炮战车', c: 'unit', def: false, caps: [0, 0, 0, 0, 10, 12, 14, 16, 18, 20] },
  4000038: { n: '暗夜女巫', c: 'unit', def: false, caps: [0, 0, 0, 0, 0, 12, 14, 16, 18, 20] },
  4000041: { n: '骷髅气球', c: 'unit', def: false, caps: [0, 0, 0, 0, 0, 0, 14, 16, 18, 20] },
  4000042: { n: '超级皮卡', c: 'unit', def: false, caps: [0, 0, 0, 0, 0, 0, 0, 16, 18, 20] },
  4000070: { n: '野猪飞骑', c: 'unit', def: false, caps: [0, 0, 0, 0, 0, 0, 0, 0, 18, 20] },
  4000106: { n: '电火法师', c: 'unit', def: false, caps: [0, 0, 0, 0, 0, 0, 0, 0, 0, 20] },

  // ===== 英雄（heroes2） =====
  28000003: { n: '战争机器', c: 'hero', def: false, caps: [0, 0, 0, 0, 5, 10, 20, 25, 30, 35] },
  28000005: { n: '战斗直升机', c: 'hero', def: false, caps: [0, 0, 0, 0, 0, 0, 0, 25, 30, 35] }
};

const BB_CAT_DEFS = [
  { key: 'bld', label: '建筑' },
  { key: 'wall', label: '城墙' },
  { key: 'trap', label: '陷阱' },
  { key: 'unit', label: '兵种' },
  { key: 'hero', label: '英雄' }
];

function getMaxForBh(meta, bh) {
  if (!meta || !Array.isArray(meta.caps)) return 0;
  const idx = Math.min(meta.caps.length - 1, Math.max(0, (Number(bh) || 1) - 1));
  return Number(meta.caps[idx] || 0);
}

/**
 * 分析夜世界整体进度与第六工人（B.O.B）4 项解锁进度
 */
function analyzeBuilderBase(rawObj) {
  if (!rawObj || typeof rawObj !== 'object') return null;
  const blds2 = Array.isArray(rawObj.buildings2) ? rawObj.buildings2 : [];
  const traps2 = Array.isArray(rawObj.traps2) ? rawObj.traps2 : [];
  const units2 = Array.isArray(rawObj.units2) ? rawObj.units2 : [];
  const heroes2 = Array.isArray(rawObj.heroes2) ? rawObj.heroes2 : [];

  if (!blds2.length && !units2.length && !heroes2.length) return null;

  let bh = 0;
  blds2.forEach(b => {
    if (b && Number(b.data) === 1000034) {
      bh = Math.max(bh, Number(b.lvl || b.level || 0));
    }
  });
  if (!bh) bh = 10;

  const stats = {};
  BB_CAT_DEFS.forEach(c => {
    stats[c.key] = { key: c.key, label: c.label, doneLv: 0, totalLv: 0, pct: 100 };
  });

  let totalDone = 0;
  let totalAll = 0;
  let maxDefLv = 0;
  let maxDefName = '';
  let maxUnitLv = 0;
  let maxUnitName = '';
  let heroTotalLv = 0;

  const processList = (arr) => {
    arr.forEach(entry => {
      if (!entry || typeof entry !== 'object') return;
      const id = Number(entry.data);
      const meta = BUILDER_META[id];
      if (!meta) return;
      const curLv = Math.max(0, Number(entry.lvl != null ? entry.lvl : (entry.level || 0)));
      const cnt = Math.max(1, Number(entry.cnt || 1));
      const maxLv = Math.max(curLv, getMaxForBh(meta, bh));
      if (maxLv <= 0) return;

      const s = stats[meta.c];
      if (s) {
        s.doneLv += curLv * cnt;
        s.totalLv += maxLv * cnt;
      }
      totalDone += curLv * cnt;
      totalAll += maxLv * cnt;

      if (meta.def && curLv > maxDefLv) {
        maxDefLv = curLv;
        maxDefName = meta.n;
      }
      if (meta.c === 'unit' && curLv > maxUnitLv) {
        maxUnitLv = curLv;
        maxUnitName = meta.n;
      }
      if (meta.c === 'hero') {
        heroTotalLv += curLv;
      }
    });
  };

  processList(blds2);
  processList(traps2);
  processList(units2);
  processList(heroes2);

  const categories = BB_CAT_DEFS.map(c => {
    const s = stats[c.key];
    return {
      key: c.key,
      label: c.label,
      hasData: s.totalLv > 0,
      pct: s.totalLv > 0 ? Number(((s.doneLv / s.totalLv) * 100).toFixed(1)) : 100
    };
  }).filter(c => c.hasData);

  const overallPct = totalAll > 0 ? Number(((totalDone / totalAll) * 100).toFixed(1)) : 0;

  // 检测第六工人（B.O.B 小屋 1000064）及 4 项解锁条件
  const homeBlds = Array.isArray(rawObj.buildings) ? rawObj.buildings : [];
  let hasBobHut = false;
  let gearUpCount = 0;
  let hasMultiGear = false;
  homeBlds.forEach(b => {
    if (!b) return;
    const id = Number(b.data);
    if (id === 1000064) hasBobHut = true;
    if (Number(b.gear_up || 0) >= 1) gearUpCount += Math.max(1, Number(b.cnt || 1));
    if (id === 1000079) hasMultiGear = true; // 复合机枪塔由已改装加农炮+箭塔合并而成
  });
  const effectiveGearUps = hasBobHut ? 3 : Math.min(3, gearUpCount + (hasMultiGear ? 2 : 0));

  const tasks = [
    {
      key: 'gear',
      label: '主世界改装 3 座建筑',
      current: effectiveGearUps,
      target: 3,
      pct: Math.min(100, Math.round((effectiveGearUps / 3) * 100)),
      done: hasBobHut || effectiveGearUps >= 3,
      detail: effectiveGearUps + '/3'
    },
    {
      key: 'unit',
      label: '任一兵种达到 18 级',
      current: maxUnitLv,
      target: 18,
      pct: Math.min(100, Math.round((maxUnitLv / 18) * 100)),
      done: hasBobHut || maxUnitLv >= 18,
      detail: maxUnitLv + '/18' + (maxUnitName ? (' · ' + maxUnitName) : '')
    },
    {
      key: 'def',
      label: '任一防御达到 9 级',
      current: maxDefLv,
      target: 9,
      pct: Math.min(100, Math.round((maxDefLv / 9) * 100)),
      done: hasBobHut || maxDefLv >= 9,
      detail: maxDefLv + '/9' + (maxDefName ? (' · ' + maxDefName) : '')
    },
    {
      key: 'hero',
      label: '夜世界英雄总级 ≥ 45',
      current: heroTotalLv,
      target: 45,
      pct: Math.min(100, Math.round((heroTotalLv / 45) * 100)),
      done: hasBobHut || heroTotalLv >= 45,
      detail: heroTotalLv + '/45'
    }
  ];

  const completedCount = tasks.filter(t => t.done).length;
  const unlocked = hasBobHut || completedCount >= 4;

  return {
    bh,
    overallPct,
    categories,
    bob: {
      unlocked,
      completedCount,
      tasks
    }
  };
}

module.exports = {
  BUILDER_META,
  analyzeBuilderBase
};
