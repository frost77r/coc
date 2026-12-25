const cocDomain = require('../../../utils/cache/domains/coc');
const bindingDomain = require('../../../utils/cache/domains/binding');
const cnStore = require('../../../utils/cnAccountStore');
const warStatus = require('../../../utils/warStatus');
const themeManager = require('../../../utils/themeManager');
const haptics = require('../../../utils/haptics');

const TODO_SNAP_KEY = 'coc_war_todo_snap_v1';
const TODO_SNAP_TTL_MS = 10 * 60 * 1000;

function normalizeTag(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return '';
  return s.startsWith('#') ? s : ('#' + s);
}

function parseCocTimeMs(str) {
  if (!str) return 0;
  const m = String(str).match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/);
  if (!m) return 0;
  return Date.UTC(
    parseInt(m[1], 10),
    parseInt(m[2], 10) - 1,
    parseInt(m[3], 10),
    parseInt(m[4], 10),
    parseInt(m[5], 10),
    parseInt(m[6], 10)
  );
}

function formatRemain(targetMs) {
  if (!targetMs) return '';
  const diff = targetMs - Date.now();
  if (diff <= 0) return '即将结束';
  const totalMin = Math.floor(diff / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h >= 24) {
    const d = Math.floor(h / 24);
    return d + '天' + (h % 24) + '小时';
  }
  return h + '小时' + m + '分';
}

