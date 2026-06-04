const fs = require('fs');
const path = require('path');
function walk(dir) {
    let results = [];
    const list = fs.readdirSync(dir);
    list.forEach(file => {
        file = path.join(dir, file);
        const stat = fs.statSync(file);
        if (stat && stat.isDirectory()) {
            results = results.concat(walk(file));
        } else if (file.endsWith('.wxml')) {
            results.push(file);
        }
    });
    return results;
}
const files = walk('E:/weixin/coc/pages');
files.forEach(file => {
    let content = fs.readFileSync(file, 'utf8');
    const newContent = content.replace(/(<text[^>]*)(>.*?\{\{[^}]*[Tt]ag[^}]*\}\}.*?<\/text>)/gs, (match, p1, p2) => {
        if (p1.includes('user-select')) return match;
        return p1 + ' user-select="true"' + p2;
    });
    if (content !== newContent) {
        fs.writeFileSync(file, newContent, 'utf8');
        console.log('Updated', file);
    }
});
