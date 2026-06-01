/**
 * COC 图标本地缓存服务
 * 将远程图标下载到小程序本地文件，加速后续加载
 */

const CACHE_MAP_KEY = 'cocIconCacheMap';
const CACHE_VERSION_KEY = 'cocIconCacheVersion';

function hashUrl(url) {
  let hash = 0;
  for (let i = 0; i < url.length; i++) {
    hash = ((hash << 5) - hash) + url.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

function getCacheMap() {
  try {
    return wx.getStorageSync(CACHE_MAP_KEY) || {};
  } catch (e) {
    return {};
  }
}

function setCacheMap(map) {
  try {
    wx.setStorageSync(CACHE_MAP_KEY, map);
  } catch (e) {}
}

function fileExists(path) {
  try {
    wx.getFileSystemManager().accessSync(path);
    return true;
  } catch (e) {
    return false;
  }
}

function downloadAndSave(remoteUrl) {
  return new Promise(resolve => {
    wx.downloadFile({
      url: remoteUrl,
      success(res) {
        if (res.statusCode !== 200 || !res.tempFilePath) {
          resolve(remoteUrl);
          return;
        }
        wx.getFileSystemManager().saveFile({
          tempFilePath: res.tempFilePath,
          success(saveRes) {
            resolve(saveRes.savedFilePath || remoteUrl);
          },
          fail() {
            resolve(remoteUrl);
          }
        });
      },
      fail() {
        resolve(remoteUrl);
      }
    });
  });
}

async function getCachedIconUrl(remoteUrl) {
  if (!remoteUrl || remoteUrl.indexOf('http') !== 0) return remoteUrl || '';

  const map = getCacheMap();
  const cached = map[remoteUrl];

  if (cached && cached.localPath && fileExists(cached.localPath)) {
    return cached.localPath;
  }

  const localPath = await downloadAndSave(remoteUrl);

  if (localPath && localPath !== remoteUrl) {
    map[remoteUrl] = {
      localPath,
      updatedAt: Date.now()
    };
    setCacheMap(map);
  }

  return localPath || remoteUrl;
}

async function preloadIcons(urlList) {
  const list = Array.from(new Set((urlList || []).filter(Boolean)));
  if (list.length === 0) return;

  const concurrency = 6;
  let index = 0;

  async function worker() {
    while (index < list.length) {
      const url = list[index++];
      await getCachedIconUrl(url);
    }
  }

  const workers = [];
  for (let i = 0; i < Math.min(concurrency, list.length); i++) {
    workers.push(worker());
  }

  await Promise.all(workers);
}

function clearIconCache() {
  const map = getCacheMap();
  const fs = wx.getFileSystemManager();

  Object.keys(map).forEach(url => {
    const item = map[url];
    if (item && item.localPath) {
      try {
        fs.unlinkSync(item.localPath);
      } catch (e) {}
    }
  });

  try {
    wx.removeStorageSync(CACHE_MAP_KEY);
  } catch (e) {}
}

function syncIconCacheVersion(version) {
  try {
    const oldVersion = wx.getStorageSync(CACHE_VERSION_KEY);
    if (oldVersion && oldVersion !== version) {
      clearIconCache();
    }
    wx.setStorageSync(CACHE_VERSION_KEY, version || '');
  } catch (e) {}
}

module.exports = {
  getCachedIconUrl,
  preloadIcons,
  clearIconCache,
  syncIconCacheVersion
};
