const fs = require('fs');
const path = require('path');

function processDir(dir) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    if (fs.statSync(fullPath).isDirectory()) {
      processDir(fullPath);
    } else if (fullPath.endsWith('.wxml')) {
      let content = fs.readFileSync(fullPath, 'utf8');
      if (!content.includes('<page-meta')) {
        content = '<page-meta page-style="{{themeStyle}}"></page-meta>\n' + content;
        fs.writeFileSync(fullPath, content, 'utf8');
        console.log('Added to', fullPath);
      }
    }
  }
}

processDir(path.join(__dirname, 'pages'));
