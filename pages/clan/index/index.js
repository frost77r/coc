Page({
  data: {
    layouts: [],
    filteredLayouts: [],
    currentFilter: 'all',

    showUpload: false,
    isSubmitting: false,
    uploadForm: {
      name: '',
      type: 'fun', // fun, ranked, war
      link: '',
      imageUrl: '',
      tempFilePath: ''
    }
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 2 });
    }
    this.loadLayouts();
  },

  loadLayouts() {
    // For now, load from local storage to ensure functionality
    // In production, this would be wx.cloud.database().collection('layouts')
    let layouts = wx.getStorageSync('my_layouts') || [];
    this.setData({
      layouts,
      filteredLayouts: this.filterLayouts(layouts, this.data.currentFilter)
    });
  },

  filterLayouts(layouts, filter) {
    if (filter === 'all') return layouts;
    return layouts.filter(l => l.type === filter);
  },

  onFilter(e) {
    const type = e.currentTarget.dataset.type;
    this.setData({
      currentFilter: type,
      filteredLayouts: this.filterLayouts(this.data.layouts, type)
    });
  },

  showUploadModal() {
    this.setData({
      showUpload: true,
      uploadForm: {
        name: '',
        type: 'fun',
        link: '',
        imageUrl: '',
        tempFilePath: ''
      }
    });
  },

  hideUploadModal() {
    if (this.data.isSubmitting) return;
    this.setData({ showUpload: false });
  },

  onInputName(e) {
    this.setData({ 'uploadForm.name': e.detail.value });
  },

  onInputLink(e) {
    this.setData({ 'uploadForm.link': e.detail.value });
  },

  onSelectType(e) {
    this.setData({ 'uploadForm.type': e.currentTarget.dataset.type });
  },

  chooseImage() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const tempFilePath = res.tempFiles[0].tempFilePath;
        this.setData({
          'uploadForm.imageUrl': tempFilePath,
          'uploadForm.tempFilePath': tempFilePath
        });
      }
    });
  },

  submitLayout() {
    const { name, type, link, tempFilePath } = this.data.uploadForm;
    if (!name.trim()) {
      return wx.showToast({ title: '请输入阵型名称', icon: 'none' });
    }
    if (!link.trim()) {
      return wx.showToast({ title: '请输入分享链接', icon: 'none' });
    }
    if (!tempFilePath) {
      return wx.showToast({ title: '请上传阵型预览图', icon: 'none' });
    }

    this.setData({ isSubmitting: true });

    // Mock upload delay
    setTimeout(() => {
      const newLayout = {
        _id: 'layout_' + Date.now(),
        name,
        type,
        link,
        imageUrl: tempFilePath, // In prod, we upload to cloud storage and save fileID
        createTime: Date.now()
      };

      const layouts = [newLayout, ...this.data.layouts];
      wx.setStorageSync('my_layouts', layouts);

      this.setData({
        layouts,
        filteredLayouts: this.filterLayouts(layouts, this.data.currentFilter),
        isSubmitting: false,
        showUpload: false
      });

      wx.showToast({ title: '上传成功', icon: 'success' });
    }, 800);
  },

  copyLink(e) {
    const link = e.currentTarget.dataset.link;
    wx.setClipboardData({
      data: link,
      success: () => {
        wx.showToast({ title: '链接已复制', icon: 'success' });
      }
    });
  },

  deleteLayout(e) {
    const id = e.currentTarget.dataset.id;
    wx.showModal({
      title: '删除确认',
      content: '确定要删除这个阵型吗？',
      success: (res) => {
        if (res.confirm) {
          const layouts = this.data.layouts.filter(l => l._id !== id);
          wx.setStorageSync('my_layouts', layouts);
          this.setData({
            layouts,
            filteredLayouts: this.filterLayouts(layouts, this.data.currentFilter)
          });
          wx.showToast({ title: '已删除', icon: 'success' });
        }
      }
    });
  },

  previewImage(e) {
    const url = e.currentTarget.dataset.url;
    if (url) {
      wx.previewImage({
        current: url,
        urls: [url]
      });
    }
  }
});
