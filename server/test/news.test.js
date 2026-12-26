'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { newsService, getArticles, stripTags, presentNews, extractArticleBody, stripThinking } = require('../src/handlers/newsService');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

test('newsService getNews is anonymously available and safely empty without storage', async () => {
  const result = await newsService({ action: 'getNews', data: {} });
  assert.equal(result.ok, true);
  assert.ok(Array.isArray(result.data));
});

test('newsService rejects externally invoked syncNews', async () => {
  await assert.rejects(
    () => newsService({ action: 'syncNews', data: {}, openid: 'external-user' }),
    (err) => err && err.status === 403
  );
});

test('news listing parser extracts canonical article links and strips text markup', () => {
  const items = getArticles('<a href="/en/games/clashofclans/blog/updates/sample-post/">A <b>Title</b></a>');
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'A Title');
  assert.equal(items[0].category, 'updates');
  assert.equal(items[0].url, 'https://supercell.com/en/games/clashofclans/blog/updates/sample-post/');
  assert.equal(stripTags('A &amp; B'), 'A & B');
});

test('article body extraction keeps readable text and truncates long pages', () => {
  const text = extractArticleBody('<article class="article-content"><h1>Title</h1><p>' + '正文内容。'.repeat(5000) + '</p></article>');
  assert.ok(text.startsWith('Title'));
  assert.equal(text.length, 20000);
});

test('thinking filter removes think blocks and rejects English-only drafts', () => {
  assert.equal(stripThinking('<think>draft</think>更新说明如下。'), '更新说明如下。');
  assert.throws(() => stripThinking('We need to summarize this article'));
});

test('news presentation retains AI image URL and AI summary', () => {
  const [row] = presentNews([{ title: 'English', summary: 'Summary', titleZh: '中文', summaryZh: '摘要', aiSummary: '玩家要点', aiImageUrl: 'https://api.frost77r.cn/news/ai-1.webp' }]);
  assert.equal(row.aiImageUrl, 'https://api.frost77r.cn/news/ai-1.webp');
  assert.equal(row.aiSummary, '玩家要点');
  assert.equal(row.title, '中文');
  assert.equal(row.titleEn, 'English');
});

test('migration 009 adds the AI summary field to a fresh isolated database', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'news-migration-'));
  const file = path.join(dir, 'test.sqlite');
  try {
    const result = execFileSync(process.execPath, ['-e', "const db=require('./src/db').initDatabase(); console.log(db.prepare('PRAGMA table_info(official_news)').all().map(x=>x.name).includes('ai_summary_zh'))"], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, SQLITE_PATH: file }, encoding: 'utf8' });
    assert.equal(result.trim(), 'true');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('migration 008 adds the AI image URL field to a fresh isolated database', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'news-migration-'));
  const file = path.join(dir, 'test.sqlite');
  try {
    const result = execFileSync(process.execPath, ['-e', "const db=require('./src/db').initDatabase(); console.log(db.prepare('PRAGMA table_info(official_news)').all().map(x=>x.name).includes('ai_image_url'))"], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, SQLITE_PATH: file }, encoding: 'utf8' });
    assert.equal(result.trim(), 'true');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
