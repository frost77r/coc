// pages/compare/index/index.js
// 玩家对比 - 输入两个玩家标签进行数据对比

var cocDomain = require('../../../utils/cache/domains/coc');
var bindingDomain = require('../../../utils/cache/domains/binding');
var cocI18n = require('../../../utils/cocI18n');
var iconService = require('../../../utils/cocIconService');
var formatNumber = cocI18n.formatNumber;
var translateItemName = cocI18n.translateItemName;

var SIEGE_NAMES = new Set([
  'Wall Wrecker', 'Battle Blimp', 'Stone Slammer', 'Siege Barracks',
  'Log Launcher', 'Flame Flinger', 'Battle Drill', 'Troop Launcher', 'Sky Wagon'
]);
var PET_NAMES = new Set([
  'L.A.S.S.I', 'Mighty Yak', 'Electro Owl', 'Unicorn', 'Frosty', 'Diggy',
  'Poison Lizard', 'Phoenix', 'Spirit Fox', 'Angry Jelly', 'Sneezy', 'Greedy Raven'
]);
var SUPER_OR_SQUAD_NAMES = new Set([
  'Super Barbarian', 'Super Archer', 'Super Wall Breaker', 'Super Giant',
  'Sneaky Goblin', 'Rocket Balloon', 'Super Wizard', 'Super Dragon',
  'Inferno Dragon', 'Super Minion', 'Super Valkyrie', 'Super Witch',
  'Ice Hound', 'Super Bowler', 'Super Miner', 'Super Hog Rider', 'Super Yeti',
  'Barch Squad', 'Giant Wizard Squad', 'Wall Breaker Squad', 'Minion Squad',
  'Balloon Squad', 'Golem Witch Squad', 'Hog Rider Squad', 'Miner Squad',
  'Healer Squad', 'P.E.K.K.A Titan Squad', 'Dragons Squad', 'Baby Dragon Squad'
]);

