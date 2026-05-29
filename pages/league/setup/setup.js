function pad2(n) {
  return String(n).padStart(2, '0');
}

function getNextMonthSeason() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return next.getFullYear() + '-' + pad2(next.getMonth() + 1);
}

function formatWarLeagueName(name) {
  const map = {
    'Unranked': '未定级',
    'Bronze League III': '青铜联赛 III',
    'Bronze League II': '青铜联赛 II',
    'Bronze League I': '青铜联赛 I',
    'Silver League III': '白银联赛 III',
    'Silver League II': '白银联赛 II',
    'Silver League I': '白银联赛 I',
    'Gold League III': '黄金联赛 III',
    'Gold League II': '黄金联赛 II',
    'Gold League I': '黄金联赛 I',
    'Crystal League III': '水晶联赛 III',
    'Crystal League II': '水晶联赛 II',
    'Crystal League I': '水晶联赛 I',
    'Master League III': '大师联赛 III',
    'Master League II': '大师联赛 II',
    'Master League I': '大师联赛 I',
    'Champion League III': '冠军联赛 III',
    'Champion League II': '冠军联赛 II',
    'Champion League I': '冠军联赛 I',
    'Titan League III': '泰坦联赛 III',
    'Titan League II': '泰坦联赛 II',
    'Titan League I': '泰坦联赛 I',
    'Legend League': '传奇联赛'
  };
  return map[name] || name || '';
}

