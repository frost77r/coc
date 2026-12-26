'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const runFile = promisify(execFile);
const { getDb, now } = require('../db');
const cache = require('../cache');

const BLOG_URL = 'https://supercell.com/en/games/clashofclans/blog/';
const PUBLIC_DIR = '/opt/coc-api/public/news';
const PUBLIC_BASE = 'https://api.frost77r.cn/news/';
const CACHE_KEY = 'officialNews:list';
const CACHE_TTL_MS = 15 * 60 * 1000;
const ACTIONS = ['getNews', 'getNewsDetail', 'syncNews', 'health'];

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
function extractArticleBody(html) {
  const candidates = [];
  const re = /<(article|main|div)\b[^>]*(?:class|id)=["'][^"']*(?:article|content|post|blog|richtext|prose)[^"']*["'][^>]*>([\s\S]*?)<\/\1>/gi;
  let match;
  while ((match = re.exec(html)) && candidates.length < 20) {
    const text = stripTags(match[2]);
    if (text.length > 120) candidates.push(text);
  }
  if (!candidates.length) {
    const body = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
    if (body) candidates.push(stripTags(body[1]));
  }
  return (candidates.sort((a, b) => b.length - a.length)[0] || '').slice(0, 20000);
}
function readNews() {
  return getDb().prepare('SELECT id, title, summary, title_zh AS titleZh, summary_zh AS summaryZh, ai_summary_zh AS aiSummary, image_url AS imageUrl, ai_image_url AS aiImageUrl, published_at AS publishedAt, url, category FROM official_news ORDER BY published_at DESC, id DESC').all();
}
function presentNews(rows) {
  return rows.map((row) => ({ ...row, title: row.titleZh || row.title, summary: row.titleZh ? (row.summaryZh || '') : row.summary, titleEn: row.title }));
}
function presentNewsDetail(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.titleZh || row.title,
    titleEn: row.title,
    imageUrl: row.imageUrl,
    aiImageUrl: row.aiImageUrl,
    category: row.category,
    publishedAt: row.publishedAt,
    aiDetail: row.aiDetail || '',
    aiSummary: row.aiSummary || '',
    url: row.url,
  };
}
function getNewsDetail(id) {
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId < 1) return { ok: false, message: '资讯编号无效' };
  try {
    const row = getDb().prepare('SELECT id, title, title_zh AS titleZh, ai_summary_zh AS aiSummary, ai_detail_zh AS aiDetail, image_url AS imageUrl, ai_image_url AS aiImageUrl, published_at AS publishedAt, url, category FROM official_news WHERE id = ?').get(numericId);
    if (!row) return { ok: false, message: '资讯不存在' };
    return { ok: true, data: presentNewsDetail(row) };
  } catch (err) {
    console.warn('newsService getNewsDetail failed:', err.message);
    return { ok: false, message: '资讯详情暂不可用' };
  }
}
function getNews() {
  try {
    const hit = cache.get(CACHE_KEY);
    if (hit && hit.expiresAtMs > Date.now() && Array.isArray(hit.payload)) return { ok: true, data: hit.payload, cached: true };
    const data = presentNews(readNews());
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
async function getTranslationKey() {
  const Database = require('better-sqlite3');
  const db = new Database('/opt/metapi/data/hub.db', { readonly: true, fileMustExist: true });
  try {
    const row = db.prepare('SELECT key FROM downstream_api_keys WHERE id = ? AND enabled = 1').get(15);
    return row && row.key;
  } finally { db.close(); }
}
async function getImageGenerationKey() {
  const Database = require('better-sqlite3');
  const db = new Database('/opt/metapi/data/hub.db', { readonly: true, fileMustExist: true });
  try {
    const row = db.prepare('SELECT key FROM downstream_api_keys WHERE id = ? AND enabled = 1').get(21);
    return row && row.key;
  } finally { db.close(); }
}
async function generateAiImage(item, key) {
  const prompt = `Create an original landscape illustration for a Clash of Clans official news article. Use a polished, colorful Clash of Clans cartoon game-art style. Make the scene clearly relevant to this news: interpret the subject of the title and summary visually, with specific fitting setting and objects (for example, winter hunting means a snowy village; a forge event means a blacksmith workshop; equipment rarity means glowing fantasy equipment). English title: ${item.title}. English summary: ${item.summary || 'No summary provided.'}. Compose an attractive scene with its visual focal point in the upper and middle areas; keep the lower part of the image slightly darker and visually calm so a headline can be overlaid. No text, no letters, no logo, no watermark.`;
  const resp = await fetch('http://127.0.0.1:38471/v1/images/generations', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'gpt-image-2.6-sunburst', prompt, size: '1536x1024' }),
    signal: AbortSignal.timeout(50000),
  });
  if (!resp.ok) throw new Error(`image generation HTTP ${resp.status}`);
  const payload = await resp.json();
  const itemData = payload?.data?.[0];
  if (typeof itemData?.b64_json === 'string' && itemData.b64_json) return Buffer.from(itemData.b64_json, 'base64');
  if (typeof itemData?.url === 'string' && itemData.url) {
    const parsed = new URL(itemData.url);
    if (parsed.protocol !== 'https:') throw new Error('generated image URL must use HTTPS');
    fs.mkdirSync(PUBLIC_DIR, { recursive: true, mode: 0o755 });
    const tempPath = path.join(PUBLIC_DIR, `.generated-${process.pid}-${crypto.randomBytes(8).toString('hex')}`);
    try {
      await runFile('curl', ['--fail', '--silent', '--show-error', '--location', '--proto', '=https', '--proto-redir', '=https', '--max-filesize', '25165824', '--max-time', '30', '--proxy', 'http://127.0.0.1:7890', '--output', tempPath, parsed.toString()], { timeout: 35000 });
      const bytes = fs.readFileSync(tempPath);
      if (!bytes.length || bytes.length > 24 * 1024 * 1024) throw new Error('generated image size invalid');
      return bytes;
    } finally { try { fs.unlinkSync(tempPath); } catch { /* no temporary file */ } }
  }
  throw new Error('image generation response missing image data');
}
function isPng(bytes) { return Buffer.isBuffer(bytes) && bytes.length >= 24 && bytes.length <= 24 * 1024 * 1024 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && bytes.toString('ascii', 12, 16) === 'IHDR'; }
async function generateMissingNewsImages(db) {
  const pending = db.prepare("SELECT id, title, summary FROM official_news WHERE ai_image_url IS NULL OR trim(ai_image_url) = '' ORDER BY published_at DESC, id DESC LIMIT 3").all();
  if (!pending.length) return 0;
  let key;
  try { key = await getImageGenerationKey(); } catch { return 0; }
  if (!key) return 0;
  const update = db.prepare("UPDATE official_news SET ai_image_url = ?, updated_at = ? WHERE id = ? AND (ai_image_url IS NULL OR trim(ai_image_url) = '')");
  let generatedCount = 0;
  for (const item of pending) {
    try {
      const bytes = await generateAiImage(item, key);
      if (!bytes.length || bytes.length > 24 * 1024 * 1024) throw new Error('generated image size invalid');
      fs.mkdirSync(PUBLIC_DIR, { recursive: true, mode: 0o755 });
      const base = `ai-${item.id}`;
      const tmpBase = `.ai-${item.id}-${crypto.randomBytes(8).toString('hex')}`;
      const tmpPng = path.join(PUBLIC_DIR, `${tmpBase}.png`);
      const tmpWebp = path.join(PUBLIC_DIR, `${tmpBase}.webp`);
      const finalPng = path.join(PUBLIC_DIR, `${base}.png`);
      const finalWebp = path.join(PUBLIC_DIR, `${base}.webp`);
      fs.writeFileSync(tmpPng, bytes, { mode: 0o644, flag: 'wx' });
      let filename = `${base}.png`;
      try {
        await runFile('cwebp', ['-quiet', '-resize', '1080', '0', '-q', '80', tmpPng, '-o', tmpWebp], { timeout: 30000 });
        fs.renameSync(tmpWebp, finalWebp);
        filename = `${base}.webp`;
      } catch { fs.renameSync(tmpPng, finalPng); }
      try { fs.unlinkSync(tmpPng); } catch { /* converted to WebP */ }
      generatedCount += update.run(`${PUBLIC_BASE}${filename}`, now(), item.id).changes;
    } catch (err) { console.warn('news AI image generation failed for item:', item.id, err.message); }
  }
  return generatedCount;
}
// 代码层过滤模型思考泄漏：剥离 think 标签；若开头是英文思考草稿（We need/The user wants 等），
// 截取从第一个中文句段开始；最终仍以英文思考开头则视为无效，抛错走重试。
function stripThinking(text) {
  let value = String(text || '').replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, '').trim();
  const chineseStart = value.search(/[\u3400-\u9fff]/);
  if (chineseStart > 0 && /^(we need|the user|user wants|analysis:|we should)/i.test(value)) value = value.slice(chineseStart);
  if (!value || /^(we need|the user|user wants|analysis:|we should)/i.test(value)) throw new Error('AI response contained no usable Chinese content');
  return value;
}
async function requestTierflow(prompt) {
  const key = await getTranslationKey();
  if (!key) throw new Error('translation key unavailable');
  const resp = await fetch('http://127.0.0.1:38471/v1/chat/completions', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'tierflow', messages: [{ role: 'user', content: prompt }], temperature: 0.3 }),
    signal: AbortSignal.timeout(90000),
  });
  if (!resp.ok) throw new Error(`translation HTTP ${resp.status}`);
  const payload = await resp.json();
  return stripThinking(payload?.choices?.[0]?.message?.content || '');
}
async function translateText(text, mode = 'summary') {
  const prompt = mode === 'detail'
    ? `请将以下 Supercell《部落冲突》官方文章整理为准确、易读的中文详细解读。使用分段小标题和要点，覆盖明确的时间、奖励、改动内容、参与方式；没有的信息不要猜测。游戏术语使用官方中文译名。只输出中文正文，不要思考过程。\n\n${text.slice(0, 20000)}`
    : `请用简洁中文概括以下《部落冲突》官方资讯，保留核心内容与关键时间/奖励，术语使用官方译名。只输出摘要，不要思考过程。\n\n${text.slice(0, 12000)}`;
  return requestTierflow(prompt);
}
async function translateMissingNews(db) {
  const pending = db.prepare("SELECT id, title, summary FROM official_news WHERE title_zh IS NULL OR trim(title_zh) = '' ORDER BY published_at DESC, id DESC LIMIT 6").all();
  if (!pending.length) return;
  const update = db.prepare("UPDATE official_news SET title_zh = ?, summary_zh = ?, updated_at = ? WHERE id = ? AND (title_zh IS NULL OR trim(title_zh) = '')");
  for (const item of pending) {
    try {
      const content = await requestTierflow(`将以下部落冲突官方资讯标题和摘要翻译成简体中文。保留游戏专有名词并使用官方中文译名。只返回 JSON 对象，不要代码围栏或额外文字，格式为 {"title_zh":"...","summary_zh":"..."}。\n标题：${item.title}\n摘要：${item.summary || ''}`);
      const translated = JSON.parse(content);
      if (!translated.title_zh || typeof translated.summary_zh !== 'string') throw new Error('invalid translation response');
      update.run(translated.title_zh.trim(), translated.summary_zh.trim(), now(), item.id);
    } catch (err) { console.warn('news translation failed for item:', item.id, err.message); }
  }
}
async function summarizeMissingNews(db) {
  const pending = db.prepare("SELECT id, title, summary FROM official_news WHERE ai_summary_zh IS NULL OR trim(ai_summary_zh) = '' ORDER BY published_at DESC, id DESC LIMIT 6").all();
  if (!pending.length) return;
  const update = db.prepare("UPDATE official_news SET ai_summary_zh = ?, updated_at = ? WHERE id = ? AND (ai_summary_zh IS NULL OR trim(ai_summary_zh) = '')");
  for (const item of pending) {
    try { update.run(await translateText(`标题：${item.title}\n摘要：${item.summary || ''}`, 'summary'), now(), item.id); }
    catch (err) { console.warn('news AI summary failed for item:', item.id, err.message); }
  }
}
async function syncMissingArticleContent(db) {
  const pending = db.prepare("SELECT id, title, summary, url, body_en AS bodyEn, ai_summary_zh AS aiSummary, ai_detail_zh AS aiDetail FROM official_news WHERE trim(COALESCE(body_en, '')) = '' OR trim(COALESCE(ai_detail_zh, '')) = '' ORDER BY published_at DESC, id DESC LIMIT 6").all();
  const updateBody = db.prepare("UPDATE official_news SET body_en = ?, updated_at = ? WHERE id = ? AND trim(COALESCE(body_en, '')) = ''");
  const updateDetail = db.prepare("UPDATE official_news SET ai_detail_zh = ?, updated_at = ? WHERE id = ? AND trim(COALESCE(ai_detail_zh, '')) = ''");
  for (const item of pending) {
    let body = item.bodyEn || '';
    if (!body) {
      try { body = extractArticleBody(await fetchText(item.url)); if (body) updateBody.run(body, now(), item.id); }
      catch (err) { console.warn('news article body fetch failed:', item.id, err.message); }
    }
    if (!item.aiDetail && body) {
      try { updateDetail.run(await translateText(`标题：${item.title}\n摘要：${item.summary || ''}\n正文：${body}`, 'detail'), now(), item.id); }
      catch (err) { console.warn('news detail generation failed:', item.id, err.message); }
    }
  }
}
async function syncNews() {
  const db = getDb();
  try {
    const html = await fetchText(BLOG_URL);
    const articles = getArticles(html);
    if (!articles.length) throw new Error('博客列表未解析到文章');
    const upsert = db.prepare(`INSERT INTO official_news (title, summary, image_url, published_at, url, category, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(url) DO UPDATE SET title=excluded.title, summary=excluded.summary, image_url=COALESCE(NULLIF(excluded.image_url,''),official_news.image_url), updated_at=excluded.updated_at`);
    for (const article of articles) {
      try {
        const articleHtml = await fetchText(article.url);
        const summary = meta(articleHtml, ['description', 'og:description']);
        const imageUrl = meta(articleHtml, ['og:image']);
        const published = Date.parse(meta(articleHtml, ['article:published_time']) || '') || now();
        const savedImage = await saveImage(imageUrl);
        upsert.run(article.title, summary, savedImage || imageUrl, published, article.url, article.category, now(), now());
      } catch (err) { console.warn('news article sync failed:', article.url, err.message); }
    }
    await translateMissingNews(db);
    await summarizeMissingNews(db);
    await syncMissingArticleContent(db);
    await generateMissingNewsImages(db);
    cache.del(CACHE_KEY);
    return { ok: true, count: articles.length, data: presentNews(readNews()) };
  } catch (err) {
    console.warn('news sync failed, preserving existing data:', err.message);
    try {
      await generateMissingNewsImages(db);
      cache.del(CACHE_KEY);
      const rows = readNews();
      return { ok: rows.length > 0, count: rows.length, data: presentNews(rows), degraded: true, message: rows.length ? '官方博客暂不可达，已保留现有资讯' : '官方博客暂不可达，暂时没有可用资讯' };
    } catch (fallbackErr) { return { ok: false, message: '资讯同步失败' }; }
  }
}
async function newsService(ctx) {
  const action = ctx.action;
  const data = ctx.data || {};
  if (!ACTIONS.includes(action)) return { ok: false, message: `未知 action: ${action}` };
  if (action === 'getNews') return getNews();
  if (action === 'getNewsDetail') return getNewsDetail(data.id);
  if (action === 'health') return { ok: true, service: 'newsService', count: (() => { try { return readNews().length; } catch { return 0; } })() };
  if (!ctx.internal) { const err = new Error('仅允许内部定时任务触发'); err.status = 403; throw err; }
  return syncNews();
}
module.exports = { newsService, getArticles, stripTags, presentNews, extractArticleBody, stripThinking, getNewsDetail };