Page({
  data: {
    tag1: '',
    tag2: '',
    boundPlayers: [],
    quickTab: 'bound',
    clanTag: '',
    clanName: '',
    clanMembers: [],
    loadingClanMembers: false,
    loading: false,
    error: '',
    player1: null,
    player2: null,
    compared: false
  },

  onLoad() {
    var self = this;
    iconService.initIconManifest({ backgroundRefresh: true }).catch(function() {});
    bindingDomain.getPlayers({ preferCache: true }).then(function(res) {
      var list = (res && Array.isArray(res.data)) ? res.data : [];
      var def = list.find(function(p) { return p && p.isDefault && p.clanTag; }) || list.find(function(p) { return p && p.clanTag; });
      var patch = {};
      if (list.length > 0) patch.boundPlayers = list;
      if (def && def.clanTag) {
        patch.clanTag = def.clanTag;
        patch.clanName = def.clanName || '';
      }
      if (Object.keys(patch).length > 0) self.setData(patch);
      if (!patch.clanTag) {
        bindingDomain.getClans({ preferCache: true }).then(function(cRes) {
          var clans = (cRes && Array.isArray(cRes.data)) ? cRes.data : [];
          var dc = clans.find(function(c) { return c && c.isDefault; }) || clans[0];
          if (dc && dc.clanTag) {
            var nextPatch = { clanTag: dc.clanTag, clanName: dc.clanName || '' };
            if (list.length === 0) nextPatch.quickTab = 'clan';
            self.setData(nextPatch, function() {
              if (list.length === 0) self._loadClanMembers();
            });
          }
        }).catch(function() {});
      }
    }).catch(function() {});
  },

  onSwitchQuickTab(e) {
    var tab = e.currentTarget.dataset.tab;
    if (!tab || tab === this.data.quickTab) return;
    this.setData({ quickTab: tab });
    if (tab === 'clan' && this.data.clanMembers.length === 0 && !this.data.loadingClanMembers) {
      this._loadClanMembers();
    }
  },

  _loadClanMembers() {
    var self = this;
    var clanTag = this.data.clanTag;
    if (!clanTag) {
      wx.showToast({ title: '暂无默认部落', icon: 'none' });
      return;
    }
    this.setData({ loadingClanMembers: true });
    cocDomain.getClanMembers(clanTag, { preferCache: true }).then(function(res) {
      var data = res && res.data;
      var items = (data && Array.isArray(data.items)) ? data.items : (Array.isArray(data) ? data : []);
      var members = items.map(function(m) {
        return {
          tag: m.tag,
          name: m.name || m.tag,
          townHallLevel: m.townHallLevel || m.townhallLevel || 0
        };
      });
      self.setData({ clanMembers: members, loadingClanMembers: false });
    }).catch(function() {
      self.setData({ loadingClanMembers: false });
      wx.showToast({ title: '读取部落成员失败', icon: 'none' });
    });
  },

  onQuickFillPlayer(e) {
    var tag = e.currentTarget.dataset.tag;
    if (!tag) return;
    if (!this.data.tag1 || this.data.tag1 === tag) {
      this.setData({ tag1: tag });
    } else if (!this.data.tag2 || this.data.tag2 === tag) {
      this.setData({ tag2: tag });
    } else {
      this.setData({ tag2: tag });
    }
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

  _doCompare(tag1, tag2, extraOpts) {
    var self = this;
    var opts = Object.assign({
      preferCache: true,
      forceRefresh: false
    }, extraOpts || {});

    return Promise.all([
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
          name: name,
          nameText: a ? a.nameText : (b ? b.nameText : name),
          iconUrl: iconService.getHeroIcon(name),
          level1: a ? a.level : 0,
          level2: b ? b.level : 0
        };
      }).sort(function(a, b) { return (b.level1 + b.level2) - (a.level1 + a.level2); });

      self.setData({
        player1: n1,
        player2: n2,
        hasCn: !!(n1.isCn || n2.isCn),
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

    var allHomeTroops = (p.troops || []).filter(function(t) { return t.village === 'home' || !t.village; });
    var troops = allHomeTroops.filter(function(t) {
      return !SIEGE_NAMES.has(t.name) && !PET_NAMES.has(t.name) && !SUPER_OR_SQUAD_NAMES.has(t.name);
    });
    var troopMaxed = troops.filter(function(t) { return t.maxLevel > 0 && t.level >= t.maxLevel; }).length;

    var sieges = allHomeTroops.filter(function(t) { return SIEGE_NAMES.has(t.name); });
    var siegeMaxed = sieges.filter(function(t) { return t.maxLevel > 0 && t.level >= t.maxLevel; }).length;

    var pets = allHomeTroops.filter(function(t) { return PET_NAMES.has(t.name); });
    var petMaxed = pets.filter(function(t) { return t.maxLevel > 0 && t.level >= t.maxLevel; }).length;

    var equipment = (p.heroEquipment || []).filter(function(eq) { return eq.village === 'home' || !eq.village; });
    var equipmentMaxed = equipment.filter(function(eq) { return eq.maxLevel > 0 && eq.level >= eq.maxLevel; }).length;

    var spells = (p.spells || []).filter(function(s) { return s.village === 'home' || !s.village; });
    var spellMaxed = spells.filter(function(s) { return s.maxLevel > 0 && s.level >= s.maxLevel; }).length;

    // 英雄列表（排序：按等级降序）
    var heroList = heroes.map(function(h) {
      return Object.assign({}, h, {
        nameText: translateItemName(h.name),
        gap: (h.maxLevel || 0) - (h.level || 0)
      });
    }).sort(function(a, b) { return b.level - a.level; });

    var isCn = !!(p.isCn || p.region === 'cn');
    return {
      isCn: isCn,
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
      clanName: isCn ? '国服 JSON' : ((p.clan && p.clan.name) || ''),
      leagueName: (p.league && p.league.name) || '无',
      heroTotal: heroTotal,
      heroMax: heroMax,
      heroList: heroList,
      troopMaxed: troopMaxed,
      troopTotal: troops.length,
      spellMaxed: spellMaxed,
      spellTotal: spells.length,
      equipmentMaxed: equipmentMaxed,
      equipmentTotal: equipment.length,
      petMaxed: petMaxed,
      petTotal: pets.length,
      siegeMaxed: siegeMaxed,
      siegeTotal: sieges.length,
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
    if (tag1 && tag2 && tag1 !== tag2) {
      this.setData({ loading: true, error: '', compared: false });
      this._doCompare(tag1, tag2, { forceRefresh: true, preferCache: false })
        .finally(function() { wx.stopPullDownRefresh(); });
    } else {
      wx.stopPullDownRefresh();
    }
  }
});
