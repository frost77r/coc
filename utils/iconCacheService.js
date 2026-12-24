/**
 * COC 图标本地缓存服务
 * 将远程图标下载到小程序本地文件，加速后续加载
 * 支持 manifest version 感知 + TTL 过期 + 数量上限 + 重试
 */

const CACHE_MAP_KEY = 'cocIconCacheMap';
const CACHE_VERSION_KEY = 'cocIconCacheVersion';

const MAX_ICON_CACHE_COUNT = 120;
const ICON_CACHE_TTL = 7 * 24 * 60 * 60 * 1000; // 7 天

let currentIconVersion = '';
// 同一图标在本地文件落盘前被多个页面/预加载任务请求时复用同一下载。
const pendingIconDownloads = Object.create(null);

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
 * 清理缓存：过期 + 版本不一致 + 数量超限
 */
function cleanupCacheMap(map, version) {
  const now = Date.now();
  let cleaned = false;
  const keys = Object.keys(map);

  // 1. 删除过期的
  for (const url of keys) {
    const item = map[url];
    if (item && item.expireAt && item.expireAt < now) {
      deleteFile(item.localPath);
      delete map[url];
      cleaned = true;
    }
  }

  // 2. 删除版本不一致的
  if (version) {
    for (const url of Object.keys(map)) {
      const item = map[url];
      if (item && item.version && item.version !== version) {
        deleteFile(item.localPath);
        delete map[url];
        cleaned = true;
      }
    }
  }

  // 3. 数量超限时按 lastUsedAt 从旧到新删除
  const remaining = Object.keys(map);
  if (remaining.length > MAX_ICON_CACHE_COUNT) {
    const sorted = remaining
      .map(url => ({ url, lastUsedAt: map[url].lastUsedAt || 0 }))
      .sort((a, b) => a.lastUsedAt - b.lastUsedAt);

    const toDelete = sorted.slice(0, remaining.length - MAX_ICON_CACHE_COUNT);
    toDelete.forEach(({ url }) => {
      deleteFile(map[url] && map[url].localPath);
      delete map[url];
    });
    cleaned = true;
  }

  return cleaned;
}

/**
 * 获取带 version 感知的缓存图标 URL，支持重试
 */
function getCachedIconUrl(remoteUrl, options = {}) {
  if (!remoteUrl || remoteUrl.indexOf('http') !== 0) return Promise.resolve(remoteUrl || '');

  const version = options.version || currentIconVersion || wx.getStorageSync(CACHE_VERSION_KEY) || '';
  const forceRefresh = !!options.forceRefresh;
  const pendingKey = `${version}|${forceRefresh ? 'refresh|' : ''}${remoteUrl}`;
  if (pendingIconDownloads[pendingKey]) return pendingIconDownloads[pendingKey];

  const pending = resolveCachedIconUrl(remoteUrl, options).then(
    result => {
      delete pendingIconDownloads[pendingKey];
      return result;
    },
    error => {
      delete pendingIconDownloads[pendingKey];
      throw error;
    }
  );
  pendingIconDownloads[pendingKey] = pending;
  return pending;
}

async function resolveCachedIconUrl(remoteUrl, options = {}) {
  if (!remoteUrl || remoteUrl.indexOf('http') !== 0) return remoteUrl || '';

  const version = options.version || currentIconVersion || wx.getStorageSync(CACHE_VERSION_KEY) || '';
  const forceRefresh = !!options.forceRefresh;
  const retry = options.retry == null ? 1 : options.retry;

  let map = getCacheMap();
  const cached = map[remoteUrl];

  // 非强制刷新：检查本地缓存命中
  if (!forceRefresh && cached && cached.localPath && fileExists(cached.localPath)) {
    if (cached.version === version) {
      // 更新 lastUsedAt
      cached.lastUsedAt = Date.now();
      setCacheMap(map);
      return cached.localPath;
    }
    deleteFile(cached.localPath);
  }

  // 下载，带重试
  for (let i = 0; i <= retry; i++) {
    const localPath = await downloadAndSave(remoteUrl);

    if (localPath && localPath !== remoteUrl) {
      map = getCacheMap(); // 重新读取，避免并发覆盖
      map[remoteUrl] = {
        localPath,
        version,
        updatedAt: Date.now(),
        lastUsedAt: Date.now(),
        expireAt: Date.now() + ICON_CACHE_TTL
      };
      setCacheMap(map);
      return localPath;
    }

    if (i < retry) {
      await sleep(i === 0 ? 300 : 800);
    }
  }

  // 失败：返回远程 URL
  return remoteUrl;
}

/**
 * 预加载图标列表，限流 + 重试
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
      // 版本变化：清理旧版本缓存
      const map = getCacheMap();
      const cleaned = cleanupCacheMap(map, currentIconVersion);
      if (cleaned) setCacheMap(map);
    }

    wx.setStorageSync(CACHE_VERSION_KEY, currentIconVersion);
  } catch (e) {}
}

/**
 * 强制清理所有过期和超限缓存
 */
function forceCleanup() {
  try {
    const map = getCacheMap();
    const version = currentIconVersion || wx.getStorageSync(CACHE_VERSION_KEY) || '';
    const cleaned = cleanupCacheMap(map, version);
    if (cleaned) setCacheMap(map);
  } catch (e) {}
}

module.exports = {
  getCachedIconUrl,
  preloadIcons,
  clearIconCache,
  syncIconCacheVersion,
  forceCleanup
};
