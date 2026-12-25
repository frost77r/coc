'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { getDb, now } = require('../db');
const cache = require('../cache');

const BLOG_URL = 'https://supercell.com/en/games/clashofclans/blog/';
const PUBLIC_DIR = '/opt/coc-api/public/news';
const PUBLIC_BASE = 'https://api.frost77r.cn/news/';
const CACHE_KEY = 'officialNews:list';
const CACHE_TTL_MS = 15 * 60 * 1000;
const ACTIONS = ['getNews', 'syncNews', 'health'];

function decodeHtml(value) {
  return String(value || '').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&nbsp;/gi, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}
function stripTags(value) { return decodeHtml(String(value || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim(); }
function meta(html, keys) {
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const patterns = [new RegExp(`<meta\\b[^>]*(?:property|name)=["']${escaped}["'][^>]*content=["']([^"']*)["'][^>]*>`, 'i'), new RegExp(`<meta\\b[^>]*content=["']([^"']*)["'][^>]*(?:property|name)=["']${escaped}["'][^>]*>`, 'i')];
    for (const re of patterns) { const m = html.match(re); if (m) return decodeHtml(m[1]); }
  }
  return '';
}
function getArticles(html) {
  const found = new Map();
  const re = /<a\b[^>]*href=["']([^"']*\/en\/games\/clashofclans\/blog\/([^"']+))["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) && found.size < 40) {
    const href = m[1].split(/[?#]/)[0];
    if (!/\/blog\/[^/]+\/[^/]+\/?$/.test(href) || /\/blog\/page\//.test(href)) continue;
    const title = stripTags(m[3]);
    if (!title || found.has(href)) continue;
    found.set(href, { url: new URL(href, BLOG_URL).toString(), title, category: href.split('/').filter(Boolean).at(-2) });
  }
  return [...found.values()];
}
function readNews() {
  return getDb().prepare('SELECT id, title, summary, image_url AS imageUrl, published_at AS publishedAt, url, category FROM official_news ORDER BY published_at DESC, id DESC').all();
}
function getNews() {
  try {
    const hit = cache.get(CACHE_KEY);
    if (hit && hit.expiresAtMs > Date.now() && Array.isArray(hit.payload)) return { ok: true, data: hit.payload, cached: true };
    const data = readNews();
    cache.set(CACHE_KEY, data, CACHE_TTL_MS);
    return { ok: true, data, cached: false };
  } catch (err) {
    console.warn('newsService getNews failed:', err.message);
    return { ok: true, data: [], cached: false };
  }
}
async function fetchText(url) {
  const resp = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 COCNews/1.0', Accept: 'text/html' }, signal: AbortSignal.timeout(12000) });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp.text();
}
async function saveImage(imageUrl) {
  if (!imageUrl || !/^https:\/\//i.test(imageUrl)) return '';
  try {
    const resp = await fetch(imageUrl, { headers: { 'User-Agent': 'Mozilla/5.0 COCNews/1.0' }, signal: AbortSignal.timeout(10000) });
    if (!resp.ok) return '';
    const type = (resp.headers.get('content-type') || '').split(';')[0].toLowerCase();
    const ext = ({ 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/avif': '.avif' })[type];
    if (!ext) return '';
    const bytes = Buffer.from(await resp.arrayBuffer());
    if (!bytes.length || bytes.length > 8 * 1024 * 1024) return '';
    fs.mkdirSync(PUBLIC_DIR, { recursive: true, mode: 0o755 });
    const name = `${crypto.createHash('sha256').update(imageUrl).digest('hex').slice(0, 24)}${ext}`;
    fs.writeFileSync(path.join(PUBLIC_DIR, name), bytes, { mode: 0o644 });
    return `${PUBLIC_BASE}${name}`;
  } catch (err) {
    console.warn('news image download failed:', err.message);
    return '';
  }
}
async function syncNews() {
  let existing = [];
  try { existing = readNews(); } catch { /* migration may not yet be applied */ }
  try {
    const html = await fetchText(BLOG_URL);
    const articles = getArticles(html);
    if (!articles.length) throw new Error('博客列表未解析到文章');
    const rows = [];
    for (const article of articles.slice(0, 20)) {
      try {
        const body = await fetchText(article.url);
        const title = meta(body, ['og:title']) || (body.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || article.title;
        const summary = meta(body, ['og:description', 'description']);
        const remoteImage = meta(body, ['og:image', 'twitter:image']);
        const imageUrl = await saveImage(remoteImage);
        const rawDate = meta(body, ['article:published_time', 'og:published_time']) || ((body.match(/<time\b[^>]*datetime=["']([^"']+)/i) || [])[1] || '');
        const parsedTime = Date.parse(rawDate);
        rows.push({ title: stripTags(title), summary: stripTags(summary), imageUrl, publishedAt: Number.isFinite(parsedTime) ? parsedTime : 0, url: article.url, category: article.category });
      } catch (err) { console.warn('news article parse failed:', article.url, err.message); }
    }
    if (!rows.length) throw new Error('没有成功解析文章详情');
    const db = getDb();
    const insert = db.prepare(`INSERT INTO official_news (title, summary, image_url, published_at, url, category, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(url) DO UPDATE SET title=excluded.title, summary=excluded.summary,
      image_url=CASE WHEN excluded.image_url='' THEN official_news.image_url ELSE excluded.image_url END,
      published_at=excluded.published_at, category=excluded.category, updated_at=excluded.updated_at`);
    db.transaction((items) => { for (const item of items) insert.run(item.title, item.summary, item.imageUrl, item.publishedAt, item.url, item.category, now()); })(rows);
    cache.del(CACHE_KEY);
    return { ok: true, count: rows.length, data: readNews() };
  } catch (err) {
    console.warn('news sync failed, preserving existing data:', err.message);
    return { ok: existing.length > 0, count: existing.length, data: existing, degraded: true, message: existing.length ? '官方博客暂不可达，已保留现有资讯' : '官方博客暂不可达，暂时没有可用资讯' };
  }
}
async function newsService(ctx) {
  if (!ACTIONS.includes(ctx.action)) return { ok: false, message: `未知 action: ${ctx.action}` };
  if (ctx.action === 'health') return { ok: true, service: 'newsService', count: (() => { try { return readNews().length; } catch { return 0; } })() };
  if (ctx.action === 'getNews') return getNews();
  if (!ctx.internal) { const err = new Error('仅允许内部定时任务触发'); err.status = 403; throw err; }
  return syncNews();
}
module.exports = { newsService, getArticles, stripTags };
