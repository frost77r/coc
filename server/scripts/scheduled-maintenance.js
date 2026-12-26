'use strict';
// Internal systemd entrypoint; never exposed through an HTTP listener.
const { initDatabase } = require('../src/db');
const { handlers } = require('../src/handlers');

async function run() {
  initDatabase();
  const action = process.argv[2];
  if (action === 'warm') {
    const result = await handlers.cacheWarmService({ action: 'warmHotData', data: { playerLimit: 20, clanLimit: 20, eventClanLimit: 20, concurrency: 4 } });
    if (!result || !result.ok) throw new Error((result && result.message) || 'cache warm failed');
    console.log(JSON.stringify({ action, playerSummary: result.playerSummary, clanSummary: result.clanSummary }));
    return;
  }
  if (action === 'close-expired') {
    const result = await handlers.leagueService({ action: 'closeExpiredLeagueSignups', data: {} });
    if (!result || !result.ok) throw new Error((result && result.message) || 'close expired signups failed');
    console.log(JSON.stringify({ action, closedCount: result.closedCount }));
    return;
  }
  if (action === 'meta-armies') {
    const result = await handlers.metaArmyService({
      action: 'syncHotArmies',
      internal: true,
      data: { playerLimit: 80, concurrency: 2, delayMs: 250 },
    });
    if (!result || !result.ok) throw new Error((result && result.message) || 'meta armies sync failed');
    console.log(JSON.stringify({
      action,
      playersSampled: result.playersSampled,
      battlesAnalyzed: result.battlesAnalyzed,
      archetypeCount: result.archetypeCount,
      sampleDate: result.sampleDate,
    }));
    return;
  }
  if (action === 'news') {
    const result = await handlers.newsService({ action: 'syncNews', internal: true, data: {} });
    console.log(JSON.stringify({ action, count: result.count, degraded: !!result.degraded }));
    return;
  }
  if (action === 'dispatch-reminders') {
    const result = await handlers.reminderService({ action: 'dispatchDueReminders', internal: true, data: {} });
    console.log(JSON.stringify({ action, ...result }));
    return;
  }
  throw new Error('usage: scheduled-maintenance.js warm|close-expired|meta-armies|news|dispatch-reminders');
}

run().catch((err) => {
  console.error('scheduled maintenance failed:', err.message);
  process.exitCode = 1;
});
