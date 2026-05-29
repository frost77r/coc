// pages/debug/index/index.js
// API 调试工具 - 通过云函数代理调用 COC API

Page({
  data: {
    presets: [
      { key: 'player', label: '玩家信息', action: 'getPlayer', needTag: true },
      { key: 'clan', label: '部落信息', action: 'getClan', needTag: true },
      { key: 'clanWar', label: '当前部落战', action: 'getCurrentWar', needTag: true },
      { key: 'clanLeague', label: '当前联赛', action: 'getLeagueGroup', needTag: true },
      { key: 'clanLeagueWar', label: '联赛战争', action: 'getLeagueWar', needTag: true },
      { key: 'clanLog', label: '部落战日志', action: 'getWarLog', needTag: true },
      { key: 'clanMembers', label: '部落成员', action: 'getClanMembers', needTag: true },
      { key: 'clanSearch', label: '搜索部落', action: 'searchClans', needTag: false },
      { key: 'locations', label: '地区列表', action: 'getLocations', needTag: false },
      { key: 'leagues', label: '联赛列表', action: 'getLeagues', needTag: false },
      { key: 'goldpass', label: '金票赛季', action: 'getGoldPassSeason', needTag: false },
      { key: 'labelsClan', label: '部落标签', action: 'getClanLabels', needTag: false },
      { key: 'labelsPlayer', label: '玩家标签', action: 'getPlayerLabels', needTag: false },
      { key: 'rankings', label: '排行榜', action: 'getClanRankings', needTag: false, needLocation: true },
    ],
    selectedPreset: 0,
    tagInput: '',
    extraParams: '',
    loading: false,
    response: null,
    responseText: '',
    error: '',
    history: [],
    showHistory: false
  },

  selectPreset(e) {
    const idx = parseInt(e.currentTarget.dataset.idx);
    this.setData({ selectedPreset: idx });
  },

  onTagInput(e) {
    this.setData({ tagInput: e.detail.value });
  },

  onParamsInput(e) {
    this.setData({ extraParams: e.detail.value });
  },

  sendRequest() {
    const { presets, selectedPreset, tagInput } = this.data;
    const preset = presets[selectedPreset];

    const data = { action: preset.action };

    if (preset.needTag) {
      let tag = tagInput.trim();
      if (!tag) {
        wx.showToast({ title: '请输入标签', icon: 'none' });
        return;
      }
      if (!tag.startsWith('#')) tag = '#' + tag;
      data.tag = tag;
    }

    // 解析额外参数
    if (this.data.extraParams) {
      try {
        const extra = JSON.parse('{' + this.data.extraParams + '}');
        Object.assign(data, extra);
      } catch (e) {
        wx.showToast({ title: '额外参数格式错误', icon: 'none' });
        return;
      }
    }

    this.setData({ loading: true, error: '', response: null, responseText: '' });

    const startTime = Date.now();

    wx.cloud.callFunction({
      name: 'cocApiService',
      data,
      success: (res) => {
        const elapsed = Date.now() - startTime;
        const result = res.result || {};
        const text = JSON.stringify(result, null, 2);

        this.setData({
          loading: false,
          response: {
            ok: !!result.ok,
            elapsed: elapsed + 'ms'
          },
          responseText: text
        });

        // 添加到历史
        const history = [{
          action: preset.action,
          tag: data.tag || '',
          time: new Date().toLocaleTimeString(),
          ok: !!result.ok
        }, ...this.data.history].slice(0, 20);
        this.setData({ history });
      },
      fail: (err) => {
        this.setData({
          loading: false,
          error: err.errMsg || '请求失败'
        });
      }
    });
  },

  copyResponse() {
    if (!this.data.responseText) return;
    wx.setClipboardData({
      data: this.data.responseText,
      success: () => wx.showToast({ title: '已复制', icon: 'success' })
    });
  },

  toggleHistory() {
    this.setData({ showHistory: !this.data.showHistory });
  },

  loadHistoryItem(e) {
    const item = e.currentTarget.dataset.item;
    // 找到对应的 preset
    const idx = this.data.presets.findIndex(p => p.action === item.action);
    if (idx >= 0) {
      this.setData({
        selectedPreset: idx,
        tagInput: item.tag || '',
        showHistory: false
      });
    }
  }
});
