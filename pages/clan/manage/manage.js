Page({
  goLeagueSignup() {
    wx.navigateTo({ url: '/pages/league/signup/signup' });
  },

  goRoster() {
    wx.navigateTo({ url: '/pages/league/roster/roster' });
  },

  goStats() {
    wx.navigateTo({ url: '/pages/league/stats/stats' });
  },

  goEventManage() {
    wx.navigateTo({ url: '/pages/league/manage/events' });
  }
});
