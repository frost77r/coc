Page({
  data: {
    clanTag: '',
    clanName: '',
    title: '',
    description: '',
    season: '',
    maxPlayers: 50,
    leaguePreference: 'both',
    loading: false,
    loadingClan: false,
    editMode: false,
    eventId: ''
  },

  onLoad(options) {
    // 自动填充当前赛季（YYYY-MM）
    const now = new Date();
    const season = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
    this.setData({ season });

    // 编辑模式
    if (options && options.id) {
      this.setData({ editMode: true, eventId: options.id });
      this.loadEvent(options.id);
    }

    // 尝试从缓存加载默认部落
    const defaultClan = wx.getStorageSync('defaultClan');
    if (defaultClan && defaultClan.clanTag) {
      this.setData({ clanTag: defaultClan.clanTag, clanName: defaultClan.clanName || '' });
    }
  },

  loadEvent(eventId) {
    wx.cloud.callFunction({
      name: 'leagueService',
      data: { action: 'getEvent', eventId: eventId },
      success: (res) => {
        if (res.result && res.result.ok) {
          const evt = res.result.event;
          this.setData({
            clanTag: evt.clanTag,
            clanName: evt.clanName || '',
            title: evt.title,
            description: evt.description || '',
            season: evt.season,
            maxPlayers: evt.maxPlayers || 50,
            leaguePreference: evt.leaguePreference || 'both'
          });
        } else {
          wx.showToast({ title: '加载赛事失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      }
    });
  },

  onClanTagInput(e) {
    this.setData({ clanTag: e.detail.value, clanName: '' });
  },

  onTitleInput(e) {
    this.setData({ title: e.detail.value });
  },

  onDescriptionInput(e) {
    this.setData({ description: e.detail.value });
  },

  onSeasonInput(e) {
    this.setData({ season: e.detail.value });
  },

  onMaxPlayersInput(e) {
    this.setData({ maxPlayers: parseInt(e.detail.value) || 50 });
  },

  setLeaguePreference(e) {
    this.setData({ leaguePreference: e.currentTarget.dataset.value });
  },

  fetchClanInfo() {
    let tag = this.data.clanTag.trim();
    if (!tag) {
      wx.showToast({ title: '请输入部落标签', icon: 'none' });
      return;
    }
    if (!tag.startsWith('#')) tag = '#' + tag;

    this.setData({ loadingClan: true });

    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getClan', tag: tag },
      success: (res) => {
        if (res.result && res.result.ok) {
          const clan = res.result.data;
          this.setData({
            clanName: clan.name || '',
            clanTag: clan.tag || tag
          });
          wx.showToast({ title: '获取成功', icon: 'success' });
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '获取失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: () => {
        this.setData({ loadingClan: false });
      }
    });
  },

  submit() {
    const { clanTag, title, season, description, maxPlayers, leaguePreference } = this.data;

    if (!clanTag.trim()) {
      wx.showToast({ title: '请输入部落标签', icon: 'none' });
      return;
    }
    if (!title.trim()) {
      wx.showToast({ title: '请输入赛事名称', icon: 'none' });
      return;
    }
    if (!season.trim()) {
      wx.showToast({ title: '请输入赛季', icon: 'none' });
      return;
    }

    this.setData({ loading: true });

    const action = this.data.editMode ? 'updateEvent' : 'createEvent';
    const data = {
      action,
      clanTag: clanTag.trim(),
      title: title.trim(),
      description: description.trim(),
      season: season.trim(),
      maxPlayers: maxPlayers,
      leaguePreference: leaguePreference
    };

    if (this.data.editMode) {
      data.eventId = this.data.eventId;
    }

    wx.cloud.callFunction({
      name: 'leagueService',
      data: data,
      success: (res) => {
        if (res.result && res.result.ok) {
          wx.showToast({ title: this.data.editMode ? '更新成功' : '创建成功', icon: 'success' });
          setTimeout(() => {
            wx.navigateBack();
          }, 1500);
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '操作失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: () => {
        this.setData({ loading: false });
      }
    });
  }
});
