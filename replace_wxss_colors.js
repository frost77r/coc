const fs = require('fs');
const path = require('path');

// 1. Update themeManager.js
const themeManagerPath = path.join(__dirname, 'utils/themeManager.js');
let themeContent = `const THEMES = {
  default: {
    name: '冰霜深蓝',
    color: '#6D5DFB',
    variables: {
      '--page-bg': 'linear-gradient(180deg, #F8FAFF 0%, #EEF2FF 100%)',
      '--surface': '#FFFFFF',
      '--surface-soft': '#F8FAFF',
      '--text-main': '#1F2430',
      '--text-sub': '#64748B',
      '--text-muted': '#94A3B8',
      '--border-color': '#E8EAF2',
      '--primary': '#6D5DFB',
      '--primary-2': '#7C3AED',
      '--primary-soft': 'rgba(109, 93, 251, 0.12)',
      '--dark-start': '#25315F',
      '--dark-mid': '#3D46A3',
      '--dark-end': '#5B5FEA'
    }
  },
  forest: {
    name: '森林秘境',
    color: '#10B981',
    variables: {
      '--page-bg': 'linear-gradient(180deg, #F4FDF8 0%, #E6F8ED 100%)',
      '--surface': '#FFFFFF',
      '--surface-soft': '#F4FDF8',
      '--text-main': '#1F2430',
      '--text-sub': '#64748B',
      '--text-muted': '#94A3B8',
      '--border-color': '#D1FAE5',
      '--primary': '#10B981',
      '--primary-2': '#059669',
      '--primary-soft': 'rgba(16, 185, 129, 0.12)',
      '--dark-start': '#064E3B',
      '--dark-mid': '#047857',
      '--dark-end': '#10B981'
    }
  },
  volcano: {
    name: '熔岩深渊',
    color: '#EF4444',
    variables: {
      '--page-bg': 'linear-gradient(180deg, #FFF6F5 0%, #FFEBE9 100%)',
      '--surface': '#FFFFFF',
      '--surface-soft': '#FFF6F5',
      '--text-main': '#1F2430',
      '--text-sub': '#64748B',
      '--text-muted': '#94A3B8',
      '--border-color': '#FEE2E2',
      '--primary': '#EF4444',
      '--primary-2': '#DC2626',
      '--primary-soft': 'rgba(239, 68, 68, 0.12)',
      '--dark-start': '#7F1D1D',
      '--dark-mid': '#B91C1C',
      '--dark-end': '#EF4444'
    }
  },
  gold: {
    name: '荣耀黄金',
    color: '#F59E0B',
    variables: {
      '--page-bg': 'linear-gradient(180deg, #FFFBEB 0%, #FEF3C7 100%)',
      '--surface': '#FFFFFF',
      '--surface-soft': '#FFFBEB',
      '--text-main': '#1F2430',
      '--text-sub': '#64748B',
      '--text-muted': '#94A3B8',
      '--border-color': '#FEF3C7',
      '--primary': '#F59E0B',
      '--primary-2': '#D97706',
      '--primary-soft': 'rgba(245, 158, 11, 0.12)',
      '--dark-start': '#78350F',
      '--dark-mid': '#92400E',
      '--dark-end': '#F59E0B'
    }
  },
  dark: {
    name: '暗夜传说',
    color: '#1F2937',
    variables: {
      '--page-bg': 'linear-gradient(180deg, #111827 0%, #1F2937 100%)',
      '--surface': '#1F2937',
      '--surface-soft': '#374151',
      '--text-main': '#F3F4F6',
      '--text-sub': '#9CA3AF',
      '--text-muted': '#6B7280',
      '--border-color': '#4B5563',
      '--primary': '#818CF8',
      '--primary-2': '#6366F1',
      '--primary-soft': 'rgba(129, 140, 248, 0.15)',
      '--dark-start': '#000000',
      '--dark-mid': '#111827',
      '--dark-end': '#1F2937'
    }
  }
};

function getThemeStyle(themeId) {
  const theme = THEMES[themeId] || THEMES.default;
  let styleStr = '';
  for (const key in theme.variables) {
    styleStr += \`\${key}: \${theme.variables[key]};\`;
  }
  return styleStr;
}

function initTheme() {
  const currentTheme = wx.getStorageSync('appTheme') || 'default';
  const app = getApp();
  if (app) {
    app.globalData.currentTheme = currentTheme;
    app.globalData.themeStyle = getThemeStyle(currentTheme);
  }
}

function setTheme(themeId) {
  wx.setStorageSync('appTheme', themeId);
  const app = getApp();
  if (app) {
    app.globalData.currentTheme = themeId;
    app.globalData.themeStyle = getThemeStyle(themeId);
    wx.reLaunch({ url: '/pages/index/index' });
  }
}

module.exports = { THEMES, getThemeStyle, initTheme, setTheme };
`;
fs.writeFileSync(themeManagerPath, themeContent, 'utf8');

