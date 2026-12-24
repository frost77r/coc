const THEMES = {
  default: {
    name: '冰霜深蓝',
    color: '#3B82F6',
    variables: {
      '--page-bg': 'linear-gradient(180deg, #F5F9FF 0%, #EDF3FC 100%)',
      '--surface': '#FFFFFF',
      '--surface-soft': '#F3F7FD',
      '--text-main': '#111827',
      '--text-sub': '#5B6B80',
      '--text-muted': '#94A3B8',
      '--border-color': 'rgba(203, 213, 225, 0.65)',
      '--primary': '#3B82F6',
      '--primary-2': '#2563EB',
      '--primary-soft': 'rgba(59, 130, 246, 0.14)',
      '--dark-start': '#1E3A8A',
      '--dark-mid': '#2563EB',
      '--dark-end': '#3B82F6'
    }
  },
  minimal_white: {
    name: '极简白',
    color: '#E5E7EB',
    variables: {
      '--page-bg': '#F9FAFB',
      '--surface': '#FFFFFF',
      '--surface-soft': '#F3F4F6',
      '--text-main': '#111827',
      '--text-sub': '#4B5563',
      '--text-muted': '#9CA3AF',
      '--border-color': '#E5E7EB',
      '--primary': '#000000',
      '--primary-2': '#374151',
      '--primary-soft': 'rgba(0, 0, 0, 0.05)',
      '--dark-start': '#111827',
      '--dark-mid': '#1F2937',
      '--dark-end': '#374151'
    }
  },
  minimal_black: {
    name: '极简黑',
    color: '#18181B',
    variables: {
      '--page-bg': '#000000',
      '--surface': '#18181B',
      '--surface-soft': '#27272A',
      '--text-main': '#FFFFFF',
      '--text-sub': '#A1A1AA',
      '--text-muted': '#71717A',
      '--border-color': '#3F3F46',
      '--primary': '#FFFFFF',
      '--primary-2': '#D4D4D8',
      '--primary-soft': 'rgba(255, 255, 255, 0.1)',
      '--dark-start': '#000000',
      '--dark-mid': '#000000',
      '--dark-end': '#18181B'
    }
  }
};

function getThemeStyle(themeId) {
  const theme = THEMES[themeId] || THEMES.default;
  let styleStr = '';
  for (const key in theme.variables) {
    styleStr += `${key}: ${theme.variables[key]};`;
  }
  return styleStr;
}

function updateTabBar(themeId) {
  const theme = THEMES[themeId] || THEMES.default;
  if (wx.setTabBarStyle) {
    wx.setTabBarStyle({
      color: theme.variables['--text-sub'] || '#64748B',
      selectedColor: theme.variables['--primary'] || '#6D5DFB',
      backgroundColor: theme.variables['--surface'] || '#FFFFFF',
      borderStyle: themeId === 'minimal_black' ? 'black' : 'white'
    }).catch(() => {}); // Catch error if not on a tabBar page
  }
}

function initTheme(appInst) {
  const currentTheme = wx.getStorageSync('appTheme') || 'default';
  const app = appInst || getApp();
  if (app) {
    app.globalData.currentTheme = currentTheme;
    app.globalData.themeStyle = getThemeStyle(currentTheme);
  }
  // Delayed update for tabBar to ensure app is ready
  setTimeout(() => updateTabBar(currentTheme), 100);
}

function setTheme(themeId) {
  wx.setStorageSync('appTheme', themeId);
  const app = getApp();
  if (app) {
    app.globalData.currentTheme = themeId;
    app.globalData.themeStyle = getThemeStyle(themeId);
    updateTabBar(themeId);
    wx.reLaunch({ url: '/pages/index/index' });
  }
}

module.exports = { THEMES, getThemeStyle, initTheme, setTheme, updateTabBar };