Page({
  data: {
    loading: true,
    canManage: false,
    season: '',
    manageableClans: [],
    currentEvent: null,
    noteTemplates: [],

    // 部落组
    myGroups: [],
    currentGroup: null,
    myGroupRole: '',
    groupId: '',

    // 部落组选择
    groupSelectVisible: false,
    availableGroups: [],

    // 报名码（旧逻辑保留，页面隐藏）
    joinCode: '',
    joinToken: '',

    // 表单
    title: '',
    description: '',
    clansForDisplay: [],
    selectedClanTags: [],
    canSubmit: false,

    manualClanTag: '',
    manualClanLoading: false,

    // 模板
    showTemplatePanel: false,
    templateTitle: '',

    // 报名截止时间
    signupDeadlineDate: '',
    signupDeadlineTime: '',
    signupDeadline: '',

    // 提交
    submitting: false,
    closingLeague: false,
    submitText: '开启联赛',
    submitHintText: '请填写联赛名称、选择部落并设置截止时间',

    titleTouched: false,
    setupError: ''
  },

  onLoad(options) {
    const groupId = options && options.groupId ? options.groupId : '';
    if (groupId) {
      wx.setStorageSync('currentGroupId', groupId);
      this.setData({ groupId }, () => this.loadSetupStatus());
      return;
    }
    this.resolveCurrentGroup();
  },

  // ========== 部落组自动解析 ==========

  resolveCurrentGroup() {
    this.setData({ loading: true, setupError: '' });

    const cachedGroupId = wx.getStorageSync('currentGroupId');
    if (cachedGroupId) {
      this.setData({ groupId: cachedGroupId }, () => {
        this.loadSetupStatus({ fallbackOnInvalidGroup: true });
      });
      return;
    }

    this.loadMyGroupsForSelect();
  },

  loadMyGroupsForSelect() {
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'listMyGroups' },
      success: (res) => {
        const result = res.result || {};
        if (!result.ok) {
          this.showNoGroupError(result.message || '读取部落组失败');
          return;
        }

        const groups = result.groups || [];
        if (groups.length === 0) {
          this.showNoGroupError('你还没有加入部落组，请先创建或加入部落组');
          return;
        }

        if (groups.length === 1) {
          const gid = groups[0].groupId || groups[0]._id;
          wx.setStorageSync('currentGroupId', gid);
          this.setData({ groupId: gid, availableGroups: groups, groupSelectVisible: false }, () => this.loadSetupStatus());
          return;
        }

        // 多个部落组：让用户选择
        this.setData({ loading: false, availableGroups: groups, groupSelectVisible: true, setupError: '' });
      },
      fail: () => {
        this.showNoGroupError('读取部落组失败，请稍后重试');
      }
    });
  },

  showNoGroupError(message) {
    this.setData({
      loading: false, canManage: false, currentEvent: null,
      title: '', description: '', signupDeadline: '',
      signupDeadlineDate: '', signupDeadlineTime: '',
      noteTemplates: [], setupError: message
    });
  },

  selectAvailableGroup(e) {
    const groupId = e.currentTarget.dataset.id;
    if (!groupId) return;
    wx.setStorageSync('currentGroupId', groupId);
    this.setData({ groupId, groupSelectVisible: false, setupError: '' }, () => this.loadSetupStatus());
  },

  changeCurrentGroup() {
    wx.removeStorageSync('currentGroupId');
    this.setData({ groupId: '', currentGroup: null, currentEvent: null }, () => this.loadMyGroupsForSelect());
  },

  // ========== 加载联赛设置 ==========

  loadSetupStatus(options) {
    const opts = options || {};
    this.setData({ loading: true });
    const data = { action: 'getLeagueSetupStatus' };
    if (this.data.groupId) data.groupId = this.data.groupId;

    wx.cloud.callFunction({
      name: 'leagueService',
      data,
      success: (res) => {
        if (res.result && res.result.ok) {
          const { season, canManage, currentEvent, noteTemplates, myGroups, currentGroup, myGroupRole } = res.result;

          let title = '';
          if (currentEvent) {
            title = currentEvent.title || '';
          }

          // 新建联赛默认使用下一个月
          const nextMonthSeason = getNextMonthSeason();
          const finalSeason = currentEvent ? (currentEvent.season || season) : nextMonthSeason;

          this.setData({
            season: finalSeason,
            canManage,
            manageableClans: [],
            currentEvent,
            noteTemplates: noteTemplates || [],
            clansForDisplay: [],
            myGroups: myGroups || [],
            currentGroup: currentGroup || null,
            myGroupRole: myGroupRole || '',
            groupId: currentGroup ? currentGroup.groupId : this.data.groupId,
            selectedClanTags: [],
            title,
            titleTouched: !!currentEvent,
            description: currentEvent ? (currentEvent.description || '') : '',
            joinCode: currentEvent ? (currentEvent.joinCode || '') : '',
            joinToken: currentEvent ? (currentEvent.joinToken || '') : '',
            loading: false,
            setupError: ''
          }, () => {
            // 回填报名截止时间
            if (currentEvent && currentEvent.signupDeadline) {
              const d = new Date(currentEvent.signupDeadline);
              if (!isNaN(d.getTime())) {
                const dateStr = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
                const timeStr = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
                this.setData({
                  signupDeadlineDate: dateStr,
                  signupDeadlineTime: timeStr,
                  signupDeadline: currentEvent.signupDeadline
                });
              }
            }
            this.updateSubmitState();
            // 新建联赛时更新默认标题
            if (!currentEvent) {
              this.updateDefaultTitle();
            }
          });
        } else {
          const msg = (res.result && res.result.message) || '加载失败';
          // 缓存 groupId 失效时回退到重新选择
          if (opts.fallbackOnInvalidGroup && (
            msg.includes('不是该部落组成员') ||
            msg.includes('不存在') ||
            msg.includes('停用')
          )) {
            wx.removeStorageSync('currentGroupId');
            this.setData({ groupId: '' }, () => this.loadMyGroupsForSelect());
            return;
          }
          this.showNoGroupError(msg);
        }
      },
      fail: () => {
        this.setData({
          loading: false,
          canManage: false,
          currentEvent: null,
          title: '',
          description: '',
          signupDeadline: '',
          signupDeadlineDate: '',
          signupDeadlineTime: '',
          noteTemplates: [],
          setupError: '网络请求失败'
        });
      }
    });
  },

  // ========== 建议月份 ==========

  loadSuggestedSeason() {
    const clanTags = this.data.manageableClans.map(c => c.clanTag);
    wx.cloud.callFunction({
      name: 'leagueService',
      data: { action: 'getSuggestedLeagueSeason', clanTags },
      success: (res) => {
        if (res.result && res.result.ok && res.result.suggestedSeason) {
          const suggestedSeason = res.result.suggestedSeason;
          this.setData({ season: suggestedSeason }, () => {
            this.updateDefaultTitle();
          });
        }
      }
    });
  },

  onSeasonChange(e) {
    this.setData({ season: e.detail.value }, () => {
      this.updateDefaultTitle();
    });
  },

  // 部落组选择
  selectGroup(e) {
    const groupId = e.currentTarget.dataset.id;
    wx.setStorageSync('currentGroupId', groupId);
    this.setData({ groupId });
    this.loadSetupStatus();
  },

  updateDefaultTitle() {
    if (this.data.titleTouched) return;
    const season = this.data.season;
    if (!season) return;
    const parts = season.split('-');
    const month = parseInt(parts[1], 10);
    const groupName = this.data.currentGroup
      ? (this.data.currentGroup.name || '部落')
      : '部落';
    this.setData({ title: groupName + month + '月联赛' });
  },

  updateSubmitState() {
    const hasDeadline = !!this.data.signupDeadline;
    let submitHintText = '';
    if (!this.data.title.trim()) {
      submitHintText = '请填写联赛名称';
    } else if (!hasDeadline) {
      submitHintText = '请选择报名截止时间';
    } else {
      submitHintText = '配置完成后，成员即可通过报名入口提交信息';
    }
    const canSubmit = !!this.data.title.trim()
      && hasDeadline
      && !this.data.submitting
      && !this.data.closingLeague;
    this.setData({ canSubmit, submitHintText });
    this.updateSubmitText();
  },

  updateSubmitText() {
    let submitText = this.data.currentEvent ? '保存设置' : '开启联赛';
    if (this.data.submitting) {
      submitText = this.data.currentEvent ? '保存中...' : '开启中...';
    }
    this.setData({ submitText });
  },

  onTitleInput(e) {
    this.setData({ title: e.detail.value, titleTouched: true }, () => this.updateSubmitState());
  },

  onDescInput(e) {
    this.setData({ description: e.detail.value });
  },

  // ========== 报名截止时间 ==========

  onDeadlineDateChange(e) {
    const date = e.detail.value;
    this.setData({ signupDeadlineDate: date }, () => this.updateSignupDeadline());
  },

  onDeadlineTimeChange(e) {
    const time = e.detail.value;
    this.setData({ signupDeadlineTime: time }, () => this.updateSignupDeadline());
  },

  updateSignupDeadline() {
    const { signupDeadlineDate, signupDeadlineTime } = this.data;
    if (signupDeadlineDate && signupDeadlineTime) {
      const iso = new Date(signupDeadlineDate + 'T' + signupDeadlineTime + ':00').toISOString();
      this.setData({ signupDeadline: iso }, () => this.updateSubmitState());
    } else {
      this.setData({ signupDeadline: '' }, () => this.updateSubmitState());
    }
  },

  onTemplateTitleInput(e) {
    this.setData({ templateTitle: e.detail.value });
  },

  // ========== 部落选择 ==========
  // 旧逻辑：首领先选择联赛部落，当前页面已隐藏，不再调用

  toggleClan(e) {
    const tag = e.currentTarget.dataset.tag;
    const clansForDisplay = this.data.clansForDisplay.map(c => {
      if (c.clanTag === tag) {
        return { ...c, selected: !c.selected };
      }
      return c;
    });
    const selectedClanTags = clansForDisplay.filter(c => c.selected).map(c => c.clanTag);
    this.setData({ clansForDisplay, selectedClanTags }, () => this.updateSubmitState());
  },

  // ========== 手动添加部落 ==========
  // 旧逻辑：手动添加联赛部落，当前页面已隐藏，不再调用

  onManualClanTagInput(e) {
    this.setData({ manualClanTag: e.detail.value });
  },

  addManualClan() {
    let tag = this.data.manualClanTag.trim();
    if (!tag) {
      wx.showToast({ title: '请输入部落标签', icon: 'none' });
      return;
    }
    if (!tag.startsWith('#')) tag = '#' + tag;
    tag = tag.toUpperCase();

    // 检查是否已存在
    const existing = this.data.clansForDisplay.find(c => c.clanTag === tag);
    if (existing) {
      if (!existing.selected) {
        const clansForDisplay = this.data.clansForDisplay.map(c => {
          if (c.clanTag === tag) return { ...c, selected: true };
          return c;
        });
        const selectedClanTags = clansForDisplay.filter(c => c.selected).map(c => c.clanTag);
        this.setData({ clansForDisplay, selectedClanTags, manualClanTag: '' }, () => this.updateSubmitState());
      }
      wx.showToast({ title: '已添加该部落', icon: 'success' });
      return;
    }

    this.setData({ manualClanLoading: true });

    wx.cloud.callFunction({
      name: 'leagueService',
      data: { action: 'fetchClanForLeague', clanTag: tag },
      success: (res) => {
        if (res.result && res.result.ok && res.result.clan) {
          const clan = res.result.clan;
          const newClan = {
            ...clan,
            selected: true,
            warLeagueNameText: formatWarLeagueName(clan.warLeagueName)
          };
          const clansForDisplay = this.data.clansForDisplay.concat([newClan]);
          const selectedClanTags = clansForDisplay.filter(c => c.selected).map(c => c.clanTag);
          this.setData({
            clansForDisplay,
            selectedClanTags,
            manualClanTag: ''
          }, () => this.updateSubmitState());
          wx.showToast({ title: '已添加 ' + clan.clanName, icon: 'success' });
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '部落不存在或标签错误', icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: () => {
        this.setData({ manualClanLoading: false });
      }
    });
  },

  // ========== 模板 ==========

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

  // ========== 提交 ==========

  submitForm() {
    if (this.data.submitting) return;

    const { title, description, season, currentEvent } = this.data;

    if (!title.trim()) {
      wx.showToast({ title: '请输入联赛名称', icon: 'none' });
      return;
    }
    if (!this.data.signupDeadline) {
      wx.showToast({ title: '请选择报名截止时间', icon: 'none' });
      return;
    }
    // 校验截止时间必须在未来
    const deadlineDate = new Date(this.data.signupDeadline);
    if (isNaN(deadlineDate.getTime()) || deadlineDate <= new Date()) {
      wx.showToast({ title: '报名截止时间必须在未来', icon: 'none' });
      return;
    }

    this.setData({ submitting: true }, () => {
      this.updateSubmitState();
    });

    // 旧逻辑：首领选择联赛部落，当前改为固定意向，clanTags/clans 传空
    const submitData = {
      action: 'openMonthlyLeague',
      eventId: this.data.currentEvent ? this.data.currentEvent._id : '',
      season: season,
      title: title.trim(),
      description: description.trim(),
      clanTags: [],
      clans: [],
      signupDeadline: this.data.signupDeadline
    };
    if (this.data.groupId) submitData.groupId = this.data.groupId;

    wx.cloud.callFunction({
      name: 'leagueService',
      data: submitData,
      success: (res) => {
        if (res.result && res.result.ok) {
          const app = getApp();
          app.globalData.needReloadWar = true;

          const evt = res.result.event || {};
          this.setData({
            currentEvent: evt,
            joinCode: evt.joinCode || this.data.joinCode,
            joinToken: evt.joinToken || this.data.joinToken
          });

          const msg = res.result.updated ? '联赛设置已更新' : '联赛已开启';
          wx.showToast({ title: msg, icon: 'success' });
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '操作失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: () => {
        this.setData({ submitting: false }, () => {
          this.updateSubmitState();
          this.updateSubmitText();
        });
      }
    });
  },

  // ========== 关闭报名 ==========

  confirmCloseMonthlyLeague() {
    const evt = this.data.currentEvent;
    if (!evt || !evt._id) {
      wx.showToast({ title: '当前没有可关闭的报名', icon: 'none' });
      return;
    }

    wx.showModal({
      title: '关闭报名',
      content: '关闭后成员将不能继续报名或修改报名信息，已有报名记录会保留。确定关闭吗？',
      confirmText: '关闭',
      confirmColor: '#EF4444',
      success: (res) => {
        if (res.confirm) {
          this.closeMonthlyLeague();
        }
      }
    });
  },

  closeMonthlyLeague() {
    const evt = this.data.currentEvent;
    if (!evt || !evt._id) return;

    this.setData({ closingLeague: true }, () => this.updateSubmitState());

    wx.cloud.callFunction({
      name: 'leagueService',
      data: {
        action: 'closeMonthlyLeague',
        eventId: evt._id
      },
      success: (res) => {
        if (res.result && res.result.ok) {
          wx.showToast({ title: '报名已关闭', icon: 'success' });

          const app = getApp();
          app.globalData.needReloadWar = true;
          app.globalData.needReloadVillage = true;

          setTimeout(() => {
            wx.navigateBack();
          }, 600);
        } else {
          wx.showToast({
            title: (res.result && res.result.message) || '关闭失败',
            icon: 'none'
          });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: () => {
        this.setData({ closingLeague: false }, () => this.updateSubmitState());
      }
    });
  },

  // ========== 报名码操作 ==========

  copyJoinCode() {
    wx.setClipboardData({
      data: this.data.joinCode,
      success: () => {
        wx.showToast({ title: '报名码已复制', icon: 'success' });
      }
    });
  },

  copyJoinLink() {
    const path = `/pages/league/signup/signup?eventId=${this.data.currentEvent._id}&joinToken=${this.data.joinToken}`;
    wx.setClipboardData({
      data: path,
      success: () => {
        wx.showToast({ title: '报名链接已复制', icon: 'success' });
      }
    });
  },

  copyJoinCodeText() {
    const text = `【${this.data.currentEvent.title || '联赛报名'}】\n报名码：${this.data.joinCode}\n在小程序中输入报名码即可报名`;
    wx.setClipboardData({
      data: text,
      success: () => {
        wx.showToast({ title: '已复制，可粘贴到群聊', icon: 'success' });
      }
    });
  },

  regenerateJoinCode() {
    if (!this.data.currentEvent) return;
    wx.showModal({
      title: '确认',
      content: '重新生成报名码后，旧的报名码和链接将失效。确定继续？',
      success: (res) => {
        if (res.confirm) {
          wx.cloud.callFunction({
            name: 'leagueService',
            data: {
              action: 'regenerateJoinCode',
              eventId: this.data.currentEvent._id
            },
            success: (r) => {
              if (r.result && r.result.ok) {
                this.setData({
                  joinCode: r.result.joinCode,
                  joinToken: r.result.joinToken
                });
                wx.showToast({ title: '报名码已更新', icon: 'success' });
              } else {
                wx.showToast({ title: (r.result && r.result.message) || '操作失败', icon: 'none' });
              }
            },
            fail: () => {
              wx.showToast({ title: '网络请求失败', icon: 'none' });
            }
          });
        }
      }
    });
  },

  goBack() {
    wx.navigateBack();
  },

  goToBind() {
    wx.navigateTo({ url: '/pages/village/bind/bind' });
  },

  goToGroupList() {
    wx.navigateTo({ url: '/pages/group/index/index' });
  }
});
