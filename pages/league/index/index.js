Page({
  data: {
    // 数据已在WXML中静态绑定，无需动态groups
  },

  onItemTap(e) {
    const { url } = e.currentTarget.dataset;
    if (url) {
      wx.navigateTo({ url });
    }
  },

  onShareAppMessage() {
    return {
      title: 'COC万能助手 - 部落冲突工具箱',
      path: '/pages/index/index'
    };
  }
});
