Page({
  data: {
    groupId: '',
    loading: true,
    requests: []
  },

  onLoad(options) {
    if (options.groupId) this.setData({ groupId: options.groupId });
  },

  onShow() {
    if (this.data.groupId) this.loadRequests();
  },

  loadRequests() {
    this.setData({ loading: true });
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'listJoinRequests', groupId: this.data.groupId, status: 'pending' },
      success: (res) => {
        if (res.result && res.result.ok) {
          this.setData({ requests: res.result.requests || [], loading: false });
        } else {
          this.setData({ loading: false });
          wx.showToast({ title: (res.result && res.result.message) || '加载失败', icon: 'none' });
        }
      },
      fail: () => {
        this.setData({ loading: false });
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      }
    });
  },

  handleRequest(e) {
    const { id, action } = e.currentTarget.dataset;
    const { groupId } = this.data;

    const actionText = action === 'approve' ? '同意' : '拒绝';
    wx.showModal({
      title: actionText + '申请',
      content: '确定' + actionText + '该申请？',
      confirmText: actionText,
      confirmColor: action === 'approve' ? '#6366F1' : '#EF4444',
      success: (res) => {
        if (res.confirm) {
          wx.cloud.callFunction({
            name: 'groupService',
            data: { action: 'handleJoinRequest', groupId, requestId: id, actionType: action },
            success: (r) => {
              if (r.result && r.result.ok) {
                wx.showToast({ title: '已' + actionText, icon: 'success' });
                this.loadRequests();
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
