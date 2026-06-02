/**
 * COC 图标本地缓存服务
 * 将远程图标下载到小程序本地文件，加速后续加载
 * 支持 manifest version 感知 + 下载限流 + 重试
 */

const CACHE_MAP_KEY = 'cocIconCacheMap';
const CACHE_VERSION_KEY = 'cocIconCacheVersion';

let currentIconVersion = '';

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

function deleteFile(path) {
  try {
    if (path && fileExists(path)) {
      wx.getFileSystemManager().unlinkSync(path);
    }
  } catch (e) {}
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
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

/**
 * 获取带 version 感知的缓存图标 URL，支持重试
 * 失败时返回 remoteUrl 让 image 自己加载远程
 */
async function getCachedIconUrl(remoteUrl, options = {}) {
  if (!remoteUrl || remoteUrl.indexOf('http') !== 0) return remoteUrl || '';

  const version = options.version || currentIconVersion || wx.getStorageSync(CACHE_VERSION_KEY) || '';
  const forceRefresh = !!options.forceRefresh;
  const retry = options.retry == null ? 1 : options.retry;

  const map = getCacheMap();
  const cached = map[remoteUrl];

  // 非强制刷新：检查本地缓存命中
  if (!forceRefresh && cached && cached.localPath && fileExists(cached.localPath)) {
    if (cached.version === version) {
      return cached.localPath;
    }
    deleteFile(cached.localPath);
  }

  // 下载，带重试
  for (let i = 0; i <= retry; i++) {
    const localPath = await downloadAndSave(remoteUrl);

    if (localPath && localPath !== remoteUrl) {
      map[remoteUrl] = { localPath, updatedAt: Date.now(), version };
      setCacheMap(map);
      return localPath;
    }

    if (i < retry) {
      await sleep(i === 0 ? 300 : 800);
    }
  }

  // 失败：返回远程 URL，让 image 自己加载
  return remoteUrl;
}

/**
 * 预加载图标列表，限流 + 重试 + 不阻塞
 */
async function preloadIcons(urlList, options = {}) {
  const list = Array.from(new Set((urlList || []).filter(Boolean)));
  if (list.length === 0) return;

  const concurrency = options.concurrency || 3;
  let index = 0;

  async function worker() {
    while (index < list.length) {
      const url = list[index++];
      try {
        await getCachedIconUrl(url, {
          ...options,
          retry: options.retry == null ? 2 : options.retry
        });
      } catch (e) {
        console.warn('[icon cache] preload failed:', url);
      }
    }
  }

  const workers = [];
  for (let i = 0; i < Math.min(concurrency, list.length); i++) {
    workers.push(worker());
  }

  await Promise.allSettled(workers);
}

function clearIconCache() {
  const map = getCacheMap();
  Object.keys(map).forEach(url => {
    const item = map[url];
    if (item && item.localPath) {
      deleteFile(item.localPath);
    }
  });
  try {
    wx.removeStorageSync(CACHE_MAP_KEY);
  } catch (e) {}
}

function syncIconCacheVersion(version) {
  try {
    const oldVersion = wx.getStorageSync(CACHE_VERSION_KEY);
    currentIconVersion = version || '';
    if (oldVersion && oldVersion !== currentIconVersion) {
      clearIconCache();
    }
    wx.setStorageSync(CACHE_VERSION_KEY, currentIconVersion);
  } catch (e) {}
}

module.exports = {
  getCachedIconUrl,
  preloadIcons,
  clearIconCache,
  syncIconCacheVersion
};
