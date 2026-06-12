Component({
  options: {
    styleIsolation: 'apply-shared'
  },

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

  lifetimes: {
    attached() {
      this.syncSelectedByRoute();
    }
  },

  pageLifetimes: {
    show() {
      this.syncSelectedByRoute();
    }
  },

  methods: {
    syncSelectedByRoute() {
      const pages = getCurrentPages();
      const currentPage = pages[pages.length - 1];
      const currentRoute = currentPage && currentPage.route ? `/${currentPage.route}` : '';
      const selected = this.data.list.findIndex(item => item.pagePath === currentRoute);

      if (selected >= 0 && selected !== this.data.selected) {
        this.setData({ selected });
      }
    },

    switchTab(e) {
      const data = e.currentTarget.dataset;
      const url = data.path;
      const index = Number(data.index);
      if (Number.isInteger(index) && index === this.data.selected) {
        return;
      }
      if (Number.isInteger(index)) {
        this.setData({ selected: index });
      }
      wx.switchTab({ url });
    }
  }
});
