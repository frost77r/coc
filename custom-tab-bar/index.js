Component({
  data: {
    selected: 0,
    list: [
      {
        pagePath: "/pages/index/index",
        text: "首领",
        iconPath: "/images/tabbar/village.png",
        selectedIconPath: "/images/tabbar/village-active.png"
      },
      {
        pagePath: "/pages/group/index/index",
        text: "联盟",
        iconPath: "/images/tabbar/group.png",
        selectedIconPath: "/images/tabbar/group-active.png"
      },
      {
        pagePath: "/pages/clan/index/index",
        text: "阵型",
        iconPath: "/images/tabbar/clan.png",
        selectedIconPath: "/images/tabbar/clan-active.png"
      },
      {
        pagePath: "/pages/tools/index/index",
        text: "工具",
        iconPath: "/images/tabbar/tools.png",
        selectedIconPath: "/images/tabbar/tools-active.png"
      },
      {
        pagePath: "/pages/me/index/index",
        text: "我的",
        iconPath: "/images/tabbar/me.png",
        selectedIconPath: "/images/tabbar/me-active.png"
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
