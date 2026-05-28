Page({
  data: {
    loading: true,
    canManage: false,
    season: '',
    manageableClans: [],
    currentEvent: null,
    noteTemplates: [],

    // 表单
    title: '',
    description: '',
    selectedClanTags: [],
    showTemplatePanel: false,
    templateTitle: '',

    // 提交
    submitting: false
  },

  onLoad() {
    this.loadSetupStatus();
  },

  loadSetupStatus() {
    this.setData({ loading: true });
    wx.cloud.callFunction({
      name: 'leagueService',
      data: { action: 'getLeagueSetupStatus' },
      success: (res) => {
        if (res.result && res.result.ok) {
          const { season, canManage, manageableClans, currentEvent, noteTemplates } = res.result;
          const selectedClanTags = currentEvent
            ? (currentEvent.clanTags || [])
            : manageableClans.map(c => c.clanTag);

          let title = '';
          if (currentEvent) {
            title = currentEvent.title || '';
          } else if (canManage && manageableClans.length > 0) {
            const now = new Date();
            const month = now.getMonth() + 1;
            title = (manageableClans[0].clanName || '部落') + month + '月联赛';
          }

          this.setData({
            season,
            canManage,
            manageableClans,
            currentEvent,
            noteTemplates,
            selectedClanTags,
            title,
            description: currentEvent ? (currentEvent.description || '') : '',
            loading: false
          });
        } else {
          this.setData({ loading: false, canManage: false });
        }
      },
      fail: () => {
        this.setData({ loading: false });
        wx.showToast({ title: '加载失败', icon: 'none' });
      }
    });
  },

  onTitleInput(e) {
    this.setData({ title: e.detail.value });
  },

  onDescInput(e) {
    this.setData({ description: e.detail.value });
  },

  onTemplateTitleInput(e) {
    this.setData({ templateTitle: e.detail.value });
  },

  toggleClan(e) {
    const tag = e.currentTarget.dataset.tag;
    const selected = this.data.selectedClanTags.slice();
    const idx = selected.indexOf(tag);
    if (idx >= 0) {
      selected.splice(idx, 1);
    } else {
      selected.push(tag);
    }
    this.setData({ selectedClanTags: selected });
  },

  toggleTemplatePanel() {
    this.setData({ showTemplatePanel: !this.data.showTemplatePanel });
  },

  applyTemplate(e) {
    const content = e.currentTarget.dataset.content || '';
    this.setData({
      description: content,
      showTemplatePanel: false
    });
    wx.showToast({ title: '已填入', icon: 'success', duration: 800 });
  },

  deleteTemplate(e) {
    const id = e.currentTarget.dataset.id;
    wx.showModal({
      title: '确认删除',
      content: '确定删除这条常用备注？',
      success: (res) => {
        if (res.confirm) {
          wx.cloud.callFunction({
            name: 'leagueService',
            data: { action: 'deleteNoteTemplate', templateId: id },
            success: (r) => {
              if (r.result && r.result.ok) {
                const noteTemplates = this.data.noteTemplates.filter(t => t._id !== id);
                this.setData({ noteTemplates });
                wx.showToast({ title: '已删除', icon: 'success' });
              }
            }
          });
        }
      }
    });
  },

  saveAsTemplate() {
    const content = this.data.description.trim();
    if (!content) {
      wx.showToast({ title: '备注内容为空', icon: 'none' });
      return;
    }
    this.setData({ showTemplatePanel: true, templateTitle: this.data.title || '常用备注' });
  },

  doSaveTemplate() {
    const content = this.data.description.trim();
    const title = this.data.templateTitle.trim() || '常用备注';
    if (!content) return;

    wx.cloud.callFunction({
      name: 'leagueService',
      data: {
        action: 'saveNoteTemplate',
        title: title,
        content: content
      },
      success: (res) => {
        if (res.result && res.result.ok) {
          const newTemplate = res.result.template;
          const noteTemplates = [newTemplate].concat(this.data.noteTemplates);
          this.setData({ noteTemplates, showTemplatePanel: false });
          wx.showToast({ title: '已保存', icon: 'success' });
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '保存失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      }
    });
  },

  cancelTemplatePanel() {
    this.setData({ showTemplatePanel: false });
  },

  submitForm() {
    const { title, description, selectedClanTags, season, currentEvent } = this.data;

    if (!title.trim()) {
      wx.showToast({ title: '请输入联赛名称', icon: 'none' });
      return;
    }
    if (selectedClanTags.length === 0) {
      wx.showToast({ title: '请至少选择一个联赛部落', icon: 'none' });
      return;
    }

    this.setData({ submitting: true });

    wx.cloud.callFunction({
      name: 'leagueService',
      data: {
        action: 'openMonthlyLeague',
        season: season,
        title: title.trim(),
        description: description.trim(),
        clanTags: selectedClanTags
      },
      success: (res) => {
        if (res.result && res.result.ok) {
          const app = getApp();
          app.globalData.needReloadWar = true;
          const msg = res.result.updated ? '联赛设置已更新' : '联赛已开启';
          wx.showToast({ title: msg, icon: 'success' });
          setTimeout(() => {
            wx.navigateBack();
          }, 1200);
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '操作失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: () => {
        this.setData({ submitting: false });
      }
    });
  },

  goToBind() {
    wx.navigateTo({ url: '/pages/village/bind/bind' });
  }
});
