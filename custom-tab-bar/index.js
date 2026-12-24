var bindingDomain = require('../utils/cache/domains/binding');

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
    ],
    _fullList: null,
    _bindingChecked: false
  },

  lifetimes: {
    attached() {
      if (!this.data._fullList) {
        this.data._fullList = this.data.list.slice();
      }
      this.checkBindingAndFilter();
      this.syncSelectedByRoute();
    }
  },

  pageLifetimes: {
    show() {
      this.checkBindingAndFilter();
      this.syncSelectedByRoute();
    }
  },

  methods: {
    checkBindingAndFilter() {
      var self = this;
      var app = getApp();
      if (!app) return;

      var isDirty = bindingDomain.peekPlayersDirty && bindingDomain.peekPlayersDirty();
      bindingDomain.getPlayers({
        preferCache: !isDirty,
        forceRefresh: !!isDirty
      }).then(function(res) {
        var players = res.data || [];
        var hasVerified = players.some(function(p) { return p.verified; });
        app.globalData.hasVerifiedBinding = hasVerified;
        self._applyFilter(hasVerified);
      }).catch(function() {
        if (!self.data._bindingChecked) {
          self._applyFilter(false);
        }
      });
    },

    _applyFilter(hasVerified) {
      var fullList = this.data._fullList || this.data.list;
      var filtered = hasVerified
        ? fullList
        : fullList.filter(function(item) { return item.pagePath !== '/pages/group/index/index'; });
      var currentSelected = this._resolveSelectedIndex(filtered);
      var unchanged = this.data._bindingChecked && this.data.list.length === filtered.length &&
        this.data.list.every(function(item, index) { return item.pagePath === filtered[index].pagePath; }) &&
        (currentSelected < 0 || currentSelected === this.data.selected);
      if (unchanged) return;

      var patch = {
        list: filtered,
        _bindingChecked: true
      };
      if (currentSelected >= 0) {
        patch.selected = currentSelected;
      }
      this.setData(patch);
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
