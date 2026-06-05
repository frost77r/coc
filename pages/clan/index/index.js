// utils
const { getClanBadgeUrl } = require('../../../utils/cocFormat');
const { SELECTED_CLAN_TAG } = require('../../../utils/storageKeys');

Page({
  data: {
    loadedOnce: false,

    // 部落
    clanTag: '',
    clanName: '',
    clanLevel: 0,
    clanBadgeUrl: '',
    warLeagueNameText: '',

    // 部落组上下文（联赛入口需要）
    currentGroupId: '',
    currentGroup: null,
    groupLoading: false,

    // 联赛核心操作
    primaryLeagueActions: [
      { title: '开启联赛', iconText: '开', desc: '首领/副首领设置本月联赛', url: '/pages/league/setup/setup' },
      { title: '我要报名', iconText: '报', desc: '填写本期联赛报名信息', url: '/pages/league/signup/signup' }
    ],

    // 联赛次级工具
    secondaryLeagueActions: [
      { title: '报名名单', iconText: '名', desc: '查看已报名成员', url: '/pages/league/manage/signups' },
      { title: '分配人员', iconText: '阵', desc: '按联赛种类分配部落', url: '/pages/league/roster/roster', disabled: false, status: '' },
      { title: '战绩统计', iconText: '统', desc: '联赛数据汇总统计', url: '/pages/league/stats/stats', disabled: false, status: '' },
      { title: '联赛段位', iconText: '段', desc: '查看联赛段位信息', disabled: true, status: '即将上线' }
    ]
  },

  onShow() {
    // 设置 tabBar 选中状态
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 2 });
    }

    this.detectClan();
    this.resolveCurrentGroupForLeague();
  },

  detectClan() {
    let clanTag = wx.getStorageSync(SELECTED_CLAN_TAG) || '';
    if (!clanTag) {
      wx.cloud.callFunction({
        name: 'accountService',
        data: { action: 'listPlayers' },
        success: (res) => {
          if (res.result && res.result.ok) {
            const defaultTag = res.result.defaultPlayerTag;
            const player = (res.result.players || []).find(p => p.playerTag === defaultTag) || (res.result.players || [])[0];
            if (player && player.clanTag) {
              clanTag = player.clanTag;
              wx.setStorageSync(SELECTED_CLAN_TAG, clanTag);
              this.setData({ clanName: player.clanName || '' });
            }
          }
          if (clanTag) {
            this.setData({ clanTag });
            this.loadClanBasicInfo(clanTag);
          } else {
            this.setData({ loadedOnce: true });
          }
        },
        fail: () => {
          this.setData({ loadedOnce: true });
        }
      });
      return;
    }
    this.setData({ clanTag });
    this.loadClanBasicInfo(clanTag);
  },

  loadClanBasicInfo(tag) {
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getClan', tag: tag },
      success: (res) => {
        if (res.result && res.result.ok && res.result.data) {
          const clan = res.result.data;
          this.setData({
            clanName: clan.name,
            clanLevel: clan.clanLevel,
            clanBadgeUrl: getClanBadgeUrl(clan),
            warLeagueNameText: clan.warLeague ? clan.warLeague.name : '未排名'
          });
        }
      }
    });
  },

  // 下拉刷新
  onPullDownRefresh() {
    if (this.data.clanTag) {
      this.loadClanBasicInfo(this.data.clanTag);
      this.resolveCurrentGroupForLeague();
    }
    setTimeout(() => wx.stopPullDownRefresh(), 1000);
  },

  onRefresh() {
    if (this.data.clanTag) {
      this.loadClanBasicInfo(this.data.clanTag);
      this.resolveCurrentGroupForLeague();
    }
    wx.showToast({ title: '已刷新', icon: 'success' });
  },

  // 切换部落
  onSwitchClan() {
    const currentTag = this.data.clanTag;
    wx.cloud.callFunction({
      name: 'clanService',
      data: { action: 'listClans' },
      success: (res) => {
        if (!res.result || !res.result.ok) {
          wx.showToast({ title: '获取部落列表失败', icon: 'none' });
          return;
        }
        const clans = res.result.clans || [];
        const candidates = clans.filter(c => c.clanTag !== currentTag);
        if (!candidates.length) {
          wx.showToast({ title: '当前暂无可切换部落', icon: 'none' });
          return;
        }
        wx.showActionSheet({
          itemList: candidates.map(c => {
            const name = c.clanName || '未命名部落';
            const tag = c.clanTag || '';
            const level = c.clanLevel ? ' · Lv' + c.clanLevel : '';
            return name + ' ' + tag + level;
          }),
          success: (sheetRes) => {
            const selected = candidates[sheetRes.tapIndex];
            this._setDefaultClan(selected);
          }
        });
      },
      fail: () => {
        wx.showToast({ title: '请求失败', icon: 'none' });
      }
    });
  },

  _setDefaultClan(clanInfo) {
    if (!clanInfo.clanTag) return;
    wx.setStorageSync(SELECTED_CLAN_TAG, clanInfo.clanTag);
    this.setData({
      clanTag: clanInfo.clanTag,
      clanName: clanInfo.clanName || '',
      loadedOnce: false
    });
    this.detectClan();
    this.resolveCurrentGroupForLeague();
    wx.showToast({ title: '已切换至 ' + (clanInfo.clanName || clanInfo.clanTag), icon: 'none' });
  },

  // 获取当前部落组
  resolveCurrentGroupForLeague() {
    if (!this.data.clanTag) return;
    this.setData({ groupLoading: true });
    
    wx.cloud.callFunction({
      name: 'leagueService',
      data: { action: 'getClanGroup', clanTag: this.data.clanTag },
      success: (res) => {
        if (res.result && res.result.ok && res.result.group) {
          const group = res.result.group;
          this.setData({
            currentGroupId: group._id,
            currentGroup: group,
            groupLoading: false
          });
        } else {
          this.setData({
            currentGroupId: '',
            currentGroup: null,
            groupLoading: false
          });
        }
      },
      fail: () => {
        this.setData({ groupLoading: false });
      }
    });
  },

  // 跳转工具
  onLeagueActionTap(e) {
    const url = e.currentTarget.dataset.url;
    const disabled = e.currentTarget.dataset.disabled;
    if (disabled) {
      wx.showToast({ title: '功能即将上线', icon: 'none' });
      return;
    }
    if (!url) return;
    const groupId = this.data.currentGroupId;
    const clanTag = this.data.clanTag;
    let finalUrl = url;
    if (finalUrl.indexOf('?') > -1) {
      finalUrl += `&groupId=${groupId}&clanTag=${encodeURIComponent(clanTag)}`;
    } else {
      finalUrl += `?groupId=${groupId}&clanTag=${encodeURIComponent(clanTag)}`;
    }
    wx.navigateTo({ url: finalUrl });
  }
});