// 2. Replace colors in all wxss files
const rules = [
  { p: /#FFFFFF/ig, r: 'var(--surface)' },
  { p: /#1F2430/ig, r: 'var(--text-main)' },
  { p: /#1F2937/ig, r: 'var(--text-main)' },
  { p: /#0F172A/ig, r: 'var(--text-main)' },
  { p: /#64748B/ig, r: 'var(--text-sub)' },
  { p: /#6B7280/ig, r: 'var(--text-sub)' },
  { p: /#8A94A6/ig, r: 'var(--text-sub)' },
  { p: /#94A3B8/ig, r: 'var(--text-muted)' },
  { p: /#9CA3AF/ig, r: 'var(--text-muted)' },
  { p: /#AEB8E8/ig, r: 'var(--text-muted)' },
  { p: /#E8EAF2/ig, r: 'var(--border-color)' },
  { p: /#E1E5F0/ig, r: 'var(--border-color)' },
  { p: /#F0F1F5/ig, r: 'var(--border-color)' },
  { p: /#F8FAFF/ig, r: 'var(--surface-soft)' },
  { p: /#EEF2FF/ig, r: 'var(--surface-soft)' },
  { p: /#F4F6F8/ig, r: 'var(--surface-soft)' },
  { p: /#5B5FEF/ig, r: 'var(--primary)' },
  { p: /#6D5DFB/ig, r: 'var(--primary)' },
  { p: /#383BD8/ig, r: 'var(--primary-2)' },
  { p: /#7C3AED/ig, r: 'var(--primary-2)' },
  // specific linear gradient replacements to use --primary where appropriate:
  { p: /rgba\(91,\s*95,\s*239,\s*([0-9.]+)\)/ig, r: 'var(--primary-soft)' },
];

// Exceptions that should not be changed (we'll just not list them in the regex array)
// Like: #F59E0B (star), #FBBF24 (star), #16A34A (max green), #10B981 (win), #EF4444 (loss)

function processDir(dir) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    if (fs.statSync(fullPath).isDirectory()) {
      processDir(fullPath);
    } else if (fullPath.endsWith('.wxss')) {
      let content = fs.readFileSync(fullPath, 'utf8');
      let changed = false;
      rules.forEach(rule => {
        if (content.match(rule.p)) {
          content = content.replace(rule.p, rule.r);
          changed = true;
        }
      });
      if (changed) {
        fs.writeFileSync(fullPath, content, 'utf8');
        console.log('Updated', fullPath);
      }
    }
  }
}

processDir(path.join(__dirname, 'pages'));
let appWxssPath = path.join(__dirname, 'app.wxss');
let appWxssContent = fs.readFileSync(appWxssPath, 'utf8');
let appWxssChanged = false;
rules.forEach(rule => {
  if (appWxssContent.match(rule.p)) {
    appWxssContent = appWxssContent.replace(rule.p, rule.r);
    appWxssChanged = true;
  }
});
if (appWxssChanged) {
  fs.writeFileSync(appWxssPath, appWxssContent, 'utf8');
  console.log('Updated', appWxssPath);
}
