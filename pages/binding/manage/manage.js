const { translateWarLeagueName } = require('../../../utils/cocI18n');

Page({
  data: {
    activeTab: 'player',
    loading: true,
    players: [],
    clans: [],
    defaultPlayerTag: '',
    defaultClanTag: ''
  },

  onLoad(options) {
    const tab = options.tab;
    if (tab === 'player' || tab === 'clan') {
      this.setData({ activeTab: tab });
    }
    this.loadData();
  },

  onShow() {
    this.loadData();
  },

  loadData() {
    this.setData({ loading: true });
    this.loadPlayers();
    this.loadClans();
  },

  loadPlayers() {
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'listPlayers' },
      success: (res) => {
        if (res.result && res.result.ok) {
          const players = (res.result.players || []).map(p => {
            let leagueIconUrl = p.leagueIconUrl;
            if (!leagueIconUrl && p.rawPlayerSnapshot) {
              const snapshot = p.rawPlayerSnapshot;
              if (snapshot.leagueTier && snapshot.leagueTier.iconUrls) {
                leagueIconUrl = snapshot.leagueTier.iconUrls.small || snapshot.leagueTier.iconUrls.large || '';
              } else if (snapshot.league && snapshot.league.iconUrls) {
                leagueIconUrl = snapshot.league.iconUrls.small || snapshot.league.iconUrls.tiny || '';
              }
            }
            return {
              ...p,
              leagueIconUrl,
              bindTypeText: p.bindTypeText || (p.verified ? '已认证' : '关注'),
              bindTypeClass: p.bindType === 'bind' && p.verified ? 'bound' : 'follow',
              isDefault: p.playerTag === res.result.defaultPlayerTag
            };
          });
          
          // 排序逻辑：默认账号 > 已认证绑定 > 关注
          players.sort((a, b) => {
            if (a.isDefault) return -1;
            if (b.isDefault) return 1;
            if (a.bindType === 'bind' && b.bindType !== 'bind') return -1;
            if (a.bindType !== 'bind' && b.bindType === 'bind') return 1;
            return (b.updatedAt || 0) - (a.updatedAt || 0);
          });

          this.setData({
            players,
            defaultPlayerTag: res.result.defaultPlayerTag || '',
            loading: false
          });
        }
      },
      fail: () => {
        this.setData({ loading: false });
      }
    });
  },

  loadClans() {
    wx.cloud.callFunction({
      name: 'clanService',
      data: { action: 'listClans' },
      success: (res) => {
        if (res.result && res.result.ok) {
          const clans = (res.result.clans || []).map(c => {
            let warLeagueTrans = c.warLeague;
            if (warLeagueTrans && typeof warLeagueTrans === 'object' && warLeagueTrans.name) {
              warLeagueTrans = translateWarLeagueName(warLeagueTrans.name) || warLeagueTrans.name;
            } else if (warLeagueTrans && typeof warLeagueTrans === 'string') {
              warLeagueTrans = translateWarLeagueName(warLeagueTrans) || warLeagueTrans;
            }
            return {
              ...c,
              warLeague: warLeagueTrans,
              typeText: c.type === 'manage' ? '管理' : '关注',
              typeClass: c.type === 'manage' ? 'manage' : 'follow',
              isDefault: c.clanTag === res.result.defaultClanTag
            };
          });

          // 排序逻辑：默认部落 > 管理 > 关注
          clans.sort((a, b) => {
            if (a.isDefault) return -1;
            if (b.isDefault) return 1;
            if (a.type === 'manage' && b.type !== 'manage') return -1;
            if (a.type !== 'manage' && b.type === 'manage') return 1;
            return 0;
          });

          this.setData({
            clans,
            defaultClanTag: res.result.defaultClanTag || ''
          });
        }
      }
    });
  },

  // Tab 切换
  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    this.setData({ activeTab: tab });
  },

  // 设为默认账号
  setDefaultPlayer(e) {
    const { tag } = e.currentTarget.dataset;
    wx.showLoading({ title: '设置中...' });
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'setDefaultPlayer', playerTag: tag },
      success: (res) => {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '已设为默认', icon: 'success' });
          this.loadPlayers();
        } else {
          wx.showToast({ title: '设置失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      }
    });
  },

  // 刷新账号
  refreshPlayer(e) {
    const { tag } = e.currentTarget.dataset;
    wx.showLoading({ title: '刷新中...' });
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'syncPlayer', playerTag: tag },
      success: (res) => {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '刷新成功', icon: 'success' });
          this.loadPlayers();
        } else {
          wx.showToast({ title: '刷新失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      }
    });
  },

  // 删除账号确认
  confirmDeletePlayer(e) {
    const { tag, name } = e.currentTarget.dataset;
    wx.showModal({
      title: '删除账号',
      content: `确定删除 ${name || tag} 吗？`,
      confirmText: '删除',
      confirmColor: '#EF4444',
      success: (res) => {
        if (res.confirm) {
          this.deletePlayer(tag);
        }
      }
    });
  },

  // 执行删除账号
  deletePlayer(tag) {
    wx.showLoading({ title: '删除中...' });
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'removePlayer', playerTag: tag },
      success: (res) => {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '删除成功', icon: 'success' });
          this.loadPlayers();
        } else {
          wx.showToast({ title: '删除失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      }
    });
  },

  // 设为默认部落
  setDefaultClan(e) {
    const { tag } = e.currentTarget.dataset;
    wx.showLoading({ title: '设置中...' });
    wx.cloud.callFunction({
      name: 'clanService',
      data: { action: 'setDefaultClan', clanTag: tag },
      success: (res) => {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '已设为默认', icon: 'success' });
          this.loadClans();
        } else {
          wx.showToast({ title: '设置失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      }
    });
  },

  // 刷新部落
  refreshClan(e) {
    const { tag } = e.currentTarget.dataset;
    wx.showLoading({ title: '刷新中...' });
    wx.cloud.callFunction({
      name: 'clanService',
      data: { action: 'syncClan', clanTag: tag },
      success: (res) => {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '刷新成功', icon: 'success' });
          this.loadClans();
        } else {
          wx.showToast({ title: '刷新失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      }
    });
  },

  // 删除部落确认
  confirmDeleteClan(e) {
    const { tag, name, type } = e.currentTarget.dataset;
    const title = type === 'manage' ? '解除管理部落' : '取消关注部落';
    wx.showModal({
      title: title,
      content: `确定移除 ${name || tag} 吗？`,
      confirmText: '移除',
      confirmColor: '#EF4444',
      success: (res) => {
        if (res.confirm) {
          this.deleteClan(tag);
        }
      }
    });
  },

  // 执行删除部落
  deleteClan(tag) {
    wx.showLoading({ title: '删除中...' });
    wx.cloud.callFunction({
      name: 'clanService',
      data: { action: 'removeClan', clanTag: tag },
      success: (res) => {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '已移除', icon: 'success' });
          this.loadClans();
        } else {
          wx.showToast({ title: '操作失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      }
    });
  },

  // 跳转玩家详情
  goPlayerDetail(e) {
    const { tag } = e.currentTarget.dataset;
    if (tag) {
      wx.navigateTo({
        url: `/pages/player/detail/detail?tag=${encodeURIComponent(tag)}`
      });
    }
  },

  // 跳转部落详情
  goClanDetail(e) {
    const { tag } = e.currentTarget.dataset;
    if (tag) {
      wx.navigateTo({
        url: `/pages/clan/detail/detail?tag=${encodeURIComponent(tag)}`
      });
    }
  },

  // 复制标签
  copyTag(e) {
    const tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({
        data: tag,
        success: () => {
          wx.showToast({ title: '标签已复制', icon: 'success' });
        }
      });
    }
  },

  // 跳转新增账号
  goAddPlayer() {
    wx.navigateTo({ url: '/pages/binding/add/index?type=player' });
  },

  // 跳转新增部落
  goAddClan() {
    wx.navigateTo({ url: '/pages/binding/add/index?type=clan' });
  },

  onShareAppMessage() {
    return { title: 'COC万能助手 - 我的绑定', path: '/pages/me/index/index' };
  }
});
