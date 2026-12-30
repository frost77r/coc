const { callApi } = require('../../../utils/api');

function formatRel(ts) {
  if (!ts) return '尚未上报';
  var diff = Math.max(0, Math.floor((Date.now() - Number(ts)) / 1000));
  if (diff < 60) return '刚刚';
  if (diff < 3600) return Math.floor(diff / 60) + ' 分钟前';
  if (diff < 86400) return Math.floor(diff / 3600) + ' 小时前';
  return Math.floor(diff / 86400) + ' 天前';
}

function phaseText(p) {
  if (p === 'prep_day') return '准备日';
  if (p === 'battle_day') return '战斗中';
  if (p === 'war_ended') return '已结束';
  return '未知';
}

function visibilityLabel(v) {
  if (v === 'public') return '公开可见';
  if (v === 'private') return '仅管理员';
  return '凭邀请码';
}

function decorateClan(c) {
  var latest = c.latest || null;
  return Object.assign({}, c, {
    visibilityText: visibilityLabel(c.visibility),
    phaseText: latest ? phaseText(latest.phase) : '暂无数据',
    scoreText: latest && latest.ourStars !== null && latest.ourStars !== undefined
      ? (latest.ourStars + ' - ' + (latest.oppStars || 0))
      : '',
    updatedText: latest && latest.capturedAt ? formatRel(latest.capturedAt) : '暂无上报'
  });
}

function decorateDevice(d) {
  var list = Array.isArray(d.allowedClans) ? d.allowedClans : [];
  return Object.assign({}, d, {
    statusText: d.status === 'enabled' ? '启用中' : '已停用',
    lastSeenText: d.lastSeenAt ? (formatRel(d.lastSeenAt) + (d.lastClanTag ? (' · ' + d.lastClanTag) : '')) : '尚未上报',
    allowedText: list.length > 0 ? list.join(', ') : '自动识别本机轮切部落'
  });
}

