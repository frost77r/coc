var groupCache = require('../../../utils/groupCache');

var TYPE_TEXT_MAP = { main: '总部', branch: '分部' };

Page({
  data: {
    groupId: '',
    loading: true,
    myRole: '',
    clans: [],
    isAdmin: false,
    showAddPanel: false,
    addClanTag: '',
    addClanType: 'branch',
    adding: false,
    myClans: [],
    loadingMyClans: false,
    selectedClanTags: []
  },

  _loadingClans: false,
  _pendingClansRefresh: false,
  _loadedOnce: false,

  onLoad(options) {
    if (options.groupId) this.setData({ groupId: options.groupId });
  },

  onShow() {
    if (!this.data.groupId) return;

    // peek 而非 consume
    var dirty = groupCache.peekGroupClansDirty(this.data.groupId);
    this.loadClans({
      preferCache: true,
      forceRefresh: dirty,
      backgroundRefresh: true,
      showLoading: !(this.data.clans && this.data.clans.length)
    });
  },

  onPullDownRefresh() {
    this.loadClans({ forceRefresh: true, preferCache: false, showLoading: false, source: 'pull' });
  },

  normalizeClans(clans) {
    return (clans || []).map(function(c) {
      return Object.assign({}, c, { typeText: TYPE_TEXT_MAP[c.type] || c.type });
    });
  },

  loadClans(options) {
    if (this._loadingClans) {
      if (options && options.forceRefresh) this._pendingClansRefresh = true;
      return;
    }
    this._loadingClans = true;

    var opts = options || {};
    var forceRefresh = !!opts.forceRefresh;
    var preferCache = opts.preferCache !== false;
    var showLoading = !!opts.showLoading;

    var self = this;
    var groupId = this.data.groupId;

    // 1. 缓存优先：先读 clans cache，再尝试从 detail cache 提取
    if (preferCache) {
      var cacheResult = groupCache.getGroupClansCache(groupId);
      if (!cacheResult.hit || !cacheResult.data) {
        // 尝试从 detail cache 提取，保留 detail cache 的 expired 状态
        var detailCache = groupCache.getGroupDetailCache(groupId);
        if (detailCache.hit && detailCache.data) {
          cacheResult = {
            hit: true,
            expired: detailCache.expired,
            data: {
              myRole: detailCache.data.myRole,
              isAdmin: detailCache.data.isAdmin,
              clans: detailCache.data.clans
            }
          };
        }
      }

      if (cacheResult.hit && cacheResult.data) {
        if (!this._loadedOnce) {
          var d = cacheResult.data;
          this.setData({
            myRole: d.myRole || '',
            isAdmin: d.isAdmin || false,
            clans: this.normalizeClans(d.clans),
            loading: false
          });
          this._loadedOnce = true;
        }
        if (!cacheResult.expired && !forceRefresh) {
          this._loadingClans = false;
          return;
        }
      } else if (!cacheResult.hit && showLoading) {
        this.setData({ loading: true });
      }
    }

    if (!preferCache && showLoading) {
      this.setData({ loading: true });
    }

    // 请求发出前 consume dirty
    if (forceRefresh) groupCache.consumeGroupClansDirty(groupId);

    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'getGroupDetail', groupId: groupId },
      success: function(res) {
        if (res.result && res.result.ok) {
          var myRole = res.result.myRole;
          var clans = res.result.clans || [];
          var isAdmin = myRole === 'leader' || myRole === 'deputy';
          var normalizedClans = self.normalizeClans(clans);

          groupCache.setGroupClansCache(groupId, { myRole: myRole, isAdmin: isAdmin, clans: normalizedClans });
          // 同步更新 detail cache 中的 clans，避免不一致
          var detailCache = groupCache.getGroupDetailCache(groupId);
          if (detailCache.hit && detailCache.data) {
            var updated = Object.assign({}, detailCache.data, { clans: normalizedClans, myRole: myRole, isAdmin: isAdmin });
            groupCache.setGroupDetailCache(groupId, updated);
          }
          self.setData({ myRole: myRole, isAdmin: isAdmin, clans: normalizedClans, loading: false });
          self._loadedOnce = true;
        } else {
          if (!self._loadedOnce) {
            self.setData({ loading: false });
          }
        }
      },
      fail: function() {
        if (!self._loadedOnce) {
          self.setData({ loading: false });
          wx.showToast({ title: '加载失败', icon: 'none' });
        }
      },
      complete: function() {
        self._loadingClans = false;
        wx.stopPullDownRefresh();
        // 请求完成后检查是否有 pending refresh
        if (self._pendingClansRefresh) {
          self._pendingClansRefresh = false;
          self.loadClans({ forceRefresh: true, preferCache: false, showLoading: false });
        }
      }
    });
  },

  _invalidateGroupCaches() {
    var groupId = this.data.groupId;
    groupCache.removeGroupClansCache(groupId);
    groupCache.removeGroupDetailCache(groupId);
    groupCache.removeGroupListCache();
    groupCache.markGroupClansDirty(groupId);
    groupCache.markGroupDetailDirty(groupId);
    groupCache.markGroupListDirty();
  },

  openAddPanel() {
    this.setData({ showAddPanel: true, addClanTag: '', addClanType: 'branch', myClans: [], selectedClanTags: [] });
    this.loadMyClans();
  },

  loadMyClans() {
    this.setData({ loadingMyClans: true });
    var self = this;
    wx.cloud.callFunction({
      name: 'clanService',
      data: { action: 'listClans' },
      success: function(res) {
        if (res.result && res.result.ok) {
          var existingTags = self.data.clans.map(function(c) { return c.clanTag; });
          var selectedTags = self.data.selectedClanTags || [];
          var list = (res.result.clans || [])
            .filter(function(c) { return existingTags.indexOf(c.clanTag) === -1; })
            .map(function(c) {
              return Object.assign({}, c, { selected: selectedTags.indexOf(c.clanTag) !== -1 });
            });
          self.setData({ myClans: list });
        }
      },
      complete: function() {
        self.setData({ loadingMyClans: false });
      }
    });
  },

  selectMyClan(e) {
    this.setData({ addClanTag: e.currentTarget.dataset.tag });
  },

  toggleSelectClan(e) {
    var tag = e.currentTarget.dataset.tag;
    var selected = this.data.selectedClanTags.slice();
    var idx = selected.indexOf(tag);

    if (this.data.addClanType === 'main') {
      // 总部只能选一个
      if (idx !== -1) {
        selected = [];
      } else {
        selected = [tag];
      }
    } else {
      // 分部可以多选
      if (idx !== -1) {
        selected.splice(idx, 1);
      } else {
        selected.push(tag);
      }
    }

    this.setData({
      selectedClanTags: selected,
      addClanTag: '',
      myClans: this.data.myClans.map(function(c) {
        return Object.assign({}, c, { selected: selected.indexOf(c.clanTag) !== -1 });
      })
    });
  },

  doAddSelectedClans() {
    var self = this;
    var selectedTags = this.data.selectedClanTags;
    if (selectedTags.length === 0) {
      wx.showToast({ title: '请至少选择一个部落', icon: 'none' });
      return;
    }
    this.setData({ adding: true });

    // 逐个添加，收集结果
    var results = { success: 0, fail: 0, failMsgs: [] };
    var pending = selectedTags.length;

    selectedTags.forEach(function(tag) {
      wx.cloud.callFunction({
        name: 'groupService',
        data: { action: 'addGroupClan', groupId: self.data.groupId, clanTag: tag, type: self.data.addClanType },
        success: function(res) {
          if (res.result && res.result.ok) {
            results.success++;
          } else {
            results.fail++;
            results.failMsgs.push((res.result && res.result.message) || tag);
          }
        },
        fail: function() {
          results.fail++;
          results.failMsgs.push(tag);
        },
        complete: function() {
          pending--;
          if (pending === 0) {
            self.setData({ adding: false, showAddPanel: false, addClanTag: '', selectedClanTags: [] });
            var msg = '已添加 ' + results.success + ' 个部落';
            if (results.fail > 0) msg += '，' + results.fail + ' 个失败';
            wx.showToast({ title: msg, icon: results.fail > 0 ? 'none' : 'success' });
            self._invalidateGroupCaches();
            self._loadedOnce = false;
            self.loadClans({ forceRefresh: true, preferCache: false, showLoading: false });
          }
        }
      });
    });
  },

  closeAddPanel() {
    if (this.data.adding) return;
    this.setData({ showAddPanel: false });
  },

  noop() {},

  onAddClanTagInput(e) {
    this.setData({
      addClanTag: e.detail.value,
      selectedClanTags: [],
      myClans: this.data.myClans.map(function(c) {
        return Object.assign({}, c, { selected: false });
      })
    });
  },

  onAddClanTypeChange(e) {
    var type = e.currentTarget.dataset.type;
    var selected = this.data.selectedClanTags.slice();
    if (type === 'main' && selected.length > 1) {
      selected = selected.slice(0, 1);
    }
    this.setData({
      addClanType: type,
      selectedClanTags: selected,
      myClans: this.data.myClans.map(function(c) {
        return Object.assign({}, c, { selected: selected.indexOf(c.clanTag) !== -1 });
      })
    });
  },

  doConfirmAddClan() {
    if (this.data.selectedClanTags.length > 0) {
      this.doAddSelectedClans();
      return;
    }
    this.doAddClan();
  },

  doAddClan() {
    var self = this;
    var addClanTag = this.data.addClanTag;
    var addClanType = this.data.addClanType;
    var groupId = this.data.groupId;
    if (!addClanTag.trim()) {
      wx.showToast({ title: '请输入部落标签', icon: 'none' });
      return;
    }

    this.setData({ adding: true });
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'addGroupClan', groupId: groupId, clanTag: addClanTag.trim(), type: addClanType },
      success: function(res) {
        if (res.result && res.result.ok) {
          wx.showToast({ title: '添加成功', icon: 'success' });
          self.setData({ showAddPanel: false, addClanTag: '' });
          self._invalidateGroupCaches();
          self._loadedOnce = false;
          self.loadClans({ forceRefresh: true, preferCache: false, showLoading: false });
        } else {
          var msg = (res.result && res.result.message) || '添加失败';
          wx.showModal({ title: '添加失败', content: msg, showCancel: false });
        }
      },
      fail: function() {
        wx.showModal({ title: '添加失败', content: '网络请求失败，请检查网络后重试', showCancel: false });
      },
      complete: function() {
        self.setData({ adding: false });
      }
    });
  },

  changeType(e) {
    var self = this;
    var id = e.currentTarget.dataset.id;
    var type = e.currentTarget.dataset.type;
    var groupId = this.data.groupId;
    var options = [];
    if (type !== 'main') options.push({ value: 'main', label: '设为总部' });
    if (type !== 'branch') options.push({ value: 'branch', label: '设为分部' });
    if (options.length === 0) return;

    wx.showActionSheet({
      itemList: options.map(function(o) { return o.label; }),
      success: function(res) {
        var selected = options[res.tapIndex];
        wx.cloud.callFunction({
          name: 'groupService',
          data: { action: 'updateGroupClanType', groupId: groupId, groupClanId: id, type: selected.value },
          success: function(r) {
            if (r.result && r.result.ok) {
              wx.showToast({ title: '已更新', icon: 'success' });
              self._invalidateGroupCaches();
              self._loadedOnce = false;
              self.loadClans({ forceRefresh: true, preferCache: false, showLoading: false });
            } else {
              wx.showToast({ title: (r.result && r.result.message) || '操作失败', icon: 'none' });
            }
          }
        });
      }
    });
  },

  removeClan(e) {
    var self = this;
    var clanId = e.currentTarget.dataset.id;
    var groupId = this.data.groupId;
    wx.showModal({
      title: '移除部落', content: '确定移除该部落？',
      confirmText: '移除', confirmColor: '#EF4444',
      success: function(res) {
        if (res.confirm) {
          wx.cloud.callFunction({
            name: 'groupService',
            data: { action: 'removeGroupClan', groupId: groupId, groupClanId: clanId },
            success: function(r) {
              if (r.result && r.result.ok) {
                wx.showToast({ title: '已移除', icon: 'success' });
                self._invalidateGroupCaches();
                self._loadedOnce = false;
                self.loadClans({ forceRefresh: true, preferCache: false, showLoading: false });
              } else {
                wx.showToast({ title: (r.result && r.result.message) || '操作失败', icon: 'none' });
              }
            }
          });
        }
      }
    });
  }
});
