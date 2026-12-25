'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { newsService, getArticles, stripTags, presentNews } = require('../src/handlers/newsService');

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

test('news presentation prefers Chinese title and summary while retaining original English title', () => {
  const [translated, untranslated] = presentNews([
    { title: 'Clan War League update', summary: 'English summary', titleZh: '部落战联赛更新', summaryZh: '中文摘要' },
    { title: 'New season', summary: 'English only', titleZh: null, summaryZh: null },
  ]);
  assert.equal(translated.title, '部落战联赛更新');
  assert.equal(translated.summary, '中文摘要');
  assert.equal(translated.titleEn, 'Clan War League update');
  assert.equal(untranslated.title, 'New season');
  assert.equal(untranslated.summary, 'English only');
  assert.equal(untranslated.titleEn, 'New season');
});
