'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { newsService, getArticles, stripTags } = require('../src/handlers/newsService');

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

