Component({
  data: {
    selected: 0,
    list: [
      {
        pagePath: "/pages/index/index",
        iconPath: "/images/coc/village.png",
        selectedIconPath: "/images/coc/village.png"
      },
      {
        pagePath: "/pages/group/index/index",
        iconPath: "/images/coc/clans.png",
        selectedIconPath: "/images/coc/clans.png"
      },
      {
        pagePath: "/pages/clan/index/index",
        iconPath: "/images/coc/fight.png",
        selectedIconPath: "/images/coc/fight.png"
      },
      {
        pagePath: "/pages/tools/index/index",
        iconPath: "/images/coc/tools.png",
        selectedIconPath: "/images/coc/tools.png"
      },
      {
        pagePath: "/pages/me/index/index",
        iconPath: "/images/coc/me.png",
        selectedIconPath: "/images/coc/me.png"
      }
    ]
  },

  methods: {
    switchTab(e) {
      const data = e.currentTarget.dataset;
      const url = data.path;
      wx.switchTab({ url });
    }
  }
});
