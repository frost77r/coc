Component({
  data: {
    selected: 0,
    list: [
      {
        pagePath: "/pages/index/index",
        iconPath: "/images/coc/village.png",
        selectedIconPath: "/images/coc/village_1_bg.png"
      },
      {
        pagePath: "/pages/group/index/index",
        iconPath: "/images/coc/clans.png",
        selectedIconPath: "/images/coc/clans_1_bg.png"
      },
      {
        pagePath: "/pages/clan/index/index",
        iconPath: "/images/coc/fight.png",
        selectedIconPath: "/images/coc/fight_1_bg.png"
      },
      {
        pagePath: "/pages/tools/index/index",
        iconPath: "/images/coc/tools.png",
        selectedIconPath: "/images/coc/tools_1_bg.png"
      },
      {
        pagePath: "/pages/me/index/index",
        iconPath: "/images/coc/me.png",
        selectedIconPath: "/images/coc/me_1_bg.png"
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
