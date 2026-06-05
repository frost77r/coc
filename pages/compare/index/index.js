// pages/compare/index/index.js
// 玩家对比 - 输入两个玩家标签进行数据对比

const { formatNumber, translateItemName } = require('../../../utils/cocI18n');

Page({
  data: {
    tag1: '',
    tag2: '',
    loading: false,
    error: '',
    player1: null,
    player2: null,
    compared: false
  },

  onInput1(e) { this.setData({ tag1: e.detail.value }); },
  onInput2(e) { this.setData({ tag2: e.detail.value }); },

  onCompare() {
    const tag1 = (this.data.tag1 || '').trim().replace(/^#/, '');
    const tag2 = (this.data.tag2 || '').trim().replace(/^#/, '');

    if (!tag1 || !tag2) {
      wx.showToast({ title: '请输入两个玩家标签', icon: 'none' });
      return;
    }
    if (tag1 === tag2) {
      wx.showToast({ title: '请输入不同的玩家标签', icon: 'none' });
      return;
    }

    this.setData({ loading: true, error: '', compared: false });

    let loaded = 0;
    const results = [null, null];
    const checkDone = () => {
      loaded++;
      if (loaded >= 2) {
        this.setData({ loading: false });
        if (results[0] && results[1]) {
          // 预处理英雄对比
          const h1 = results[0].heroList;
          const h2 = results[1].heroList;
          const allHeroNames = new Set([...h1.map(h => h.name), ...h2.map(h => h.name)]);
          const heroCompare = [...allHeroNames].map(name => {
            const a = h1.find(h => h.name === name);
            const b = h2.find(h => h.name === name);
            return {
              nameText: a ? a.nameText : (b ? b.nameText : name),
              level1: a ? a.level : 0,
              level2: b ? b.level : 0
            };
          }).sort((a, b) => (b.level1 + b.level2) - (a.level1 + a.level2));

          this.setData({
            player1: results[0],
            player2: results[1],
            heroCompare,
            compared: true
          });
        }
      }
    };

    // 加载玩家1
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getPlayer', tag: tag1 },
      success: (res) => {
        if (res.result && res.result.ok && res.result.data) {
          results[0] = this.normalizePlayer(res.result.data);
        }
      },
      fail: () => { this.setData({ error: '加载玩家1失败', loading: false }); },
      complete: checkDone
    });

    // 加载玩家2
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getPlayer', tag: tag2 },
      success: (res) => {
        if (res.result && res.result.ok && res.result.data) {
          results[1] = this.normalizePlayer(res.result.data);
        }
      },
      fail: () => { this.setData({ error: '加载玩家2失败', loading: false }); },
      complete: checkDone
    });
  },

  normalizePlayer(p) {
    const heroes = (p.heroes || []).filter(h => h.village === 'home' || !h.village);
    const heroTotal = heroes.reduce((s, h) => s + (h.level || 0), 0);
    const heroMax = heroes.reduce((s, h) => s + (h.maxLevel || 0), 0);

    const troops = (p.troops || []).filter(t => t.village === 'home' || !t.village);
    const troopMaxed = troops.filter(t => t.level >= t.maxLevel).length;

    const spells = (p.spells || []).filter(s => s.village === 'home' || !s.village);
    const spellMaxed = spells.filter(s => s.level >= s.maxLevel).length;

    // 英雄列表（排序：按等级降序）
    const heroList = heroes.map(h => ({
      ...h,
      nameText: translateItemName(h.name),
      gap: (h.maxLevel || 0) - (h.level || 0)
    })).sort((a, b) => b.level - a.level);

    return {
      ...p,
      name: p.name || '未知',
      tag: p.tag || '',
      expLevel: p.expLevel || 0,
      townHallLevel: p.townHallLevel || 0,
      builderHallLevel: p.builderHallLevel || 0,
      trophies: p.trophies || 0,
      bestTrophies: p.bestTrophies || 0,
      warStars: p.warStars || 0,
      attackWins: p.attackWins || 0,
      defenseWins: p.defenseWins || 0,
      donations: p.donations || 0,
      donationsReceived: p.donationsReceived || 0,
      builderBaseTrophies: p.builderBaseTrophies || 0,
      clanName: (p.clan && p.clan.name) || '无',
      leagueName: (p.league && p.league.name) || '无',
      heroTotal,
      heroMax,
      heroList,
      troopMaxed,
      troopTotal: troops.length,
      spellMaxed,
      spellTotal: spells.length,
      // 预格式化
      warStarsText: formatNumber(p.warStars || 0),
      trophiesText: formatNumber(p.trophies || 0),
      bestTrophiesText: formatNumber(p.bestTrophies || 0)
    };
  },

  getCompareClass(val1, val2, key) {
    if (val1 > val2) return 'better';
    if (val1 < val2) return 'worse';
    return 'equal';
  },

  clearAll() {
    this.setData({
      tag1: '', tag2: '',
      player1: null, player2: null,
      compared: false, error: ''
    });
  },

  copyTag(e) {
    const tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({
        data: tag,
        success: () => wx.showToast({ title: '已复制标签', icon: 'success' })
      });
    }
  }
});
