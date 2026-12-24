const toolboxSync = require('../../../utils/toolboxSync');

Page({
  data: {
    layouts: [],
    filteredLayouts: [],
    currentFilter: 'all',
    cloudSynced: false,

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
    this.loadLayouts();
    this._syncCloud();
  },

  _syncCloud() {
    if (this._syncing) return;
    this._syncing = true;
    toolboxSync.syncLayouts(this.data.layouts).then((res) => {
      this._syncing = false;
      if (res && res.synced) {
        this.setData({
          cloudSynced: true,
          layouts: res.layouts,
          filteredLayouts: this.filterLayouts(res.layouts, this.data.currentFilter)
        });
      }
    }).catch(() => {
      this._syncing = false;
    });
  },

  loadLayouts() {
    const layouts = toolboxSync.readLocalLayouts();
    this.setData({
      layouts,
      filteredLayouts: this.filterLayouts(layouts, this.data.currentFilter)
    });
  },

  onPullDownRefresh() {
    this.loadLayouts();
    toolboxSync.syncLayouts(this.data.layouts).then((res) => {
      if (res && res.synced) {
        this.setData({
          cloudSynced: true,
          layouts: res.layouts,
          filteredLayouts: this.filterLayouts(res.layouts, this.data.currentFilter)
        });
      }
    }).finally(() => {
      wx.stopPullDownRefresh();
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

  async submitLayout() {
    if (this.data.isSubmitting) return;
    const { name, type, link, tempFilePath } = this.data.uploadForm;
    const trimmedName = (name || '').trim();
    const trimmedLink = (link || '').trim();
    if (!trimmedName) {
      return wx.showToast({ title: '请输入阵型名称', icon: 'none' });
    }
    if (!trimmedLink) {
      return wx.showToast({ title: '请输入分享链接', icon: 'none' });
    }
    if (!/^https?:\/\//i.test(trimmedLink)) {
      return wx.showToast({ title: '请输入有效的 http/https 分享链接', icon: 'none' });
    }
    if (!tempFilePath) {
      return wx.showToast({ title: '请上传阵型预览图', icon: 'none' });
    }

    this.setData({ isSubmitting: true });

    try {
      const imageUrl = await this.savePreviewImage(tempFilePath);
      const newLayout = {
        _id: 'layout_' + Date.now(),
        name: trimmedName,
        type,
        link: trimmedLink,
        imageUrl,
        createTime: Date.now()
      };

      const layouts = [newLayout, ...this.data.layouts];
      toolboxSync.writeLocalLayouts(layouts);

      this.setData({
        layouts,
        filteredLayouts: this.filterLayouts(layouts, this.data.currentFilter),
        isSubmitting: false,
        showUpload: false
      });

      toolboxSync.pushSaveLayout(newLayout);
      wx.showToast({ title: '上传成功', icon: 'success' });
    } catch (err) {
      wx.showToast({ title: '图片保存失败', icon: 'none' });
      this.setData({ isSubmitting: false });
    }
  },

  savePreviewImage(filePath) {
    return new Promise((resolve) => {
      wx.saveFile({
        tempFilePath: filePath,
        success: (res) => resolve(res.savedFilePath || filePath),
        fail: () => resolve(filePath)
      });
    });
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
          const target = this.data.layouts.find(l => l._id === id);
          const layouts = this.data.layouts.filter(l => l._id !== id);
          toolboxSync.writeLocalLayouts(layouts);
          this.setData({
            layouts,
            filteredLayouts: this.filterLayouts(layouts, this.data.currentFilter)
          });
          toolboxSync.pushDeleteLayout(id, target && target.link);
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
