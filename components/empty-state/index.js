/**
 * 通用空状态/错误状态组件
 * 
 * 属性:
 *   icon - 图标（emoji）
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
    icon: { type: String, value: '📭' },
    title: { type: String, value: '暂无数据' },
    desc: { type: String, value: '' },
    actionText: { type: String, value: '' },
    actionType: { type: String, value: 'default' }
  },

  methods: {
    onAction() {
      this.triggerEvent('action');
    }
  }
});
