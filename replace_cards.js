const fs = require('fs');
const path = require('path');

const rules = [
  { p: /background(?:-color)?:\s*#(?:F7F8FC|F7F8FF|F1F5F9|F6F7FB|FAFBFF|F8F9FF|F1F3FA|F1F3FF|F3F4F6|F8FAFC|F5F6FA|F4F3FF|F3F6FC|F0F2F7|F0F0FF|F5F3FF|F4F6F9|F8F9FB)\b/ig, r: 'background: var(--surface-soft)' },
  { p: /background(?:-color)?:\s*#(?:EEF0FF|E5E7EB|EEF0F5|EEF2F7|E2E8F0|E8E8E8|EDE9FE|E0E7FF)\b/ig, r: 'background: var(--surface-soft)' },
  { p: /border(?:-[a-z]+)?:\s*([^;]*)(?:#E2E8F0|rgba\(\s*226\s*,\s*232\s*,\s*240\s*,\s*[0-9.]+\s*\))/ig, r: 'border: $1var(--border-color)' },
  { p: /border(?:-[a-z]+)?:\s*([^;]*)(?:#E8EAF2|#E1E5F0|#F0F1F5|#E5E7EB)/ig, r: 'border: $1var(--border-color)' },
  { p: /border-color:\s*(?:#E2E8F0|rgba\(\s*226\s*,\s*232\s*,\s*240\s*,\s*[0-9.]+\s*\))/ig, r: 'border-color: var(--border-color)' },
  { p: /box-shadow:\s*0\s+14rpx\s+36rpx\s+rgba\(30,\s*41,\s*59,\s*0\.065\)/ig, r: 'box-shadow: 0 14rpx 36rpx var(--shadow, rgba(30, 41, 59, 0.065))' }, // me page
];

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
