const cocDomain = require('../../../utils/cache/domains/coc');
const bindingDomain = require('../../../utils/cache/domains/binding');
const { DEFAULT_CLAN } = require('../../../utils/storageKeys');
const themeManager = require('../../../utils/themeManager');
const haptics = require('../../../utils/haptics');
const cwlData = require('../data/cwlMedalData');

const RANKS = [1, 2, 3, 4, 5, 6, 7, 8];
const STARS = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const WINS = [0, 1, 2, 3, 4, 5, 6, 7];

const QUICK_GROUPS = [
  { label: '冠军', index: 0 },
  { label: '大师', index: 3 },
  { label: '水晶', index: 6 },
  { label: '黄金', index: 9 },
  { label: '白银', index: 12 },
  { label: '青铜', index: 15 }
];

function normalizeTag(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return '';
  return s.startsWith('#') ? s : ('#' + s);
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  }
  const runners = [];
  const count = Math.min(limit, items.length);
  for (let i = 0; i < count; i++) runners.push(next());
  await Promise.all(runners);
  return results;
}

Page({
  data: {
    themeStyle: '',
    activeTab: 'calc', // 'calc' | 'bonus'

    // 奖章计算器
    leagues: cwlData.CWL_LEAGUES,
    leagueNames: cwlData.CWL_LEAGUES.map(l => l.name),
    quickGroups: QUICK_GROUPS,
    leagueIndex: 3, // 默认大师 I
    ranks: RANKS,
    selectedRank: 1,
    starsList: STARS,
    selectedStars: 8,
    winsList: WINS,
    selectedWins: 5,

    calcResult: null,
    rankRewards: [],

    // 发奖推荐助手
    boundClans: [],
    clanTagInput: '',
    loadingCwl: false,
    cwlError: '',
    cwlClanName: '',
    cwlSeason: '',
    cwlStateText: '',
    cwlLeagueName: '',
    cwlWins: 0,
    cwlRoundsCount: 0,
    bonusSlots: 5,
    penalizeMissed: true,
    members: [],
    selectedBonusCount: 0
  },

  onLoad() {
    this.setData({ themeStyle: themeManager.getThemeStyle(wx.getStorageSync('appTheme') || 'default') });
    this._recomputeCalc();
    this._loadBoundClans();
  },

  async _loadBoundClans() {
    try {
      const def = wx.getStorageSync(DEFAULT_CLAN) || null;
      const res = await bindingDomain.getClans({ preferCache: true }).catch(() => null);
      const clans = (res && Array.isArray(res.data)) ? res.data : [];
      const defFromList = clans.find(c => c && c.isDefault) || clans[0] || null;
      const tag = (def && (def.clanTag || def.tag)) || (defFromList && (defFromList.clanTag || defFromList.tag)) || '';
      this.setData({
        boundClans: clans,
        clanTagInput: tag
      });
    } catch (e) {}
  },

  onSelectTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (!tab || tab === this.data.activeTab) return;
    haptics.tap();
    this.setData({ activeTab: tab });
    if (tab === 'bonus' && this.data.members.length === 0 && !this.data.loadingCwl && this.data.clanTagInput) {
      this.onFetchCwlBonus();
    }
  },

  onLeaguePickerChange(e) {
    const idx = Number(e.detail.value) || 0;
    this.setData({ leagueIndex: idx }, () => this._recomputeCalc());
  },

  onQuickGroupTap(e) {
    haptics.tap();
    const idx = Number(e.currentTarget.dataset.index) || 0;
    this.setData({ leagueIndex: idx }, () => this._recomputeCalc());
  },

  onSelectRank(e) {
    haptics.tap();
    const rank = Number(e.currentTarget.dataset.rank) || 1;
    this.setData({ selectedRank: rank }, () => this._recomputeCalc());
  },

  onSelectStars(e) {
    haptics.tap();
    const stars = Number(e.currentTarget.dataset.stars);
    this.setData({ selectedStars: isNaN(stars) ? 8 : stars }, () => this._recomputeCalc());
  },

  onSelectWins(e) {
    haptics.tap();
    const wins = Number(e.currentTarget.dataset.wins);
    this.setData({ selectedWins: isNaN(wins) ? 0 : wins }, () => this._recomputeCalc());
  },

  _recomputeCalc() {
    const league = cwlData.CWL_LEAGUES[this.data.leagueIndex] || cwlData.CWL_LEAGUES[0];
    const calcResult = cwlData.calcMedals(
      this.data.leagueIndex,
      this.data.selectedRank,
      this.data.selectedStars,
      this.data.selectedWins
    );
    const rankRewards = league.rewards.map((val, i) => ({
      rank: i + 1,
      val,
      active: (i + 1) === this.data.selectedRank
    }));
    this.setData({ calcResult, rankRewards });
  },

  // ===== 部落发奖助手 =====

  onClanInput(e) {
    this.setData({ clanTagInput: e.detail.value });
  },

  onPickBoundClan(e) {
    const tag = e.currentTarget.dataset.tag;
    if (!tag) return;
    this.setData({ clanTagInput: tag }, () => this.onFetchCwlBonus());
  },

  async onFetchCwlBonus() {
    const tag = normalizeTag(this.data.clanTagInput);
    if (!tag || tag.length < 4) {
      wx.showToast({ title: '请输入有效的部落标签', icon: 'none' });
      return;
    }
    if (this.data.loadingCwl) return;
    this.setData({
      clanTagInput: tag,
      loadingCwl: true,
      cwlError: ''
    });

    try {
      // 并行获取部落信息（段位）与当前联赛小组
      const [clanRes, groupRes] = await Promise.all([
        cocDomain.getClanFull(tag, { preferCache: true }).catch(() => null),
        cocDomain.getLeagueGroup(tag, { preferCache: true }).catch(() => null)
      ]);

      const clanData = clanRes && clanRes.data ? (clanRes.data.data || clanRes.data) : null;
      let matchedLeagueIdx = this.data.leagueIndex;
      if (clanData && clanData.warLeague && clanData.warLeague.name) {
        const idx = cwlData.CWL_LEAGUES.findIndex(l => l.key === clanData.warLeague.name);
        if (idx !== -1) matchedLeagueIdx = idx;
      }

      const group = groupRes && groupRes.data ? (groupRes.data.data || groupRes.data) : null;
      if (!group || !Array.isArray(group.rounds) || !Array.isArray(group.clans)) {
        this.setData({
          loadingCwl: false,
          leagueIndex: matchedLeagueIdx,
          cwlClanName: (clanData && clanData.name) || tag,
          cwlLeagueName: cwlData.CWL_LEAGUES[matchedLeagueIdx].name,
          cwlError: '当前部落未处于部落对战联赛（CWL）周期内，暂无法拉取联赛场次数据。您仍可使用「奖章估算」页签规划奖章。',
          members: [],
          selectedBonusCount: 0
        }, () => this._recomputeCalc());
        return;
      }

      // 找出包含本部落的部落名
      const myClanObj = group.clans.find(c => normalizeTag(c.tag) === tag) || {};
      const cwlClanName = myClanObj.name || (clanData && clanData.name) || tag;

      // 收集全部有效 warTag
      const warTags = [];
      group.rounds.forEach(r => {
        if (r && Array.isArray(r.warTags)) {
          r.warTags.forEach(wt => {
            if (wt && wt !== '#0') warTags.push(wt);
          });
        }
      });

      // 并发拉取每场联赛战斗（限制 4 并发），仅保留我方参战场次
      const warResults = await mapLimit(warTags, 4, async (wt) => {
        try {
          const wr = await cocDomain.getLeagueWar(wt, { preferCache: true });
          const w = wr && wr.data ? (wr.data.data || wr.data) : null;
          if (!w || !w.clan || !w.opponent) return null;
          const isLeft = normalizeTag(w.clan.tag) === tag;
          const isRight = normalizeTag(w.opponent.tag) === tag;
          if (!isLeft && !isRight) return null;
          return {
            state: w.state,
            our: isLeft ? w.clan : w.opponent,
            enemy: isLeft ? w.opponent : w.clan
          };
        } catch (e) {
          return null;
        }
      });

      const myWars = warResults.filter(Boolean);
      let wins = 0;
      const memberMap = {};

      myWars.forEach(w => {
        const isLiveOrEnded = w.state === 'inWar' || w.state === 'warEnded';
        if (w.state === 'warEnded') {
          const ourStars = Number(w.our.stars || 0);
          const enemyStars = Number(w.enemy.stars || 0);
          const ourDest = Number(w.our.destructionPercentage || 0);
          const enemyDest = Number(w.enemy.destructionPercentage || 0);
          if (ourStars > enemyStars || (ourStars === enemyStars && ourDest > enemyDest)) {
            wins += 1;
          }
        }
        const roster = Array.isArray(w.our.members) ? w.our.members : [];
        roster.forEach(m => {
          const mTag = normalizeTag(m.tag);
          if (!mTag) return;
          if (!memberMap[mTag]) {
            memberMap[mTag] = {
              tag: mTag,
              name: m.name || mTag,
              townHallLevel: m.townhallLevel || m.townHallLevel || 0,
              rounds: 0,
              attacksUsed: 0,
              missedAttacks: 0,
              totalStars: 0,
              totalDestruction: 0
            };
          }
          const rec = memberMap[mTag];
          if (isLiveOrEnded) {
            rec.rounds += 1;
            const atks = Array.isArray(m.attacks) ? m.attacks : [];
            if (atks.length > 0) {
              rec.attacksUsed += atks.length;
              atks.forEach(a => {
                rec.totalStars += Number(a.stars || 0);
                rec.totalDestruction += Number(a.destructionPercentage || 0);
              });
            } else if (w.state === 'warEnded') {
              rec.missedAttacks += 1;
            }
          }
        });
      });

      const rawMembers = Object.keys(memberMap).map(k => {
        const m = memberMap[k];
        const avgDest = m.attacksUsed > 0 ? Math.round(m.totalDestruction / m.attacksUsed) : 0;
        return {
          ...m,
          avgDest,
          selected: false
        };
      });

      const league = cwlData.CWL_LEAGUES[matchedLeagueIdx] || cwlData.CWL_LEAGUES[0];
      const bonusSlots = league.baseBonuses + wins;
      const stateMap = { inWar: '进行中', preparation: '准备中', ended: '已结束' };

      this._rawMembers = rawMembers;
      this.setData({
        loadingCwl: false,
        leagueIndex: matchedLeagueIdx,
        selectedWins: Math.min(7, wins),
        cwlClanName,
        cwlSeason: group.season || '',
        cwlStateText: stateMap[group.state] || group.state || '',
        cwlLeagueName: league.name,
        cwlWins: wins,
        cwlRoundsCount: myWars.length,
        bonusSlots
      }, () => {
        this._recomputeCalc();
        this._sortAndAutoPick();
      });
    } catch (e) {
      this.setData({
        loadingCwl: false,
        cwlError: '拉取联赛数据失败，请检查网络或部落标签是否正确'
      });
    }
  },

  _sortAndAutoPick() {
    const list = (this._rawMembers || []).slice();
    const penalize = this.data.penalizeMissed;
    list.sort((a, b) => {
      if (penalize && (a.missedAttacks > 0) !== (b.missedAttacks > 0)) {
        return a.missedAttacks > 0 ? 1 : -1;
      }
      if (b.totalStars !== a.totalStars) return b.totalStars - a.totalStars;
      if (b.totalDestruction !== a.totalDestruction) return b.totalDestruction - a.totalDestruction;
      return b.attacksUsed - a.attacksUsed;
    });

    const slots = Math.max(0, this.data.bonusSlots);
    const marked = list.map((m, i) => ({
      ...m,
      rank: i + 1,
      selected: i < slots
    }));
    const selectedBonusCount = marked.filter(m => m.selected).length;
    this.setData({ members: marked, selectedBonusCount });
  },

  onTogglePenalize() {
    haptics.tap();
    this.setData({ penalizeMissed: !this.data.penalizeMissed }, () => {
      this._sortAndAutoPick();
    });
  },

  onStepBonusSlots(e) {
    const delta = Number(e.currentTarget.dataset.delta) || 0;
    const next = Math.max(1, Math.min(15, this.data.bonusSlots + delta));
    if (next === this.data.bonusSlots) return;
    haptics.tap();
    this.setData({ bonusSlots: next }, () => this._sortAndAutoPick());
  },

  onToggleMember(e) {
    haptics.tap();
    const tag = e.currentTarget.dataset.tag;
    const next = this.data.members.map(m => {
      if (m.tag !== tag) return m;
      return { ...m, selected: !m.selected };
    });
    const selectedBonusCount = next.filter(m => m.selected).length;
    this.setData({ members: next, selectedBonusCount });
  },

  onCopyBonusList() {
    const picked = this.data.members.filter(m => m.selected);
    if (picked.length === 0) {
      wx.showToast({ title: '请先勾选发奖成员', icon: 'none' });
      return;
    }
    const league = cwlData.CWL_LEAGUES[this.data.leagueIndex] || cwlData.CWL_LEAGUES[0];
    const header = '【' + (this.data.cwlClanName || this.data.clanTagInput) + '】'
      + (this.data.cwlSeason ? (this.data.cwlSeason + ' ') : '')
      + 'CWL 额外奖章名单（共 ' + picked.length + ' 人 · 每人 +' + league.bonusSize + ' 奖章）';
    const lines = picked.map((m, idx) => {
      return (idx + 1) + '. ' + m.name + '（' + m.totalStars + '星 / ' + m.attacksUsed + '刀 / 均毁 ' + m.avgDest + '%）';
    });
    const text = [header].concat(lines).join('\n');
    wx.setClipboardData({
      data: text,
      success: () => {
        haptics.success();
        wx.showToast({ title: '发奖名单已复制，可直接发群', icon: 'success' });
      }
    });
  }
});
