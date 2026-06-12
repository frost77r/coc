// pages/compare/index/index.js
// 玩家对比 - 输入两个玩家标签进行数据对比

var cocDomain = require('../../../utils/cache/domains/coc');
var cocI18n = require('../../../utils/cocI18n');
var formatNumber = cocI18n.formatNumber;
var translateItemName = cocI18n.translateItemName;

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
    var tag1 = (this.data.tag1 || '').trim().replace(/^#/, '');
    var tag2 = (this.data.tag2 || '').trim().replace(/^#/, '');

    if (!tag1 || !tag2) {
      wx.showToast({ title: '请输入两个玩家标签', icon: 'none' });
      return;
    }
    if (tag1 === tag2) {
      wx.showToast({ title: '请输入不同的玩家标签', icon: 'none' });
      return;
    }

    this.setData({ loading: true, error: '', compared: false });
    this._doCompare(tag1, tag2);
  },

  _doCompare(tag1, tag2) {
    var self = this;
    var opts = {
      preferCache: true,
      forceRefresh: false
    };

    Promise.all([
      cocDomain.getPlayerFull(tag1, opts),
      cocDomain.getPlayerFull(tag2, opts)
    ]).then(function(results) {
      var res1 = results[0];
      var res2 = results[1];
      var p1 = (res1.data && res1.data.data) || (res1.data && res1.data.player) || res1.data;
      var p2 = (res2.data && res2.data.data) || (res2.data && res2.data.player) || res2.data;

      if (!p1 || !p1.tag || !p2 || !p2.tag) {
        self.setData({ error: '加载玩家数据失败', loading: false });
        return;
      }

      var n1 = self.normalizePlayer(p1);
      var n2 = self.normalizePlayer(p2);

      // 预处理英雄对比
      var h1 = n1.heroList;
      var h2 = n2.heroList;
      var allHeroNames = {};
      h1.forEach(function(h) { allHeroNames[h.name] = true; });
      h2.forEach(function(h) { allHeroNames[h.name] = true; });
      var heroCompare = Object.keys(allHeroNames).map(function(name) {
        var a = null, b = null;
        for (var i = 0; i < h1.length; i++) { if (h1[i].name === name) { a = h1[i]; break; } }
        for (var i = 0; i < h2.length; i++) { if (h2[i].name === name) { b = h2[i]; break; } }
        return {
          nameText: a ? a.nameText : (b ? b.nameText : name),
          level1: a ? a.level : 0,
          level2: b ? b.level : 0
        };
      }).sort(function(a, b) { return (b.level1 + b.level2) - (a.level1 + a.level2); });

      self.setData({
        player1: n1,
        player2: n2,
        heroCompare: heroCompare,
        compared: true,
        loading: false
      });
    }).catch(function() {
      self.setData({ error: '加载玩家数据失败', loading: false });
    });
  },

  normalizePlayer(p) {
    var heroes = (p.heroes || []).filter(function(h) { return h.village === 'home' || !h.village; });
    var heroTotal = 0;
    var heroMax = 0;
    heroes.forEach(function(h) { heroTotal += (h.level || 0); heroMax += (h.maxLevel || 0); });

    var troops = (p.troops || []).filter(function(t) { return t.village === 'home' || !t.village; });
    var troopMaxed = 0;
    troops.forEach(function(t) { if (t.level >= t.maxLevel) troopMaxed++; });

    var spells = (p.spells || []).filter(function(s) { return s.village === 'home' || !s.village; });
    var spellMaxed = 0;
    spells.forEach(function(s) { if (s.level >= s.maxLevel) spellMaxed++; });

    // 英雄列表（排序：按等级降序）
    var heroList = heroes.map(function(h) {
      return Object.assign({}, h, {
        nameText: translateItemName(h.name),
        gap: (h.maxLevel || 0) - (h.level || 0)
      });
    }).sort(function(a, b) { return b.level - a.level; });

    return {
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
      heroTotal: heroTotal,
      heroMax: heroMax,
      heroList: heroList,
      troopMaxed: troopMaxed,
      troopTotal: troops.length,
      spellMaxed: spellMaxed,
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
    var tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({
        data: tag,
        success: function() { wx.showToast({ title: '已复制标签', icon: 'success' }); }
      });
    }
  },

  onPullDownRefresh() {
    var tag1 = (this.data.tag1 || '').trim().replace(/^#/, '');
    var tag2 = (this.data.tag2 || '').trim().replace(/^#/, '');
    if (tag1 && tag2) {
      this.setData({ loading: true, error: '', compared: false });
      var self = this;
      cocDomain.getPlayerFull(tag1, { forceRefresh: true, preferCache: false }).then(function(res1) {
        return cocDomain.getPlayerFull(tag2, { forceRefresh: true, preferCache: false }).then(function(res2) {
          return [res1, res2];
        });
      }).then(function(results) {
        var r1 = results[0].data || {};
        var r2 = results[1].data || {};
        var p1 = r1.data || r1.player || r1;
        var p2 = r2.data || r2.player || r2;
        if (!p1 || !p1.tag || !p2 || !p2.tag) {
          self.setData({ error: '加载玩家数据失败', loading: false });
          return;
        }
        var n1 = self.normalizePlayer(p1);
        var n2 = self.normalizePlayer(p2);
        var h1 = n1.heroList;
        var h2 = n2.heroList;
        var allHeroNames = {};
        h1.forEach(function(h) { allHeroNames[h.name] = true; });
        h2.forEach(function(h) { allHeroNames[h.name] = true; });
        var heroCompare = Object.keys(allHeroNames).map(function(name) {
          var a = null, b = null;
          for (var i = 0; i < h1.length; i++) { if (h1[i].name === name) { a = h1[i]; break; } }
          for (var i = 0; i < h2.length; i++) { if (h2[i].name === name) { b = h2[i]; break; } }
          return {
            nameText: a ? a.nameText : (b ? b.nameText : name),
            level1: a ? a.level : 0,
            level2: b ? b.level : 0
          };
        }).sort(function(a, b) { return (b.level1 + b.level2) - (a.level1 + a.level2); });
        self.setData({ player1: n1, player2: n2, heroCompare: heroCompare, compared: true, loading: false });
      }).catch(function() {
        self.setData({ error: '加载玩家数据失败', loading: false });
      });
    }
    wx.stopPullDownRefresh();
  }
});
