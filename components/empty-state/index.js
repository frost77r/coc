/**
 * 通用空状态/错误状态组件
 * 
 * 属性:
 *   icon - 图标路径（支持本地图片路径或简短文字）
 *   title - 标题
 *   desc - 描述文字
 *   actionText - 操作按钮文字（不传则不显示按钮）
 *   actionType - 按钮类型: primary | default
 * 
 * 事件:
 *   action - 点击操作按钮触发
 */
Component({
  properties: {
    icon: { type: String, value: '/images/icons/empty-box.png' },
    title: { type: String, value: '暂无数据' },
    desc: { type: String, value: '' },
    actionText: { type: String, value: '' },
    actionType: { type: String, value: 'default' }
  },

  observers: {
    icon(val) {
      this.setData({ isImageIcon: typeof val === 'string' && (val.indexOf('/') === 0 || val.indexOf('http') === 0) });
    }
  },

  data: {
    isImageIcon: true
  },

  methods: {
    onAction() {
      this.triggerEvent('action');
    }
  }
});
