const { callApi } = require('../../../utils/api');
var leagueDomain = require('../../../utils/cache/domains/league');
var cocDomain = require('../../../utils/cache/domains/coc');

Page({
  data: {
    clanTag: '', clanName: '', title: '', description: '',
    season: '', maxPlayers: 50, leaguePreference: 'both',
    loading: false, loadingClan: false,
    editMode: false, eventId: ''
  },

  onLoad(options) {
    var now = new Date();
    var season = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
    this.setData({ season: season });

    if (options && options.id) {
      this.setData({ editMode: true, eventId: options.id });
      this.loadEvent(options.id);
    } else {
      var defaultClan = wx.getStorageSync('defaultClan');
      if (defaultClan && defaultClan.clanTag) {
        this.setData({ clanTag: defaultClan.clanTag, clanName: defaultClan.clanName || '' });
      }
    }
  },

  loadEvent: function(eventId) {
    var self = this;
    leagueDomain.getEvent(eventId, { preferCache: true, forceRefresh: false })
      .then(function(res) {
        var evt = res.data;
        self.setData({
          clanTag: evt.clanTag, clanName: evt.clanName || '',
          title: evt.title, description: evt.description || '',
          season: evt.season, maxPlayers: evt.maxPlayers || 50,
          leaguePreference: evt.leaguePreference || 'both'
        });
      })
      .catch(function() {
        wx.showToast({ title: '加载赛事失败', icon: 'none' });
      });
  },

  onClanTagInput: function(e) { this.setData({ clanTag: e.detail.value, clanName: '' }); },
  onTitleInput: function(e) { this.setData({ title: e.detail.value }); },
  onDescriptionInput: function(e) { this.setData({ description: e.detail.value }); },
  onSeasonInput: function(e) { this.setData({ season: e.detail.value }); },
  onMaxPlayersInput: function(e) { this.setData({ maxPlayers: parseInt(e.detail.value) || 50 }); },
  setLeaguePreference: function(e) { this.setData({ leaguePreference: e.currentTarget.dataset.value }); },

  fetchClanInfo: function() {
    var self = this;
    var tag = this.data.clanTag.trim();
    if (!tag) { wx.showToast({ title: '请输入部落标签', icon: 'none' }); return; }
    if (!tag.startsWith('#')) tag = '#' + tag;

    this.setData({ loadingClan: true });
    cocDomain.getClanFull(tag, { preferCache: true, staleOnError: true })
      .then(function(res) {
        var clan = res.data;
        self.setData({ clanName: clan.name || '', clanTag: clan.tag || tag });
        wx.showToast({ title: '获取成功', icon: 'success' });
      })
      .catch(function() {
        wx.showToast({ title: '获取失败', icon: 'none' });
      })
      .then(function() {
        self.setData({ loadingClan: false });
      });
  },

  submit: function() {
    if (this.data.loading) return;
    var self = this;
    var clanTag = (this.data.clanTag || '').trim().toUpperCase();
    var title = this.data.title;
    var season = this.data.season;
    var description = this.data.description;
    var maxPlayers = this.data.maxPlayers;
    var leaguePreference = this.data.leaguePreference;

    if (!clanTag) { wx.showToast({ title: '请输入部落标签', icon: 'none' }); return; }
    if (!clanTag.startsWith('#')) clanTag = '#' + clanTag;
    if (!title.trim()) { wx.showToast({ title: '请输入赛事名称', icon: 'none' }); return; }
    if (!season.trim()) { wx.showToast({ title: '请输入赛季', icon: 'none' }); return; }

    this.setData({ loading: true, clanTag: clanTag });

    var action = this.data.editMode ? 'updateEvent' : 'createEvent';
    var data = {
      action: action, clanTag: clanTag, title: title.trim(),
      description: description.trim(), season: season.trim(),
      maxPlayers: maxPlayers, leaguePreference: leaguePreference
    };
    if (this.data.editMode) data.eventId = this.data.eventId;

    callApi('leagueService', data)
      .then(function(res) {
        if (res.result && res.result.ok) {
          // 失效联赛缓存
          leagueDomain.invalidateLeagueChanged(null, self.data.eventId);
          wx.showToast({ title: self.data.editMode ? '更新成功' : '创建成功', icon: 'success' });
          setTimeout(function() { wx.navigateBack(); }, 1500);
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '操作失败', icon: 'none' });
        }
      }, function() {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      })
      .finally(function() {
        self.setData({ loading: false });
      });
  }
});
