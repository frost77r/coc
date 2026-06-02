/**
 * COC 图标本地缓存服务
 * 将远程图标下载到小程序本地文件，加速后续加载
 * 支持 manifest version 感知：version 变化时自动清理旧图片
 */

const CACHE_MAP_KEY = 'cocIconCacheMap';
const CACHE_VERSION_KEY = 'cocIconCacheVersion';

let currentIconVersion = '';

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

function deleteFile(path) {
  try {
    if (path && fileExists(path)) {
      wx.getFileSystemManager().unlinkSync(path);
    }
  } catch (e) {}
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
 * 获取带 version 感知的缓存图标 URL
 * @param {string} remoteUrl - 远程图片 URL
 * @param {Object} options
 * @param {string} options.version - 当前 manifest version
 * @param {boolean} options.forceRefresh - 强制重新下载
 */
async function getCachedIconUrl(remoteUrl, options = {}) {
  if (!remoteUrl || remoteUrl.indexOf('http') !== 0) return remoteUrl || '';

  const version = options.version || currentIconVersion || wx.getStorageSync(CACHE_VERSION_KEY) || '';
  const forceRefresh = !!options.forceRefresh;

  const map = getCacheMap();
  const cached = map[remoteUrl];

  // 非强制刷新：检查本地缓存是否命中且 version 一致
  if (!forceRefresh && cached && cached.localPath && fileExists(cached.localPath)) {
    if (cached.version === version) {
      return cached.localPath;
    }
    // version 不一致，删除旧文件
    deleteFile(cached.localPath);
  }

  // 重新下载
  const localPath = await downloadAndSave(remoteUrl);

  if (localPath && localPath !== remoteUrl) {
    map[remoteUrl] = {
      localPath,
      updatedAt: Date.now(),
      version
    };
    setCacheMap(map);
  }

  return localPath || remoteUrl;
}

/**
 * 预加载图标列表
 * @param {string[]} urlList
 * @param {Object} options
 * @param {string} options.version - manifest version
 * @param {boolean} options.forceRefresh - 强制重新下载
 */
async function preloadIcons(urlList, options = {}) {
  const list = Array.from(new Set((urlList || []).filter(Boolean)));
  if (list.length === 0) return;

  const concurrency = 6;
  let index = 0;

  async function worker() {
    while (index < list.length) {
      const url = list[index++];
      await getCachedIconUrl(url, options);
    }
  }

  const workers = [];
  for (let i = 0; i < Math.min(concurrency, list.length); i++) {
    workers.push(worker());
  }

  await Promise.all(workers);
}

/**
 * 清理所有图片缓存
 */
function clearIconCache() {
  const map = getCacheMap();
  const fs = wx.getFileSystemManager();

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

/**
 * 同步 manifest version，version 变化时清理旧图片缓存
 */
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
