const fs = require('fs');
const path = require('path');
const dir = 'E:/weixin/coc/images/tabbar';
if (!fs.existsSync(dir)) fs.mkdirSync(dir, {recursive: true});

const icons = {
  village: {
    path: '<path d="M12 3l8 6v12h-5v-7H9v7H4V9z"/>'
  },
  group: {
    path: '<path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/>'
  },
  clan: {
    path: '<path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z"/>'
  },
  tools: {
    path: '<path d="M4 8h4V4H4v4zm6 12h4v-4h-4v4zm-6 0h4v-4H4v4zm0-6h4v-4H4v4zm6 0h4v-4h-4v4zm6-10v4h4V4h-4zm-6 4h4V4h-4v4zm6 6h4v-4h-4v4zm0 6h4v-4h-4v4z"/>'
  },
  me: {
    path: '<path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/>'
  }
};

const activeColor = '#6D5DFB';
const inactiveColor = '#8A94A6';

for (let name in icons) {
  const p = icons[name].path;
  const svgInactive = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="${inactiveColor}">${p}</svg>`;
  const svgActive = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="${activeColor}">${p}</svg>`;
  
  fs.writeFileSync(path.join(dir, name + '.svg'), svgInactive);
  fs.writeFileSync(path.join(dir, name + '-active.svg'), svgActive);
}
console.log('done');
