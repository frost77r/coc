const fs = require('fs');
const path = require('path');
const https = require('https');

const dir = 'E:/weixin/coc/images/tabbar';
if (!fs.existsSync(dir)) fs.mkdirSync(dir, {recursive: true});

const inactive = '8A94A6';
const active = '6D5DFB';

const icons = {
  village: 'home',
  group: 'user-group-man-man',
  clan: 'shield',
  tools: 'settings',
  me: 'user'
};

function download(url, dest) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if (res.statusCode === 301 || res.statusCode === 302) {
         return download(res.headers.location, dest).then(resolve).catch(reject);
      }
      if (res.statusCode !== 200) {
         return reject(new Error('Failed to download: ' + url + ' status: ' + res.statusCode));
      }
      const file = fs.createWriteStream(dest);
      res.pipe(file);
      file.on('finish', () => {
        file.close();
        resolve();
      });
    }).on('error', (err) => {
      fs.unlink(dest, () => {});
      reject(err);
    });
  });
}

async function main() {
  const promises = [];
  for (const [name, icon] of Object.entries(icons)) {
    const inactiveUrl = `https://img.icons8.com/ios-filled/100/${inactive}/${icon}.png`;
    const activeUrl = `https://img.icons8.com/ios-filled/100/${active}/${icon}.png`;
    
    console.log('Downloading', name);
    promises.push(download(inactiveUrl, path.join(dir, name + '.png')));
    promises.push(download(activeUrl, path.join(dir, name + '-active.png')));
  }
  
  try {
    await Promise.all(promises);
    console.log('done downloading pngs');
  } catch (e) {
    console.error('Error downloading', e);
  }
}

main();