Page({
  data: {
    loading: true,
    devices: [],
    myClans: [],
    joinedClans: [],
    unclaimedClans: [],
    // 一次性 Token 弹窗
    tokenModalVisible: false,
    tokenModalTitle: '',
    tokenModalValue: '',
    // 通用输入弹窗（新建/编辑设备、绑定部落、输入邀请码）
    formModalVisible: false,
    formMode: '', // createDevice | editDevice | bindClan | joinCode
    formTitle: '',
    formDeviceId: 0,
    formField1Label: '',
    formField1Placeholder: '',
    formField1Value: '',
    formField2Label: '',
    formField2Placeholder: '',
    formField2Value: ''
  },

  onLoad() {
    this.loadOverview();
  },

  onShow() {
    if (!this.data.loading) {
      this.loadOverview(true);
    }
  },

  onPullDownRefresh() {
    this.loadOverview(true).finally(function() {
      wx.stopPullDownRefresh();
    });
  },

  loadOverview(silent) {
    var self = this;
    if (!silent) this.setData({ loading: true });
    return callApi('warMonitorService', { action: 'listMyMonitorOverview' })
      .then(function(res) {
        var r = (res && res.result) || {};
        if (!r.ok) {
          wx.showToast({ title: r.message || '加载失败', icon: 'none' });
          self.setData({ loading: false });
          return;
        }
        self.setData({
          loading: false,
          devices: (r.devices || []).map(decorateDevice),
          myClans: (r.myClans || []).map(decorateClan),
          joinedClans: (r.joinedClans || []).map(decorateClan),
          unclaimedClans: (r.unclaimedClans || []).map(decorateClan)
        });
      })
      .catch(function(err) {
        self.setData({ loading: false });
        wx.showToast({ title: (err && err.message) || '网络异常', icon: 'none' });
      });
  },

  openWar(e) {
    var tag = e.currentTarget.dataset.tag || '';
    wx.navigateTo({
      url: '/pages/currentwar/index/index?mode=monitor&tag=' + encodeURIComponent(tag)
    });
  },

  openClanDetail(e) {
    var tag = e.currentTarget.dataset.tag || '';
    wx.navigateTo({
      url: '/pages/clan/detail/detail?mode=monitor&tag=' + encodeURIComponent(tag)
    });
  },

  openCwl(e) {
    var tag = e.currentTarget.dataset.tag || '';
    wx.navigateTo({
      url: '/pages/league/stats/stats?mode=monitor&tag=' + encodeURIComponent(tag)
    });
  },

  openCnRankings() {
    wx.navigateTo({
      url: '/pages/ranking/index/index?location=cn_server'
    });
  },

  copyText(e) {
    var val = e.currentTarget.dataset.text || '';
    var tip = e.currentTarget.dataset.tip || '已复制';
    if (!val) return;
    wx.setClipboardData({
      data: String(val),
      success: function() { wx.showToast({ title: tip, icon: 'success' }); }
    });
  },

  // ---- 表单弹窗 ----
  openCreateDevice() {
    this.setData({
      formModalVisible: true,
      formMode: 'createDevice',
      formTitle: '新增云手机设备',
      formDeviceId: 0,
      formField1Label: '设备备注名',
      formField1Placeholder: '例如：游游蜂-1号机',
      formField1Value: '游游蜂云手机',
      formField2Label: '允许部落白名单（留空自动识别本机轮切部落）',
      formField2Placeholder: '多个用逗号分隔，如 #2QUC0000R, #2CYC99999',
      formField2Value: ''
    });
  },

  openEditDevice(e) {
    var idx = Number(e.currentTarget.dataset.index);
    var d = this.data.devices[idx];
    if (!d) return;
    this.setData({
      formModalVisible: true,
      formMode: 'editDevice',
      formTitle: '编辑云手机设备',
      formDeviceId: d.id,
      formField1Label: '设备备注名',
      formField1Placeholder: '例如：游游蜂-1号机',
      formField1Value: d.name || '',
      formField2Label: '允许部落白名单（留空自动识别本机轮切部落）',
      formField2Placeholder: '多个用逗号分隔，如 #2QUC0000R',
      formField2Value: (d.allowedClans || []).join(', ')
    });
  },

  openBindClan() {
    this.setData({
      formModalVisible: true,
      formMode: 'bindClan',
      formTitle: '绑定监控部落',
      formDeviceId: 0,
      formField1Label: '部落标签',
      formField1Placeholder: '例如：#2QUC0000R',
      formField1Value: '',
      formField2Label: '部落名称（可选，上报后自动更新）',
      formField2Placeholder: '可留空',
      formField2Value: ''
    });
  },

  openJoinByCode() {
    this.setData({
      formModalVisible: true,
      formMode: 'joinCode',
      formTitle: '输入邀请码加入查看',
      formDeviceId: 0,
      formField1Label: '6 位部落邀请码',
      formField1Placeholder: '向部落首领获取邀请码',
      formField1Value: '',
      formField2Label: '',
      formField2Placeholder: '',
      formField2Value: ''
    });
  },

  onField1Input(e) { this.setData({ formField1Value: e.detail.value }); },
  onField2Input(e) { this.setData({ formField2Value: e.detail.value }); },
  closeFormModal() { this.setData({ formModalVisible: false }); },
  closeTokenModal() { this.setData({ tokenModalVisible: false, tokenModalValue: '' }); },

  submitFormModal() {
    var self = this;
    var mode = this.data.formMode;
    var v1 = String(this.data.formField1Value || '').trim();
    var v2 = String(this.data.formField2Value || '').trim();

    if (mode === 'createDevice') {
      wx.showLoading({ title: '创建中...' });
      callApi('warMonitorService', { action: 'createDevice', name: v1 || '游游蜂云手机', allowedClans: v2 })
        .then(function(res) {
          wx.hideLoading();
          var r = (res && res.result) || {};
          if (!r.ok) {
            wx.showToast({ title: r.message || '创建失败', icon: 'none' });
            return;
          }
          self.setData({
            formModalVisible: false,
            tokenModalVisible: true,
            tokenModalTitle: '设备创建成功（Token 仅显示这一次）',
            tokenModalValue: r.token || ''
          });
          self.loadOverview(true);
        })
        .catch(function(err) {
          wx.hideLoading();
          wx.showToast({ title: (err && err.message) || '创建失败', icon: 'none' });
        });
      return;
    }

    if (mode === 'editDevice') {
      wx.showLoading({ title: '保存中...' });
      callApi('warMonitorService', {
        action: 'updateDevice',
        deviceId: this.data.formDeviceId,
        name: v1,
        allowedClans: v2
      }).then(function(res) {
        wx.hideLoading();
        var r = (res && res.result) || {};
        if (!r.ok) {
          wx.showToast({ title: r.message || '保存失败', icon: 'none' });
          return;
        }
        self.setData({ formModalVisible: false });
        wx.showToast({ title: '已保存', icon: 'success' });
        self.loadOverview(true);
      }).catch(function(err) {
        wx.hideLoading();
        wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
      });
      return;
    }

    if (mode === 'bindClan') {
      if (!v1) {
        wx.showToast({ title: '请输入部落标签', icon: 'none' });
        return;
      }
      wx.showLoading({ title: '绑定中...' });
      callApi('warMonitorService', { action: 'bindMonitorClan', clanTag: v1, clanName: v2 })
        .then(function(res) {
          wx.hideLoading();
          var r = (res && res.result) || {};
          if (!r.ok) {
            wx.showToast({ title: r.message || '绑定失败', icon: 'none' });
            return;
          }
          self.setData({ formModalVisible: false });
          wx.showToast({ title: '绑定成功', icon: 'success' });
          self.loadOverview(true);
        })
        .catch(function(err) {
          wx.hideLoading();
          wx.showToast({ title: (err && err.message) || '绑定失败', icon: 'none' });
        });
      return;
    }

    if (mode === 'joinCode') {
      if (!v1) {
        wx.showToast({ title: '请输入邀请码', icon: 'none' });
        return;
      }
      wx.showLoading({ title: '验证中...' });
      callApi('warMonitorService', { action: 'joinClanByCode', inviteCode: v1 })
        .then(function(res) {
          wx.hideLoading();
          var r = (res && res.result) || {};
          if (!r.ok) {
            wx.showToast({ title: r.message || '邀请码无效', icon: 'none' });
            return;
          }
          self.setData({ formModalVisible: false });
          wx.showToast({ title: '已加入 ' + (r.clanName || r.clanTag), icon: 'success' });
          self.loadOverview(true);
        })
        .catch(function(err) {
          wx.hideLoading();
          wx.showToast({ title: (err && err.message) || '加入失败', icon: 'none' });
        });
    }
  },

  // ---- 设备操作 ----
  onRotateToken(e) {
    var self = this;
    var id = Number(e.currentTarget.dataset.id);
    wx.showModal({
      title: '重置设备 Token',
      content: '重置后旧 Token 立刻失效，需把新 Token 粘贴到云手机 APK 中。确定继续？',
      success: function(res) {
        if (!res.confirm) return;
        wx.showLoading({ title: '重置中...' });
        callApi('warMonitorService', { action: 'rotateDeviceToken', deviceId: id })
          .then(function(r0) {
            wx.hideLoading();
            var r = (r0 && r0.result) || {};
            if (!r.ok) {
              wx.showToast({ title: r.message || '重置失败', icon: 'none' });
              return;
            }
            self.setData({
              tokenModalVisible: true,
              tokenModalTitle: 'Token 已重置（仅显示这一次）',
              tokenModalValue: r.token || ''
            });
            self.loadOverview(true);
          })
          .catch(function(err) {
            wx.hideLoading();
            wx.showToast({ title: (err && err.message) || '重置失败', icon: 'none' });
          });
      }
    });
  },

  onToggleDeviceStatus(e) {
    var self = this;
    var id = Number(e.currentTarget.dataset.id);
    var cur = e.currentTarget.dataset.status;
    var next = cur === 'enabled' ? 'revoked' : 'enabled';
    callApi('warMonitorService', { action: 'updateDevice', deviceId: id, status: next })
      .then(function(r0) {
        var r = (r0 && r0.result) || {};
        if (!r.ok) {
          wx.showToast({ title: r.message || '操作失败', icon: 'none' });
          return;
        }
        wx.showToast({ title: next === 'enabled' ? '已启用' : '已停用', icon: 'success' });
        self.loadOverview(true);
      });
  },

  onDeleteDevice(e) {
    var self = this;
    var id = Number(e.currentTarget.dataset.id);
    wx.showModal({
      title: '删除云手机设备',
      content: '删除后该设备 Token 将永久失效，已上报的战况快照保留。确定删除？',
      confirmColor: '#DC2626',
      success: function(res) {
        if (!res.confirm) return;
        callApi('warMonitorService', { action: 'deleteDevice', deviceId: id })
          .then(function() {
            wx.showToast({ title: '已删除', icon: 'success' });
            self.loadOverview(true);
          });
      }
    });
  },

  // ---- 部落操作 ----
  onClaimClan(e) {
    var self = this;
    var tag = e.currentTarget.dataset.tag;
    var name = e.currentTarget.dataset.name || '';
    callApi('warMonitorService', { action: 'bindMonitorClan', clanTag: tag, clanName: name })
      .then(function(r0) {
        var r = (r0 && r0.result) || {};
        if (!r.ok) {
          wx.showToast({ title: r.message || '认领失败', icon: 'none' });
          return;
        }
        wx.showToast({ title: '已认领管理', icon: 'success' });
        self.loadOverview(true);
      });
  },

  onChangeVisibility(e) {
    var self = this;
    var tag = e.currentTarget.dataset.tag;
    var opts = [
      { key: 'invite', label: '凭邀请码可见（推荐，群友输码即可看）' },
      { key: 'public', label: '公开可见（所有用户按标签可看）' },
      { key: 'private', label: '仅管理员可见（暂停成员访问）' }
    ];
    wx.showActionSheet({
      itemList: opts.map(function(o) { return o.label; }),
      success: function(s) {
        var picked = opts[s.tapIndex];
        callApi('warMonitorService', { action: 'updateMonitorClan', clanTag: tag, visibility: picked.key })
          .then(function() {
            wx.showToast({ title: '已更新权限', icon: 'success' });
            self.loadOverview(true);
          });
      }
    });
  },

  onResetInviteCode(e) {
    var self = this;
    var tag = e.currentTarget.dataset.tag;
    wx.showModal({
      title: '重置邀请码',
      content: '重置后旧邀请码将失效（已加入的成员不受影响）。确定继续？',
      success: function(res) {
        if (!res.confirm) return;
        callApi('warMonitorService', { action: 'updateMonitorClan', clanTag: tag, resetInviteCode: true })
          .then(function(r0) {
            var r = (r0 && r0.result) || {};
            if (r.ok) {
              wx.showToast({ title: '新邀请码: ' + r.inviteCode, icon: 'none' });
              self.loadOverview(true);
            }
          });
      }
    });
  },

  onRemoveClan(e) {
    var self = this;
    var tag = e.currentTarget.dataset.tag;
    wx.showModal({
      title: '解绑监控部落',
      content: '解绑后将清空该部落的邀请码与查看成员列表。确定解绑 ' + tag + ' ？',
      confirmColor: '#DC2626',
      success: function(res) {
        if (!res.confirm) return;
        callApi('warMonitorService', { action: 'removeMonitorClan', clanTag: tag })
          .then(function() {
            wx.showToast({ title: '已解绑', icon: 'success' });
            self.loadOverview(true);
          });
      }
    });
  },

  onLeaveClan(e) {
    var self = this;
    var tag = e.currentTarget.dataset.tag;
    callApi('warMonitorService', { action: 'leaveMonitorClan', clanTag: tag })
      .then(function() {
        wx.showToast({ title: '已退出', icon: 'success' });
        self.loadOverview(true);
      });
  }
});