Page({
  data: {
    themeStyle: '',
    loading: true,
    refreshing: false,
    error: '',

    totalAccounts: 0,
    pendingAccounts: 0,
    totalPendingAttacks: 0,
    activeWarsCount: 0,

    accountCards: [],
    clanPingCards: []
  },

  onLoad() {
    this.setData({ themeStyle: themeManager.getThemeStyle(wx.getStorageSync('appTheme') || 'default') });
    // SWR 瞬时预渲染：10 分钟内缓存立刻上屏，后台静默同步最新战况
    try {
      const snap = wx.getStorageSync(TODO_SNAP_KEY);
      if (snap && snap.ts && (Date.now() - snap.ts) < TODO_SNAP_TTL_MS && Array.isArray(snap.accountCards)) {
        this._loadedOnce = true;
        this.setData({
          loading: false,
          totalAccounts: snap.totalAccounts || 0,
          pendingAccounts: snap.pendingAccounts || 0,
          totalPendingAttacks: snap.totalPendingAttacks || 0,
          activeWarsCount: snap.activeWarsCount || 0,
          accountCards: snap.accountCards,
          clanPingCards: Array.isArray(snap.clanPingCards) ? snap.clanPingCards : []
        });
      }
    } catch (e) {}
    this._loadAll(false);
  },

  onPullDownRefresh() {
    this._loadAll(true).finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  onRefresh() {
    if (this.data.refreshing) return;
    this._loadAll(true);
  },

  async _loadAll(forceRefresh) {
    this.setData({
      loading: !this._loadedOnce,
      refreshing: !!forceRefresh,
      error: ''
    });

    try {
      const [playersRes, clansRes] = await Promise.all([
        bindingDomain.getPlayers({ preferCache: !forceRefresh, forceRefresh: !!forceRefresh }).catch(() => null),
        bindingDomain.getClans({ preferCache: !forceRefresh, forceRefresh: !!forceRefresh }).catch(() => null)
      ]);

      const players = (playersRes && Array.isArray(playersRes.data)) ? playersRes.data : [];
      const clans = (clansRes && Array.isArray(clansRes.data)) ? clansRes.data : [];

      if (players.length === 0 && clans.length === 0) {
        this._loadedOnce = true;
        this.setData({
          loading: false,
          refreshing: false,
          totalAccounts: 0,
          pendingAccounts: 0,
          totalPendingAttacks: 0,
          activeWarsCount: 0,
          accountCards: [],
          clanPingCards: []
        });
        return;
      }

      // 收集所有去重后的部落标签
      const clanTagMap = {};
      players.forEach(p => {
        const ct = normalizeTag(p.clanTag || (p.clan && p.clan.tag));
        if (ct) clanTagMap[ct] = p.clanName || (p.clan && p.clan.name) || ct;
      });
      clans.forEach(c => {
        const ct = normalizeTag(c.clanTag || c.tag);
        if (ct && !clanTagMap[ct]) clanTagMap[ct] = c.clanName || c.name || ct;
      });

      const uniqueClanTags = Object.keys(clanTagMap);

      // 并行查每个部落的当前普通部落战（若是 notInWar 再兜底查一次 CWL 状态）
      const warInfoMap = {};
      await Promise.all(uniqueClanTags.map(async (ct) => {
        try {
          const warRes = await cocDomain.getCurrentWar(ct, {
            preferCache: !forceRefresh,
            forceRefresh: !!forceRefresh
          }).catch(() => null);
          const war = warRes && warRes.data ? (warRes.data.data || warRes.data) : null;

          if (war && (war.state === 'inWar' || war.state === 'preparation' || war.state === 'warEnded')) {
            warInfoMap[ct] = { kind: 'war', war };
            return;
          }

          const status = await warStatus.getClanWarStatus(ct, { forceRefresh: !!forceRefresh }).catch(() => 'none');
          if (status === 'cwl') {
            warInfoMap[ct] = { kind: 'cwl', war: null };
          } else {
            warInfoMap[ct] = { kind: 'none', war: null };
          }
        } catch (e) {
          warInfoMap[ct] = { kind: 'none', war: null };
        }
      }));

      // 构建个人多号状态卡片
      let pendingAccounts = 0;
      let totalPendingAttacks = 0;

      const accountCards = players.map(p => {
        const pTag = normalizeTag(p.playerTag || p.tag);
        const isCn = !!(p.isCn || p.region === 'cn' || cnStore.isCnAccount(pTag));

        // 国服 JSON 账号：展示正在升级的工人/科技完工提醒
        if (isCn) {
          const adapted = cnStore.getAdaptedPlayer(pTag);
          const cnMeta = (adapted && adapted.cnMeta) || {};
          const doneCount = cnMeta.doneUpgradeCount || 0;
          const activeCount = cnMeta.activeUpgradeCount || 0;
          const nextUp = cnMeta.nextUpgrade;
          let statusText = '国服 JSON';
          let statusTone = 'idle';
          let subText = '国服 · 点击查看全村进度或更新 JSON';
          let priority = 4;

          if (doneCount > 0) {
            statusText = doneCount + ' 项已完工';
            statusTone = 'urgent';
            subText = '国服 · ' + (nextUp ? (nextUp.name + ' 已完工') : '有升级已完工') + ' · 建议分配工人';
            priority = 1;
          } else if (activeCount > 0) {
            statusText = activeCount + ' 项升级中';
            statusTone = 'prep';
            subText = '国服 · 最近完工 ' + (nextUp ? (nextUp.name + ' (' + nextUp.remText + ')') : '');
            priority = 2;
          }

          return {
            playerTag: pTag,
            playerName: p.playerName || p.name || pTag,
            townHallLevel: p.townHallLevel || (adapted && adapted.townHallLevel) || 0,
            clanTag: '',
            clanName: '国服',
            isCn: true,
            statusText,
            statusTone,
            subText,
            remainingAttacks: 0,
            priority
          };
        }

        const cTag = normalizeTag(p.clanTag || (p.clan && p.clan.tag));
        const cName = p.clanName || (p.clan && p.clan.name) || (cTag ? clanTagMap[cTag] : '无部落');
        const info = cTag ? warInfoMap[cTag] : null;

        let statusText = '暂无部落战';
        let statusTone = 'idle'; // 'urgent' | 'prep' | 'done' | 'cwl' | 'idle'
        let subText = cName;
        let remainingAttacks = 0;
        let priority = 5;

        if (!cTag) {
          statusText = '未加入部落';
          statusTone = 'idle';
          priority = 6;
        } else if (info && info.kind === 'cwl') {
          statusText = '联赛进行中';
          statusTone = 'cwl';
          subText = cName + ' · 请关注当日联赛出刀';
          priority = 2;
        } else if (info && info.kind === 'war' && info.war) {
          const w = info.war;
          const perMember = w.attacksPerMember || (w.teamSize === 50 ? 1 : 2);
          const members = (w.clan && Array.isArray(w.clan.members)) ? w.clan.members : [];
          const me = members.find(m => normalizeTag(m.tag) === pTag);

          if (!me) {
            statusText = w.state === 'inWar' ? '本场未参战' : (w.state === 'preparation' ? '准备日未上阵' : '上场未参战');
            statusTone = 'idle';
            subText = cName + ' · ' + (w.teamSize || 0) + 'v' + (w.teamSize || 0);
            priority = 4;
          } else if (w.state === 'inWar') {
            const used = Array.isArray(me.attacks) ? me.attacks.length : 0;
            remainingAttacks = Math.max(0, perMember - used);
            const remainTime = formatRemain(parseCocTimeMs(w.endTime));
            if (remainingAttacks > 0) {
              pendingAccounts += 1;
              totalPendingAttacks += remainingAttacks;
              statusText = '剩 ' + remainingAttacks + ' 刀待出';
              statusTone = 'urgent';
              subText = cName + ' · 已出 ' + used + '/' + perMember + ' · 距结束 ' + remainTime;
              priority = 0;
            } else {
              statusText = '已出满 ' + used + '/' + perMember;
              statusTone = 'done';
              subText = cName + ' · 距结束 ' + remainTime;
              priority = 3;
            }
          } else if (w.state === 'preparation') {
            const remainTime = formatRemain(parseCocTimeMs(w.startTime));
            statusText = '准备日已参战';
            statusTone = 'prep';
            subText = cName + ' · 距开战 ' + remainTime;
            priority = 1;
          } else {
            const used = Array.isArray(me.attacks) ? me.attacks.length : 0;
            statusText = '上场已结束';
            statusTone = 'idle';
            subText = cName + ' · 出刀 ' + used + '/' + perMember;
            priority = 5;
          }
        }

        return {
          playerTag: pTag,
          playerName: p.playerName || p.name || pTag,
          townHallLevel: p.townHallLevel || 0,
          clanTag: cTag,
          clanName: cName,
          statusText,
          statusTone,
          subText,
          remainingAttacks,
          priority
        };
      });

      accountCards.sort((a, b) => a.priority - b.priority || b.remainingAttacks - a.remainingAttacks);

      // 构建部落催刀卡片（仅展示正在战斗中 inWar 的部落）
      const clanPingCards = [];
      uniqueClanTags.forEach(ct => {
        const info = warInfoMap[ct];
        if (!info || info.kind !== 'war' || !info.war || info.war.state !== 'inWar') return;
        const w = info.war;
        const perMember = w.attacksPerMember || (w.teamSize === 50 ? 1 : 2);
        const our = w.clan || {};
        const enemy = w.opponent || {};
        const sortedMembers = (our.members || []).slice().sort((a, b) => (a.mapPosition || 0) - (b.mapPosition || 0));
        const missingList = [];
        let missingAttacksTotal = 0;

        sortedMembers.forEach((m, idx) => {
          const used = Array.isArray(m.attacks) ? m.attacks.length : 0;
          const rem = Math.max(0, perMember - used);
          if (rem > 0) {
            missingAttacksTotal += rem;
            missingList.push({
              pos: idx + 1,
              tag: m.tag,
              name: m.name || m.tag,
              used,
              perMember,
              remaining: rem
            });
          }
        });

        clanPingCards.push({
          clanTag: ct,
          clanName: our.name || clanTagMap[ct] || ct,
          enemyName: enemy.name || '对手',
          teamSize: w.teamSize || sortedMembers.length,
          ourStars: our.stars || 0,
          enemyStars: enemy.stars || 0,
          remainText: formatRemain(parseCocTimeMs(w.endTime)),
          missingCount: missingList.length,
          missingAttacksTotal,
          missingList
        });
      });

      this._loadedOnce = true;
      const nextPayload = {
        totalAccounts: players.length,
        pendingAccounts,
        totalPendingAttacks,
        activeWarsCount: clanPingCards.length,
        accountCards,
        clanPingCards
      };
      try {
        wx.setStorageSync(TODO_SNAP_KEY, { ts: Date.now(), ...nextPayload });
      } catch (e) {}
      this.setData({
        loading: false,
        refreshing: false,
        ...nextPayload
      });
    } catch (e) {
      this.setData({
        loading: false,
        refreshing: false,
        error: '加载账号开战状态失败，请下拉刷新重试'
      });
    }
  },

  onTapAccount(e) {
    const { clantag, playertag, tone } = e.currentTarget.dataset;
    if (playertag && cnStore.isCnAccount(playertag)) {
      wx.navigateTo({ url: '/pages/toolbox/village-progress/index' });
      return;
    }
    if (clantag && (tone === 'urgent' || tone === 'prep' || tone === 'done')) {
      wx.navigateTo({ url: '/pages/currentwar/index/index?tag=' + encodeURIComponent(clantag) });
    } else if (playertag) {
      wx.navigateTo({ url: '/pages/player/detail/detail?tag=' + encodeURIComponent(playertag) });
    }
  },

  onGoWar(e) {
    const tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.navigateTo({ url: '/pages/currentwar/index/index?tag=' + encodeURIComponent(tag) });
    }
  },

  onCopyClanPing(e) {
    const tag = e.currentTarget.dataset.tag;
    const card = (this.data.clanPingCards || []).find(c => c.clanTag === tag);
    if (!card) return;
    if (!card.missingList || card.missingList.length === 0) {
      wx.showToast({ title: '全员已出满刀，无需催刀', icon: 'none' });
      return;
    }
    const header = '【' + card.clanName + '】部落战催刀提醒（当前 ' + card.ourStars + ':' + card.enemyStars + '，距结束 ' + card.remainText + '，共 ' + card.missingList.length + ' 人剩 ' + card.missingAttacksTotal + ' 刀）：';
    const lines = card.missingList.map(m => '#' + m.pos + ' ' + m.name + '（剩 ' + m.remaining + ' 刀）');
    const text = [header].concat(lines).join('\n');
    wx.setClipboardData({
      data: text,
      success: () => {
        haptics.success();
        wx.showToast({ title: '催刀名单已复制，可直接发群', icon: 'success' });
      }
    });
  },

  onGoBind() {
    wx.navigateTo({ url: '/pages/binding/add/index?type=player' });
  }
});
