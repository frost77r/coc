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
    // 兼容已有页面调用
    checkBindingAndFilter() {
      this.syncSelectedByRoute();
    },

    _resolveSelectedIndex(list) {
      var pages = getCurrentPages();
      var currentPage = pages[pages.length - 1];
      var currentRoute = currentPage && currentPage.route ? '/' + currentPage.route : '';
      return (list || this.data.list).findIndex(function(item) { return item.pagePath === currentRoute; });
    },

    syncSelectedByRoute() {
      var selected = this._resolveSelectedIndex(this.data.list);
      if (selected >= 0 && selected !== this.data.selected) {
        this.setData({ selected: selected });
      }
    },

    switchTab(e) {
      var data = e.currentTarget.dataset;
      var url = data.path;
      var index = Number(data.index);
      if (Number.isInteger(index) && index === this.data.selected) {
        return;
      }
      if (Number.isInteger(index)) {
        this.setData({ selected: index });
      }
      wx.switchTab({ url: url });
    }
  }
});
