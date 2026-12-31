const { callApi } = require('../../../utils/api');
const cocDomain = require('../../../utils/cache/domains/coc');
const bindingDomain = require('../../../utils/cache/domains/binding');
const cnStore = require('../../../utils/cnAccountStore');
const villageJsonAdapter = require('../../../utils/villageJsonAdapter');
const progressEngine = require('../data/progressEngine');
const iconService = require('../../../utils/cocIconService');
const haptics = require('../../../utils/haptics');
const { formatNumber, translateItemName, translateLeagueTierName } = require('../../../utils/cocI18n');
const { DEFAULT_PLAYER, DEFAULT_CLAN, VILLAGE_EXPORT_PREFIX } = require('../../../utils/storageKeys');

function mapMonitorPayloadToPosterWar(payload) {
  const snap = payload && payload.snapshot;
  if (!snap) return null;
  const phaseMap = { prep_day: 'preparation', battle_day: 'inWar', war_ended: 'warEnded' };
  const state = phaseMap[snap.phase] || 'inWar';
  const raw = snap.raw || {};
  const summary = raw.summary || {};
  const isPrep = state === 'preparation';
  const perMember = Number(summary.attacks_per_member) || 2;
  const mapMembers = (list) => (Array.isArray(list) ? list : []).map((m, idx) => {
    const pos = Number(m.pos || m.mapPosition || (idx + 1));
    const attacks = isPrep ? [] : (Array.isArray(m.attacks) ? m.attacks : [])
      .filter((a) => a && a.used !== false)
      .map((a, aIdx) => ({
        order: Number(a.order) || (aIdx + 1),
        stars: a.stars === null || a.stars === undefined ? 0 : (Number(a.stars) || 0),
        destructionPercentage: a.destruction === null || a.destruction === undefined ? 0 : Number(a.destruction),
      }));
    return {
      tag: m.tag || ('#M' + pos),
      name: m.name || ('#' + pos),
      mapPosition: pos,
      townhallLevel: Number(m.th || m.townhallLevel || m.townHallLevel || 0),
      attacks,
    };
  });
  const members = mapMembers(payload.members || raw.members);
  const enemyMembers = mapMembers(payload.enemyMembers || raw.enemy_members);
  const ourUsed = summary.our_attacks_used !== null && summary.our_attacks_used !== undefined
    ? Number(summary.our_attacks_used)
    : members.reduce((s, m) => s + m.attacks.length, 0);
  const oppUsed = summary.opp_attacks_used !== null && summary.opp_attacks_used !== undefined
    ? Number(summary.opp_attacks_used)
    : enemyMembers.reduce((s, m) => s + m.attacks.length, 0);
  const teamSize = Number(summary.team_size) || Math.max(members.length, enemyMembers.length, snap.memberCount || 0);
  const ourBadgeUrl = (payload.clanMeta && payload.clanMeta.customBadgeUrl) || summary.our_badge_url || '';
  const oppBadgeUrl = summary.opp_badge_url || '';
  return {
    state,
    teamSize,
    attacksPerMember: perMember,
    isMonitor: true,
    clan: {
      tag: snap.clanTag || '',
      name: snap.ourClan || '我方部落',
      clanLevel: Number(summary.our_clan_level || 0),
      badgeUrls: ourBadgeUrl ? { small: ourBadgeUrl, medium: ourBadgeUrl, large: ourBadgeUrl } : undefined,
      stars: Number(summary.our_stars || 0),
      destructionPercentage: Number(summary.our_destruction || 0),
      attacks: ourUsed,
      members,
    },
    opponent: {
      tag: summary.opp_clan_tag || '',
      name: snap.oppClan || '敌方部落',
      clanLevel: Number(summary.opp_clan_level || 0),
      badgeUrls: oppBadgeUrl ? { small: oppBadgeUrl, medium: oppBadgeUrl, large: oppBadgeUrl } : undefined,
      stars: Number(summary.opp_stars || 0),
      destructionPercentage: Number(summary.opp_destruction || 0),
      attacks: oppUsed,
      members: enemyMembers,
    },
  };
}

const LEGACY_EXPORT_KEY = 'coc_village_export_v1';
const BOOST_PREFS_KEY = 'coc_progress_boost_prefs_v1';

// 5:8 高清电竞海报比例（2x 导出为 1500x2400 超锐利长图）
const W = 750;
const H = 1200;
const BG_VARIANT_COUNT = 3;

function pickRandomBgVariant(exclude) {
  const pool = [];
  for (let i = 1; i <= BG_VARIANT_COUNT; i++) {
    if (i !== exclude) pool.push(i);
  }
  const arr = pool.length ? pool : [1];
  return arr[Math.floor(Math.random() * arr.length)];
}

// ===== Canvas 2D 高级绘图原语 =====

function drawRoundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function fillRoundRect(ctx, x, y, w, h, r, fill) {
  drawRoundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function strokeRoundRect(ctx, x, y, w, h, r, stroke, lineWidth) {
  drawRoundRect(ctx, x, y, w, h, r);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth || 1.5;
  ctx.stroke();
}

function drawGlassCard(ctx, x, y, w, h, r, opts) {
  const o = opts || {};
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, o.topBg || 'rgba(22, 34, 62, 0.78)');
  grad.addColorStop(1, o.botBg || 'rgba(10, 17, 36, 0.88)');
  fillRoundRect(ctx, x, y, w, h, r, grad);
  strokeRoundRect(ctx, x, y, w, h, r, o.border || 'rgba(255, 255, 255, 0.14)', o.lineWidth || 1.5);
  // 顶部微高光边线
  if (o.accent) {
    const barW = Math.min(w - r * 2, o.accentWidth || 84);
    fillRoundRect(ctx, x + (w - barW) / 2, y + 1, barW, 4, 2, o.accent);
  }
}

function drawCircle(ctx, cx, cy, r, fill, stroke, lineWidth) {
  if (!ctx.arc) return;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth || 1.5;
    ctx.stroke();
  }
}

function drawVectorStar(ctx, cx, cy, outerR, innerR, fill) {
  if (!ctx.lineTo) return;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawVectorShield(ctx, cx, cy, size, c1, c2, letter) {
  if (!ctx.lineTo) return;
  const hw = size * 0.44;
  const hh = size * 0.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy - hh);
  ctx.lineTo(cx + hw, cy - hh * 0.62);
  ctx.lineTo(cx + hw * 0.9, cy + hh * 0.2);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx - hw * 0.9, cy + hh * 0.2);
  ctx.lineTo(cx - hw, cy - hh * 0.62);
  ctx.closePath();
  const grad = ctx.createLinearGradient(cx - hw, cy - hh, cx + hw, cy + hh);
  grad.addColorStop(0, c1);
  grad.addColorStop(1, c2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = 2;
  ctx.stroke();

  if (letter) {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold ' + Math.round(size * 0.4) + 'px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(letter).slice(0, 1).toUpperCase(), cx, cy + size * 0.14);
    ctx.textAlign = 'left';
  }
}

function drawImageContain(ctx, img, x, y, w, h) {
  if (!img || !img.width || !img.height) return;
  const scale = Math.min(w / img.width, h / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function drawImageCover(ctx, img, x, y, w, h) {
  if (!img || !img.width || !img.height) return;
  const scale = Math.max(w / img.width, h / img.height);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

function drawRoundedImage(ctx, img, x, y, w, h, r) {
  if (!img || !img.width || !img.height) return;
  if (ctx.save && ctx.clip && ctx.restore) {
    ctx.save();
    drawRoundRect(ctx, x, y, w, h, r);
    ctx.clip();
    drawImageContain(ctx, img, x, y, w, h);
    ctx.restore();
  } else {
    drawImageContain(ctx, img, x, y, w, h);
  }
}

function truncText(ctx, text, maxWidth) {
  const s = String(text || '');
  if (!maxWidth || ctx.measureText(s).width <= maxWidth) return s;
  let out = s;
  while (out.length > 1 && ctx.measureText(out + '...').width > maxWidth) {
    out = out.slice(0, -1);
  }
  return out + '...';
}

function todayStr() {
  const d = new Date();
  return d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0');
}

function getHeroShortName(name) {
  const cn = translateItemName(name);
  return cn || name || '英雄';
}

Page({
  data: {
    themeStyle: '',
    mode: 'profile', // 'profile' | 'progress' | 'ranked' | 'war'
    bgVariant: 1,
    loading: true,
    rendering: false,
    error: '',
    needImportJson: false,
    saving: false,
    canvasReady: false,

    playerTag: '',
    clanTag: '',
    canSwitchTarget: false
  },

  onLoad(options) {
    const mode = (options && options.mode) || 'profile';
    this._imageCache = {};
    this._boundPlayers = [];
    this._boundClans = [];
    this._preferMonitorWar = !!(options && (options.monitor === '1' || options.modeSource === 'monitor'));
    const optTag = (options && (options.playerTag || options.tag)) ? decodeURIComponent(options.playerTag || options.tag) : '';
    this.setData({
      mode,
      bgVariant: pickRandomBgVariant(0),
      playerTag: optTag,
      clanTag: options && options.clanTag ? decodeURIComponent(options.clanTag) : ''
    });
    iconService.initIconManifest({ backgroundRefresh: true }).catch(() => {});
    this._resolveTargetsAndLoad();
  },

  onReady() {
    this._initCanvas();
  },

  _initCanvas() {
    if (this._canvas || this._canvasInitStarted) return;
    this._canvasInitStarted = true;
    const query = wx.createSelectorQuery();
    query.select('#posterCanvas').fields({ node: true, size: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node) {
        this._canvasInitStarted = false;
        return;
      }
      const canvas = res[0].node;
      const sysDpr = (wx.getSystemInfoSync && wx.getSystemInfoSync().pixelRatio) || 2;
      const dpr = Math.max(2, Math.min(3, sysDpr));
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      const ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);
      this._canvas = canvas;
      this._ctx = ctx;
      this.setData({ canvasReady: true });
      if (this._pendingDraw) {
        this._pendingDraw = false;
        this._renderPromise = this._renderCurrentPoster();
      }
    });
  },

  _updateSwitchableFlag(mode) {
    const m = mode || this.data.mode;
    const canSwitchTarget = m === 'war'
      ? (this._boundClans || []).length > 1
      : (this._boundPlayers || []).length > 1;
    this.setData({ canSwitchTarget });
  },

  async _resolveTargetsAndLoad() {
    this.setData({ loading: true, error: '' });
    try {
      let pTag = this.data.playerTag;
      let cTag = this.data.clanTag;

      const [pRes, cRes] = await Promise.all([
        bindingDomain.getPlayers({ preferCache: true }).catch(() => null),
        bindingDomain.getClans({ preferCache: true }).catch(() => null)
      ]);
      const pList = (pRes && Array.isArray(pRes.data)) ? pRes.data : [];
      const cList = (cRes && Array.isArray(cRes.data)) ? cRes.data : [];
      this._boundPlayers = pList;
      this._boundClans = cList;

      if (!pTag) {
        const localDef = wx.getStorageSync(DEFAULT_PLAYER) || null;
        pTag = (localDef && (localDef.playerTag || localDef.tag)) || '';
        if (!pTag) {
          const def = pList.find(x => x && x.isDefault) || pList[0];
          pTag = (def && (def.playerTag || def.tag)) || '';
          if (!cTag && def && def.clanTag) cTag = def.clanTag;
        } else if (!cTag && localDef && localDef.clanTag) {
          cTag = localDef.clanTag;
        }
      }

      if (!cTag) {
        const localClan = wx.getStorageSync(DEFAULT_CLAN) || null;
        cTag = (localClan && (localClan.clanTag || localClan.tag)) || '';
        if (!cTag) {
          const dc = cList.find(x => x && x.isDefault) || cList[0];
          cTag = (dc && (dc.clanTag || dc.tag)) || '';
        }
      }

      this.setData({ playerTag: pTag, clanTag: cTag });
      this._updateSwitchableFlag(this.data.mode);
      await this._loadModeData(this.data.mode, pTag, cTag);
    } catch (e) {
      this.setData({ loading: false, error: '加载数据失败，请重试' });
    }
  },

  _readVillageExportForTag(pTag) {
    const norm = villageJsonAdapter.normalizeTag(pTag);
    if (!norm) return null;
    if (cnStore.isCnAccount(norm)) {
      return cnStore.getRawJson(norm) || null;
    }
    const key = VILLAGE_EXPORT_PREFIX + norm.replace(/^#/, '');
    try {
      const saved = wx.getStorageSync(key);
      if (saved && typeof saved === 'object') return saved;
      const legacy = wx.getStorageSync(LEGACY_EXPORT_KEY);
      if (legacy && typeof legacy === 'object' && villageJsonAdapter.normalizeTag(legacy.tag) === norm) {
        return legacy;
      }
    } catch (e) {}
    return null;
  },

  _loadBoostPrefs() {
    try {
      const saved = wx.getStorageSync(BOOST_PREFS_KEY);
      if (saved && typeof saved === 'object') {
        return {
          goldPassDiscount: [0, 10, 15, 20].includes(Number(saved.goldPassDiscount)) ? Number(saved.goldPassDiscount) : 0,
          useHelpers: saved.useHelpers !== false
        };
      }
    } catch (e) {}
    return { goldPassDiscount: 0, useHelpers: true };
  },

  async _loadModeData(mode, pTag, cTag) {
    this.setData({ loading: true, error: '', needImportJson: false });
    try {
      if (mode === 'progress') {
        if (!pTag) {
          this.setData({ loading: false, needImportJson: true, error: '请先绑定账号并导入游戏内导出的村庄 JSON，即可生成全村进度图' });
          return;
        }
        const rawJson = this._readVillageExportForTag(pTag);
        if (!rawJson) {
          this.setData({
            loading: false,
            needImportJson: true,
            error: '当前账号尚未导入村庄 JSON（国际服与国服均支持），前往「全村进度追踪」导入一次即可生成全村进度图。'
          });
          return;
        }
        const prefs = this._loadBoostPrefs();
        const report = progressEngine.parseVillageExport(rawJson, prefs);
        const normTag = villageJsonAdapter.normalizeTag(pTag);
        const isCn = cnStore.isCnAccount(normTag);
        const matched = (this._boundPlayers || []).find(x => x && villageJsonAdapter.normalizeTag(x.playerTag || x.tag) === normTag);
        const cnMeta = isCn ? cnStore.getAccountMeta(normTag) : null;
        const localDef = wx.getStorageSync(DEFAULT_PLAYER) || null;
        const defMatch = localDef && villageJsonAdapter.normalizeTag(localDef.playerTag || localDef.tag) === normTag ? localDef : null;
        const displayName = (cnMeta && cnMeta.playerName) || (matched && (matched.playerName || matched.name)) || (defMatch && (defMatch.playerName || defMatch.name)) || normTag;

        this._progressData = {
          name: displayName,
          tag: normTag,
          isCn,
          report
        };
        this.setData({ loading: false });
        this._scheduleDraw();
        return;
      }
      if (mode === 'profile' || mode === 'ranked') {
        if (!pTag) {
          this.setData({ loading: false, error: '请先绑定或导入一个游戏账号再生成名片' });
          return;
        }
        if (mode === 'ranked' && cnStore.isCnAccount(pTag)) {
          this.setData({
            loading: false,
            error: '当前为国服 JSON 账号，排位战报仅支持国际服实时账号；可切换到「首领名片」生成国服名片，或点右上角切换至国际服账号。'
          });
          return;
        }
        const [pRes, hRes] = await Promise.all([
          cocDomain.getPlayerFull(pTag, { preferCache: true }),
          mode === 'ranked' ? cocDomain.getPlayerLeagueHistory(pTag, { preferCache: true }).catch(() => null) : Promise.resolve(null)
        ]);
        const raw = (pRes && pRes.data) || {};
        const player = raw.data || raw.player || raw;
        if (!player || !player.tag) {
          this.setData({ loading: false, error: '读取玩家资料失败' });
          return;
        }
        if (!cTag && player.clan && player.clan.tag) {
          this.setData({ clanTag: player.clan.tag });
        }
        this._player = player;
        if (hRes && hRes.data) {
          const hRaw = hRes.data.data || hRes.data.history || hRes.data.items || hRes.data;
          this._history = Array.isArray(hRaw) ? hRaw : [];
        } else if (mode === 'ranked') {
          this._history = [];
        }
        this.setData({ loading: false });
        this._scheduleDraw();
      } else if (mode === 'war') {
        const targetClan = cTag || (this._player && this._player.clan && this._player.clan.tag) || '';
        const fetchMonitorWar = async () => {
          const mRes = await callApi('warMonitorService', { action: 'getLatest', clanTag: targetClan }).catch(() => null);
          const payload = mRes && mRes.result;
          if (!payload || !payload.ok || !payload.snapshot) return null;
          return mapMonitorPayloadToPosterWar(payload);
        };
        let war = null;
        if (this._preferMonitorWar) {
          war = await fetchMonitorWar();
        }
        if (!war && targetClan) {
          const wRes = await cocDomain.getCurrentWar(targetClan, { preferCache: true }).catch(() => null);
          const rawWar = wRes && wRes.data ? (wRes.data.data || wRes.data) : null;
          if (rawWar && rawWar.state && rawWar.state !== 'notInWar') war = rawWar;
        }
        if (!war && !this._preferMonitorWar) {
          war = await fetchMonitorWar();
        }
        if (!war || !war.state || war.state === 'notInWar') {
          this.setData({ loading: false, error: targetClan ? '当前部落暂无进行中或刚结束的部落战' : '请先绑定账号或关注部落再生成部落战报' });
          return;
        }
        this._war = war;
        this.setData({ loading: false });
        this._scheduleDraw();
      }
    } catch (e) {
      this.setData({ loading: false, error: '读取数据失败，请稍后重试' });
    }
  },

  onSelectMode(e) {
    const mode = e.currentTarget.dataset.mode;
    if (!mode || mode === this.data.mode) return;
    haptics.tap();
    this.setData({
      mode,
      bgVariant: pickRandomBgVariant(this.data.bgVariant)
    });
    this._updateSwitchableFlag(mode);
    this._loadModeData(mode, this.data.playerTag, this.data.clanTag);
  },

  onSwitchTarget() {
    haptics.tap();
    if (this.data.mode === 'war') {
      const clans = (this._boundClans || []).slice(0, 6);
      if (!clans.length) return;
      wx.showActionSheet({
        itemList: clans.map(c => (c.clanName || c.name || c.clanTag) + ' (' + (c.clanTag || c.tag) + ')'),
        success: (res) => {
          const picked = clans[res.tapIndex];
          if (!picked) return;
          const nextTag = picked.clanTag || picked.tag;
          this.setData({ clanTag: nextTag });
          this._loadModeData('war', this.data.playerTag, nextTag);
        }
      });
      return;
    }
    const players = (this._boundPlayers || []).slice(0, 6);
    if (!players.length) return;
    wx.showActionSheet({
      itemList: players.map(p => '[' + ((p.isCn || p.region === 'cn') ? '国服' : '国际服') + '] ' + (p.playerName || p.name || p.playerTag) + (p.townHallLevel ? (' · TH' + p.townHallLevel) : '')),
      success: (res) => {
        const picked = players[res.tapIndex];
        if (!picked) return;
        const nextTag = picked.playerTag || picked.tag;
        this.setData({ playerTag: nextTag });
        this._loadModeData(this.data.mode, nextTag, this.data.clanTag);
      }
    });
  },

  onGoImportProgress() {
    haptics.tap();
    wx.navigateTo({ url: '/pages/toolbox/village-progress/index' });
  },

  onRetry() {
    this._loadModeData(this.data.mode, this.data.playerTag, this.data.clanTag);
  },

  _scheduleDraw() {
    if (this._ctx) {
      this._renderPromise = this._renderCurrentPoster();
    } else {
      this._pendingDraw = true;
      this._initCanvas();
    }
  },

  _loadImage(url, timeoutMs) {
    if (!url || !this._canvas || typeof this._canvas.createImage !== 'function') {
      return Promise.resolve(null);
    }
    if (this._imageCache && this._imageCache[url]) {
      return Promise.resolve(this._imageCache[url]);
    }
    return new Promise((resolve) => {
      let settled = false;
      const done = (img) => {
        if (settled) return;
        settled = true;
        if (img && this._imageCache) this._imageCache[url] = img;
        resolve(img || null);
      };
      const timer = setTimeout(() => done(null), timeoutMs || 4000);
      try {
        const image = this._canvas.createImage();
        image.onload = () => { clearTimeout(timer); done(image); };
        image.onerror = () => { clearTimeout(timer); done(null); };
        image.src = url;
      } catch (e) {
        clearTimeout(timer);
        done(null);
      }
    });
  },

  async _preloadModeAssets(mode) {
    const assets = { bg: null, thIcon: null, leagueIcon: null, heroIcons: {}, warIcon: null, ourBadge: null, enemyBadge: null };
    const bgCategory = mode === 'progress' ? 'profile' : mode;
    const bgUrl = `https://api.frost77r.cn/poster-bg/${bgCategory}-${this.data.bgVariant || 1}.webp`;
    const tasks = [
      this._loadImage(bgUrl, 4500).then(img => { assets.bg = img; })
    ];

    if (mode === 'progress' && this._progressData && this._progressData.report) {
      const thUrl = iconService.getTownHallIcon(this._progressData.report.th);
      if (thUrl) tasks.push(this._loadImage(thUrl).then(img => { assets.thIcon = img; }));
    } else if ((mode === 'profile' || mode === 'ranked') && this._player) {
      const p = this._player;
      const thUrl = p.townHallLevel ? iconService.getTownHallIcon(p.townHallLevel) : '';
      const leagueUrl = iconService.getLeagueTierIcon(p);
      if (thUrl) tasks.push(this._loadImage(thUrl).then(img => { assets.thIcon = img; }));
      if (leagueUrl) tasks.push(this._loadImage(leagueUrl).then(img => { assets.leagueIcon = img; }));

      if (mode === 'profile') {
        const heroes = (p.heroes || []).filter(h => h.village === 'home' || !h.village).slice(0, 6);
        heroes.forEach(h => {
          const hUrl = iconService.getHeroIcon(h.name);
          if (hUrl) {
            tasks.push(this._loadImage(hUrl).then(img => {
              if (img) assets.heroIcons[h.name] = img;
            }));
          }
        });
      }
    } else if (mode === 'war') {
      const warUrl = iconService.getStaticIcon('clan-war');
      if (warUrl) tasks.push(this._loadImage(warUrl).then(img => { assets.warIcon = img; }));
      if (this._war) {
        const ourBadgeUrl = this._war.clan && this._war.clan.badgeUrls && (this._war.clan.badgeUrls.large || this._war.clan.badgeUrls.medium || this._war.clan.badgeUrls.small);
        const enemyBadgeUrl = this._war.opponent && this._war.opponent.badgeUrls && (this._war.opponent.badgeUrls.large || this._war.opponent.badgeUrls.medium || this._war.opponent.badgeUrls.small);
        if (ourBadgeUrl) tasks.push(this._loadImage(ourBadgeUrl, 4500).then(img => { assets.ourBadge = img; }));
        if (enemyBadgeUrl) tasks.push(this._loadImage(enemyBadgeUrl, 4500).then(img => { assets.enemyBadge = img; }));
      }
    }

    await Promise.all(tasks);
    return assets;
  },

  async _renderCurrentPoster() {
    const ctx = this._ctx;
    if (!ctx) return;

    const mode = this.data.mode;
    const generation = (this._posterGeneration || 0) + 1;
    this._posterGeneration = generation;
    this.setData({ rendering: true });

    const assets = await this._preloadModeAssets(mode);
    if (generation !== this._posterGeneration) return;

    this._loadedBackground = assets.bg;
    this._loadedAssets = assets;
    ctx.clearRect(0, 0, W, H);

    if (mode === 'profile' && this._player) {
      this._drawProfilePoster(ctx, this._player, assets);
    } else if (mode === 'progress' && this._progressData) {
      this._drawProgressPoster(ctx, this._progressData, assets);
    } else if (mode === 'ranked' && this._player) {
      this._drawRankedPoster(ctx, this._player, this._history || [], assets);
    } else if (mode === 'war' && this._war) {
      this._drawWarPoster(ctx, this._war, assets);
    }

    this.setData({ rendering: false });
  },

  // ===== 顶图无遮挡保留 + 下半区自然暗场融合 + 顶部轻角标 + 收藏卡描边 =====
  _drawPosterCanvasBg(ctx, fallbackC1, fallbackC2, accentGlow, topTag, rightTag) {
    const bgImg = (this._loadedAssets && this._loadedAssets.bg) || this._loadedBackground;
    if (bgImg) {
      drawImageCover(ctx, bgImg, 0, 0, W, H);
      // 保留顶部 0..240 原始插画 100% 透亮质感，仅从地平线自然过渡到深色信息舞台
      const fade = ctx.createLinearGradient(0, 210, 0, H);
      fade.addColorStop(0, 'rgba(7, 12, 26, 0.00)');
      fade.addColorStop(0.18, 'rgba(7, 12, 26, 0.56)');
      fade.addColorStop(0.42, 'rgba(7, 12, 26, 0.80)');
      fade.addColorStop(1, 'rgba(5, 9, 22, 0.94)');
      ctx.fillStyle = fade;
      ctx.fillRect(0, 210, W, H - 210);
    } else {
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, fallbackC1);
      grad.addColorStop(0.45, fallbackC2);
      grad.addColorStop(1, '#060B18');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // 顶部径向主题光晕
      const glow = ctx.createRadialGradient(W * 0.5, 160, 20, W * 0.5, 160, 420);
      glow.addColorStop(0, accentGlow || 'rgba(96, 165, 250, 0.28)');
      glow.addColorStop(1, 'rgba(96, 165, 250, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, 520);
    }

    // 精致收藏卡外框细线
    strokeRoundRect(ctx, 18, 18, W - 36, H - 36, 32, 'rgba(255, 255, 255, 0.14)', 1.5);

    // 顶部左右轻品牌徽标（按文字实测宽度自适应胶囊背景，避免溢出或碰撞）
    ctx.font = 'bold 20px sans-serif';
    const rightW = rightTag
      ? Math.min(260, Math.max(108, Math.ceil(ctx.measureText(rightTag).width) + 40))
      : 0;

    if (topTag) {
      const maxLeftW = W - 72 - (rightW ? rightW + 20 : 0);
      const leftW = Math.min(maxLeftW, Math.max(128, Math.ceil(ctx.measureText(topTag).width) + 60));
      fillRoundRect(ctx, 36, 36, leftW, 40, 20, 'rgba(8, 15, 32, 0.54)');
      strokeRoundRect(ctx, 36, 36, leftW, 40, 20, 'rgba(255, 255, 255, 0.22)', 1);
      drawCircle(ctx, 58, 56, 5, '#60A5FA');
      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.textAlign = 'left';
      ctx.fillText(truncText(ctx, topTag, leftW - 56), 72, 63);
    }

    if (rightTag) {
      fillRoundRect(ctx, W - 36 - rightW, 36, rightW, 40, 20, 'rgba(8, 15, 32, 0.54)');
      strokeRoundRect(ctx, W - 36 - rightW, 36, rightW, 40, 20, 'rgba(255, 255, 255, 0.22)', 1);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.textAlign = 'center';
      ctx.fillText(truncText(ctx, rightTag, rightW - 24), W - 36 - rightW / 2, 63);
      ctx.textAlign = 'left';
    }
  },

  _drawFooter(ctx, label) {
    // 顶部细分割线
    const lineGrad = ctx.createLinearGradient(44, 0, W - 44, 0);
    lineGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    lineGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.22)');
    lineGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = lineGrad;
    ctx.fillRect(44, H - 96, W - 88, 1.5);

    drawCircle(ctx, 56, H - 56, 7, '#3B82F6');
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 23px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('frost助手 · ' + label, 74, H - 48);

    ctx.fillStyle = 'rgba(203, 213, 225, 0.78)';
    ctx.font = '21px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('生成于 ' + todayStr(), W - 44, H - 48);
    ctx.textAlign = 'left';
  },

  // ===== 模板一：首领荣耀名片（750 × 1200，兼容国际服与国服 JSON）=====
  _drawProfilePoster(ctx, p, assets) {
    const a = assets || this._loadedAssets || {};
    const isCn = !!(p.isCn || p.region === 'cn');
    const cnMeta = p.cnMeta || {};
    this._drawPosterCanvasBg(
      ctx,
      '#172E6B',
      '#0B1530',
      'rgba(96, 165, 250, 0.34)',
      isCn ? 'CN CHIEF' : 'CHIEF CARD',
      isCn ? ('国服 · TH' + (p.townHallLevel || '-')) : ('TH' + (p.townHallLevel || '-') + ' · Lv.' + (p.expLevel || '-'))
    );

    // 1. 身份主舞台卡（Y = 304..470）
    drawGlassCard(ctx, 36, 304, W - 72, 168, 28, {
      topBg: 'rgba(20, 34, 68, 0.84)',
      botBg: 'rgba(11, 18, 38, 0.92)',
      border: 'rgba(147, 197, 253, 0.28)',
      accent: '#60A5FA',
      accentWidth: 120
    });

    // 左侧大本营 3D 展示底座
    const thX = 56, thY = 324, thSize = 128;
    const thHalo = ctx.createRadialGradient(thX + 64, thY + 64, 12, thX + 64, thY + 64, 72);
    thHalo.addColorStop(0, 'rgba(96, 165, 250, 0.35)');
    thHalo.addColorStop(1, 'rgba(96, 165, 250, 0)');
    ctx.fillStyle = thHalo;
    ctx.fillRect(thX - 8, thY - 8, thSize + 16, thSize + 16);

    fillRoundRect(ctx, thX, thY, thSize, thSize, 24, 'rgba(255, 255, 255, 0.08)');
    strokeRoundRect(ctx, thX, thY, thSize, thSize, 24, 'rgba(147, 197, 253, 0.35)', 1.5);
    if (a.thIcon) {
      drawImageContain(ctx, a.thIcon, thX + 8, thY + 6, thSize - 16, thSize - 24);
    } else {
      ctx.fillStyle = '#93C5FD';
      ctx.font = 'bold 42px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('TH' + (p.townHallLevel || '-'), thX + thSize / 2, thY + 78);
      ctx.textAlign = 'left';
    }
    // 大本等级金色胶囊
    const thPillGrad = ctx.createLinearGradient(thX + 22, 0, thX + 106, 0);
    thPillGrad.addColorStop(0, '#FBBF24');
    thPillGrad.addColorStop(1, '#F59E0B');
    fillRoundRect(ctx, thX + 24, thY + thSize - 24, 80, 28, 14, thPillGrad);
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('TH' + (p.townHallLevel || '-'), thX + 64, thY + thSize - 4);
    ctx.textAlign = 'left';

    // 右侧段位徽章（若有）
    const hasLeague = !!a.leagueIcon;
    const nameMaxW = hasLeague ? 360 : 470;
    if (hasLeague) {
      drawCircle(ctx, W - 102, 388, 46, 'rgba(255, 255, 255, 0.07)', 'rgba(251, 191, 36, 0.32)', 1.5);
      drawImageContain(ctx, a.leagueIcon, W - 140, 350, 76, 76);
    }

    // 玩家大名 + 标签 + 部落
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 44px sans-serif';
    ctx.fillText(truncText(ctx, p.name || p.tag, nameMaxW), 204, 370);

    // 标签胶囊 + 经验胶囊
    ctx.font = 'bold 21px sans-serif';
    const tagText = p.tag || '';
    const tagW = Math.min(200, Math.max(104, ctx.measureText(tagText).width + 26));
    fillRoundRect(ctx, 204, 388, tagW, 34, 10, 'rgba(59, 130, 246, 0.24)');
    strokeRoundRect(ctx, 204, 388, tagW, 34, 10, 'rgba(96, 165, 250, 0.4)', 1);
    ctx.fillStyle = '#BFDBFE';
    ctx.fillText(truncText(ctx, tagText, tagW - 22), 217, 412);

    const lvText = isCn ? '国服' : ('Lv.' + (p.expLevel || '-'));
    fillRoundRect(ctx, 204 + tagW + 10, 388, 90, 34, 10, isCn ? 'rgba(245, 158, 11, 0.28)' : 'rgba(255, 255, 255, 0.12)');
    ctx.fillStyle = isCn ? '#FDE68A' : '#F8FAFC';
    ctx.textAlign = 'center';
    ctx.fillText(lvText, 204 + tagW + 55, 412);
    ctx.textAlign = 'left';

    const clanLine = isCn
      ? ('国服首领 · ' + (cnMeta.syncTimeText || 'JSON 同步') + (p.builderHallLevel ? (' · BH' + p.builderHallLevel) : ''))
      : ((p.clan && p.clan.name)
        ? ('部落 · ' + p.clan.name + (p.clan.clanLevel ? ('  Lv.' + p.clan.clanLevel) : ''))
        : '自由首领 · 暂未加入部落');
    ctx.fillStyle = 'rgba(203, 213, 225, 0.86)';
    ctx.font = '23px sans-serif';
    ctx.fillText(truncText(ctx, clanLine, nameMaxW), 204, 452);

    // 2. 四宫格高光指标条（Y = 492..626）
    const heroes = (p.heroes || []).filter(h => h.village === 'home' || !h.village);
    const heroTotal = heroes.reduce((sum, h) => sum + (Number(h.level) || 0), 0);
    const heroMaxTotal = heroes.reduce((sum, h) => sum + Math.max(Number(h.level) || 0, Number(h.maxLevel) || 0), 0);
    const heroPct = heroMaxTotal > 0 ? Math.round((heroTotal / heroMaxTotal) * 100) : 0;
    const eqList = (p.heroEquipment || []).filter(e => e.village === 'home' || !e.village);
    const eqMaxed = eqList.filter(e => Number(e.level) >= Number(e.maxLevel || 999)).length;

    const kpis = isCn
      ? [
          (cnMeta.overallPct || 0) > 0
            ? { label: '全村进度', val: cnMeta.overallPct + '%', color: '#60A5FA', accent: '#3B82F6' }
            : { label: '夜世界', val: p.builderHallLevel ? ('BH' + p.builderHallLevel) : ('TH' + (p.townHallLevel || '-')), color: '#60A5FA', accent: '#3B82F6' },
          { label: '英雄总级', val: String(heroTotal), color: '#FDE047', accent: '#F59E0B' },
          { label: '已解锁装备', val: eqList.length + ' 件', color: '#34D399', accent: '#10B981' },
          { label: '满级装备', val: eqMaxed + ' 件', color: '#38BDF8', accent: '#0EA5E9' }
        ]
      : [
          { label: '当前奖杯', val: formatNumber(p.trophies || 0), color: '#60A5FA', accent: '#3B82F6' },
          { label: '历史最高', val: formatNumber(p.bestTrophies || 0), color: '#FDE047', accent: '#F59E0B' },
          { label: '战争之星', val: formatNumber(p.warStars || 0), color: '#34D399', accent: '#10B981' },
          { label: '英雄总级', val: String(heroTotal), color: '#38BDF8', accent: '#0EA5E9' }
        ];

    const tileW = 158;
    const tileGap = 15;
    kpis.forEach((k, idx) => {
      const tx = 36 + idx * (tileW + tileGap);
      drawGlassCard(ctx, tx, 492, tileW, 128, 22, {
        topBg: 'rgba(22, 34, 62, 0.82)',
        botBg: 'rgba(11, 18, 36, 0.90)',
        accent: k.accent,
        accentWidth: 56
      });
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(203, 213, 225, 0.82)';
      ctx.font = '21px sans-serif';
      ctx.fillText(k.label, tx + tileW / 2, 536);

      ctx.fillStyle = k.color;
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText(truncText(ctx, k.val, tileW - 18), tx + tileW / 2, 590);
    });
    ctx.textAlign = 'left';

    // 次级战绩胶囊条（双行居中排布，绝不重叠，Y = 634..702）
    drawGlassCard(ctx, 36, 634, W - 72, 68, 18, {
      topBg: 'rgba(18, 29, 54, 0.76)',
      botBg: 'rgba(10, 16, 34, 0.86)'
    });
    const subItems = isCn
      ? [
          { k: '夜世界大本', v: p.builderHallLevel ? ('BH' + p.builderHallLevel) : '未解锁' },
          { k: '正在升级', v: (cnMeta.activeUpgradeCount || 0) + ' 项' },
          { k: '已建城墙', v: (cnMeta.wallCount || 0) + ' 块' }
        ]
      : [
          { k: '本季进攻胜', v: formatNumber(p.attackWins || 0) },
          { k: '本季捐兵', v: formatNumber(p.donations || 0) },
          { k: '已解锁装备', v: eqList.length + '件 · ' + eqMaxed + '满' }
        ];
    const subColW = (W - 72) / 3;
    subItems.forEach((s, idx) => {
      const cx = 36 + idx * subColW + subColW / 2;
      if (idx > 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.fillRect(36 + idx * subColW, 648, 1, 40);
      }
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.9)';
      ctx.font = '18px sans-serif';
      ctx.fillText(s.k, cx, 661);
      ctx.fillStyle = '#F8FAFC';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText(truncText(ctx, s.v, subColW - 20), cx, 690);
    });
    ctx.textAlign = 'left';

    // 3. 主世界英雄头像陈列网格（2 列 × 3 行，Y = 720..1088）
    drawGlassCard(ctx, 36, 720, W - 72, 368, 26, {
      topBg: 'rgba(18, 30, 58, 0.80)',
      botBg: 'rgba(9, 15, 32, 0.90)'
    });

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 27px sans-serif';
    ctx.fillText('主世界英雄阵容', 62, 764);

    // 右上角满级进度胶囊
    fillRoundRect(ctx, W - 246, 736, 186, 36, 18, 'rgba(59, 130, 246, 0.22)');
    strokeRoundRect(ctx, W - 246, 736, 186, 36, 18, 'rgba(96, 165, 250, 0.42)', 1);
    ctx.fillStyle = '#93C5FD';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('综合进度 ' + heroPct + '%', W - 153, 761);
    ctx.textAlign = 'left';

    const showHeroes = heroes.slice(0, 6);
    if (showHeroes.length === 0) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.78)';
      ctx.font = '25px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('尚未解锁主世界英雄', W / 2, 920);
      ctx.textAlign = 'left';
    } else {
      const cardW = 306;
      const cardH = 86;
      const gapX = 16;
      const gapY = 14;
      showHeroes.forEach((h, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const hx = 60 + col * (cardW + gapX);
        const hy = 786 + row * (cardH + gapY);
        const lv = Number(h.level) || 0;
        const maxLv = Math.max(lv, Number(h.maxLevel) || 1);
        const pct = Math.min(1, lv / maxLv);
        const isMax = lv >= maxLv && maxLv > 0;

        fillRoundRect(ctx, hx, hy, cardW, cardH, 18, isMax ? 'rgba(245, 158, 11, 0.14)' : 'rgba(255, 255, 255, 0.06)');
        strokeRoundRect(ctx, hx, hy, cardW, cardH, 18, isMax ? 'rgba(251, 191, 36, 0.42)' : 'rgba(255, 255, 255, 0.10)', 1);

        // 英雄头像框
        fillRoundRect(ctx, hx + 11, hy + 11, 64, 64, 14, 'rgba(15, 23, 42, 0.65)');
        const hImg = a.heroIcons && a.heroIcons[h.name];
        if (hImg) {
          drawRoundedImage(ctx, hImg, hx + 13, hy + 13, 60, 60, 12);
        } else {
          ctx.fillStyle = '#93C5FD';
          ctx.font = 'bold 26px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(getHeroShortName(h.name).slice(0, 1), hx + 43, hy + 53);
          ctx.textAlign = 'left';
        }
        strokeRoundRect(ctx, hx + 11, hy + 11, 64, 64, 14, isMax ? '#FBBF24' : 'rgba(96, 165, 250, 0.45)', 1.5);

        // 英雄名 + 等级 / MAX 徽章
        ctx.fillStyle = '#F8FAFC';
        ctx.font = 'bold 22px sans-serif';
        ctx.fillText(truncText(ctx, getHeroShortName(h.name), 108), hx + 86, hy + 38);

        if (isMax) {
          fillRoundRect(ctx, hx + cardW - 96, hy + 16, 84, 26, 13, '#F59E0B');
          ctx.fillStyle = '#0F172A';
          ctx.font = 'bold 16px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('Lv.' + lv + ' 满', hx + cardW - 54, hy + 35);
          ctx.textAlign = 'left';
        } else {
          ctx.fillStyle = '#93C5FD';
          ctx.font = 'bold 21px sans-serif';
          ctx.textAlign = 'right';
          ctx.fillText(lv + '/' + maxLv, hx + cardW - 14, hy + 38);
          ctx.textAlign = 'left';
        }

        // 进度条
        const barX = hx + 86;
        const barY = hy + 55;
        const barW = cardW - 100;
        fillRoundRect(ctx, barX, barY, barW, 12, 6, 'rgba(255, 255, 255, 0.12)');
        const barGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
        if (isMax) {
          barGrad.addColorStop(0, '#FDE047');
          barGrad.addColorStop(1, '#F59E0B');
        } else {
          barGrad.addColorStop(0, '#38BDF8');
          barGrad.addColorStop(1, '#3B82F6');
        }
        fillRoundRect(ctx, barX, barY, Math.max(14, Math.round(barW * pct)), 12, 6, barGrad);
      });
    }

    this._drawFooter(ctx, '首领荣耀名片');
  },

  // ===== 模板二：排位战绩海报（750 × 1200）=====
  _drawRankedPoster(ctx, p, history, assets) {
    const a = assets || this._loadedAssets || {};
    this._drawPosterCanvasBg(
      ctx,
      '#451A03',
      '#1C1026',
      'rgba(251, 191, 36, 0.34)',
      'RANKED REPORT',
      'TH' + (p.townHallLevel || '-')
    );

    // 1. 顶部选手与段位大横幅（Y = 304..456）
    drawGlassCard(ctx, 36, 304, W - 72, 152, 28, {
      topBg: 'rgba(38, 22, 18, 0.84)',
      botBg: 'rgba(18, 12, 24, 0.92)',
      border: 'rgba(251, 191, 36, 0.30)',
      accent: '#FBBF24',
      accentWidth: 120
    });

    // 左侧段位大徽章
    const bx = 56, by = 324;
    const halo = ctx.createRadialGradient(bx + 56, by + 56, 10, bx + 56, by + 56, 66);
    halo.addColorStop(0, 'rgba(251, 191, 36, 0.36)');
    halo.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(bx - 10, by - 10, 132, 132);
    drawCircle(ctx, bx + 56, by + 56, 54, 'rgba(255, 255, 255, 0.08)', 'rgba(251, 191, 36, 0.45)', 2);
    if (a.leagueIcon) {
      drawImageContain(ctx, a.leagueIcon, bx + 12, by + 12, 88, 88);
    } else if (a.thIcon) {
      drawImageContain(ctx, a.thIcon, bx + 14, by + 14, 84, 84);
    } else {
      drawVectorStar(ctx, bx + 56, by + 56, 32, 14, '#FBBF24');
    }

    // 中间名字 + 标签 + 段位名
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText(truncText(ctx, p.name || p.tag, 290), 184, 368);

    const tierRaw = (p.leagueTier && p.leagueTier.name) || (p.league && p.league.name) || '';
    const tierCn = tierRaw ? translateLeagueTierName(tierRaw) : '排位冲杯首领';
    ctx.fillStyle = '#FDE68A';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(truncText(ctx, tierCn, 280), 184, 404);

    ctx.fillStyle = 'rgba(203, 213, 225, 0.78)';
    ctx.font = '21px sans-serif';
    ctx.fillText(truncText(ctx, (p.tag || '') + ' · TH' + (p.townHallLevel || '-'), 290), 184, 438);

    // 右侧当前奖杯巨型发光数字
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(253, 230, 138, 0.85)';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('当前奖杯', W - 58, 356);
    ctx.fillStyle = '#FDE047';
    ctx.font = 'bold 54px sans-serif';
    ctx.fillText(truncText(ctx, formatNumber(p.trophies || 0), 196), W - 58, 422);
    ctx.textAlign = 'left';

    // 2. 三核心指标卡（Y = 478..598）
    const sorted = (history || []).slice()
      .sort((x, y) => Number(y.leagueSeasonId || y.id || 0) - Number(x.leagueSeasonId || x.id || 0))
      .slice(0, 7)
      .reverse();
    const vals = sorted.map(s => Number(s.leagueTrophies || s.trophies || 0));
    const delta = vals.length >= 2 ? (vals[vals.length - 1] - vals[0]) : 0;
    const deltaStr = vals.length >= 2 ? ((delta >= 0 ? '+' : '') + formatNumber(delta)) : (formatNumber(p.warStars || 0));
    const deltaLbl = vals.length >= 2 ? ('近 ' + vals.length + ' 季净变化') : '累计战争之星';

    const rMetrics = [
      { label: '历史最高奖杯', val: formatNumber(p.bestTrophies || 0), color: '#FDE047', accent: '#F59E0B' },
      { label: '本季进攻胜场', val: formatNumber(p.attackWins || 0), color: '#34D399', accent: '#10B981' },
      { label: deltaLbl, val: deltaStr, color: delta < 0 ? '#FB7185' : '#60A5FA', accent: delta < 0 ? '#F43F5E' : '#3B82F6' }
    ];
    const mW = 216;
    const mGap = 15;
    rMetrics.forEach((m, i) => {
      const mx = 36 + i * (mW + mGap);
      drawGlassCard(ctx, mx, 478, mW, 118, 22, {
        topBg: 'rgba(30, 22, 34, 0.84)',
        botBg: 'rgba(15, 12, 24, 0.92)',
        accent: m.accent,
        accentWidth: 68
      });
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(203, 213, 225, 0.82)';
      ctx.font = '21px sans-serif';
      ctx.fillText(m.label, mx + mW / 2, 520);
      ctx.fillStyle = m.color;
      ctx.font = 'bold 36px sans-serif';
      ctx.fillText(truncText(ctx, m.val, mW - 24), mx + mW / 2, 570);
    });
    ctx.textAlign = 'left';

    // 3. 混合渐变面积折线 + 发光柱状图（Y = 618..1084）
    drawGlassCard(ctx, 36, 618, W - 72, 466, 28, {
      topBg: 'rgba(24, 18, 34, 0.84)',
      botBg: 'rgba(11, 10, 22, 0.92)',
      border: 'rgba(251, 191, 36, 0.22)'
    });

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('近赛季奖杯走势', 64, 668);

    if (sorted.length > 0) {
      const maxV = Math.max(...vals, 1);
      const minV = Math.min(...vals);
      const span = Math.max(1, maxV - minV);

      // 右上角峰值标签
      fillRoundRect(ctx, W - 236, 638, 174, 38, 19, 'rgba(251, 191, 36, 0.2)');
      strokeRoundRect(ctx, W - 236, 638, 174, 38, 19, 'rgba(251, 191, 36, 0.48)', 1);
      ctx.fillStyle = '#FDE68A';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('峰值 ' + formatNumber(maxV), W - 149, 664);
      ctx.textAlign = 'left';

      const chartLeft = 72;
      const chartRight = W - 72;
      const chartTop = 740;
      const chartBottom = 1002;
      const chartH = chartBottom - chartTop;
      const chartW = chartRight - chartLeft;

      // 3 条参考水平网格线
      for (let g = 0; g <= 2; g++) {
        const gy = chartTop + Math.round((chartH / 2) * g);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.fillRect(chartLeft, gy, chartW, 1);
      }

      const step = chartW / sorted.length;
      const points = sorted.map((s, idx) => {
        const v = vals[idx];
        const ratio = maxV === minV ? 0.65 : (0.18 + ((v - minV) / span) * 0.76);
        const cx = chartLeft + idx * step + step / 2;
        const cy = chartBottom - Math.round(chartH * ratio);
        const rawLbl = String(s.leagueSeasonId || s.season || '');
        const lbl = rawLbl.length > 4 ? rawLbl.slice(-4) : (rawLbl || ('S' + (idx + 1)));
        return { cx, cy, v, isPeak: v === maxV, lbl };
      });

      // 渐变面积填充（当有 >= 2 点）
      if (points.length >= 2 && ctx.lineTo) {
        ctx.beginPath();
        ctx.moveTo(points[0].cx, chartBottom);
        points.forEach(pt => ctx.lineTo(pt.cx, pt.cy));
        ctx.lineTo(points[points.length - 1].cx, chartBottom);
        ctx.closePath();
        const areaGrad = ctx.createLinearGradient(0, chartTop, 0, chartBottom);
        areaGrad.addColorStop(0, 'rgba(251, 191, 36, 0.28)');
        areaGrad.addColorStop(1, 'rgba(59, 130, 246, 0.02)');
        ctx.fillStyle = areaGrad;
        ctx.fill();
      }

      // 柔光竖柱
      const barW = Math.min(44, step * 0.42);
      points.forEach(pt => {
        const bh = chartBottom - pt.cy;
        const bGrad = ctx.createLinearGradient(0, pt.cy, 0, chartBottom);
        if (pt.isPeak) {
          bGrad.addColorStop(0, 'rgba(251, 191, 36, 0.72)');
          bGrad.addColorStop(1, 'rgba(251, 191, 36, 0.08)');
        } else {
          bGrad.addColorStop(0, 'rgba(96, 165, 250, 0.48)');
          bGrad.addColorStop(1, 'rgba(59, 130, 246, 0.05)');
        }
        fillRoundRect(ctx, pt.cx - barW / 2, pt.cy, barW, bh, 10, bGrad);
      });

      // 顶部发光折线
      if (points.length >= 2 && ctx.lineTo) {
        ctx.beginPath();
        points.forEach((pt, i) => {
          if (i === 0) ctx.moveTo(pt.cx, pt.cy);
          else ctx.lineTo(pt.cx, pt.cy);
        });
        ctx.strokeStyle = '#FBBF24';
        ctx.lineWidth = 3.5;
        ctx.stroke();
      }

      // 节点圆点 + 数值 + X 轴赛季名
      points.forEach(pt => {
        if (pt.isPeak) {
          drawCircle(ctx, pt.cx, pt.cy, 12, 'rgba(251, 191, 36, 0.28)');
          drawCircle(ctx, pt.cx, pt.cy, 6.5, '#FDE047', '#FFFFFF', 2);
        } else {
          drawCircle(ctx, pt.cx, pt.cy, 5, '#60A5FA', '#FFFFFF', 1.5);
        }

        ctx.textAlign = 'center';
        ctx.fillStyle = pt.isPeak ? '#FDE047' : '#E2E8F0';
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText(truncText(ctx, String(pt.v), Math.max(48, step - 6)), pt.cx, pt.cy - 18);

        ctx.fillStyle = 'rgba(148, 163, 184, 0.88)';
        ctx.font = '20px sans-serif';
        ctx.fillText(truncText(ctx, pt.lbl, Math.max(48, step - 6)), pt.cx, chartBottom + 36);
      });
      ctx.textAlign = 'left';
    } else {
      // 无历史赛季时的精致当前杯 vs 最高杯达成率仪表
      const cur = Number(p.trophies || 0);
      const best = Math.max(cur, Number(p.bestTrophies || 1));
      const pct = Math.min(100, Math.round((cur / best) * 100));

      drawCircle(ctx, W / 2, 810, 62, 'rgba(251, 191, 36, 0.14)', 'rgba(251, 191, 36, 0.36)', 2);
      drawVectorStar(ctx, W / 2, 810, 30, 14, '#FBBF24');

      ctx.textAlign = 'center';
      ctx.fillStyle = '#F8FAFC';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText('当前达历史巅峰 ' + pct + '%', W / 2, 916);

      fillRoundRect(ctx, 110, 944, W - 220, 18, 9, 'rgba(255, 255, 255, 0.12)');
      const g = ctx.createLinearGradient(110, 0, W - 110, 0);
      g.addColorStop(0, '#FDE047');
      g.addColorStop(1, '#F59E0B');
      fillRoundRect(ctx, 110, 944, Math.max(24, Math.round((W - 220) * pct / 100)), 18, 9, g);

      ctx.fillStyle = 'rgba(148, 163, 184, 0.84)';
      ctx.font = '22px sans-serif';
      ctx.fillText('新赛季冲杯进行中 · 赛季结束后自动记录走势', W / 2, 1002);
      ctx.textAlign = 'left';
    }

    this._drawFooter(ctx, '排位战绩海报');
  },

  // ===== 模板三：电竞部落战报（750 × 1200）=====
  _drawWarPoster(ctx, war, assets) {
    const a = assets || this._loadedAssets || {};
    const our = war.clan || {};
    const enemy = war.opponent || {};
    const ourStars = Number(our.stars || 0);
    const enemyStars = Number(enemy.stars || 0);
    const ourDest = Number(our.destructionPercentage || 0);
    const enemyDest = Number(enemy.destructionPercentage || 0);
    const teamSize = Number(war.teamSize || (our.members && our.members.length) || 0);
    const perMember = war.attacksPerMember || (teamSize === 50 ? 1 : 2);
    const maxAttacks = teamSize * perMember;

    let statusText = '激战中';
    let statusEn = 'IN WAR';
    let statusC1 = '#F59E0B', statusC2 = '#EA580C';
    if (war.state === 'preparation') {
      statusText = '准备日';
      statusEn = 'PREPARATION';
      statusC1 = '#3B82F6'; statusC2 = '#2563EB';
    } else if (war.state === 'warEnded') {
      const won = ourStars > enemyStars || (ourStars === enemyStars && ourDest > enemyDest);
      const tied = ourStars === enemyStars && Math.abs(ourDest - enemyDest) < 0.01;
      if (won) {
        statusText = '胜利';
        statusEn = 'VICTORY';
        statusC1 = '#10B981'; statusC2 = '#059669';
      } else if (tied) {
        statusText = '平局';
        statusEn = 'DRAW';
        statusC1 = '#64748B'; statusC2 = '#475569';
      } else {
        statusText = '惜败';
        statusEn = 'DEFEAT';
        statusC1 = '#EF4444'; statusC2 = '#B91C1C';
      }
    }

    this._drawPosterCanvasBg(
      ctx,
      '#450A0A',
      '#111827',
      'rgba(249, 115, 22, 0.34)',
      'CLAN WAR',
      teamSize + 'v' + teamSize
    );

    // 1. 居中赛事状态缎带（Y = 282..340）
    const ribGrad = ctx.createLinearGradient(215, 0, W - 215, 0);
    ribGrad.addColorStop(0, statusC1);
    ribGrad.addColorStop(1, statusC2);
    fillRoundRect(ctx, 215, 282, W - 430, 54, 27, ribGrad);
    strokeRoundRect(ctx, 215, 282, W - 430, 54, 27, 'rgba(255, 255, 255, 0.35)', 1.5);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 25px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(truncText(ctx, statusEn + ' · ' + statusText, W - 456), W / 2, 318);
    ctx.textAlign = 'left';

    // 2. 电竞双边对决比分板（Y = 358..652，左右严格对称且不越界）
    drawGlassCard(ctx, 36, 358, W - 72, 294, 28, {
      topBg: 'rgba(26, 20, 34, 0.86)',
      botBg: 'rgba(11, 14, 28, 0.94)',
      border: 'rgba(255, 255, 255, 0.16)'
    });

    const leftCx = 188;
    const rightCx = W - 188;
    const sideMaxW = 248;

    // 左：我方徽章/盾牌 + 队名 + 巨星分
    if (a.ourBadge) {
      drawImageContain(ctx, a.ourBadge, leftCx - 42, 424 - 42, 84, 84);
    } else {
      drawVectorShield(ctx, leftCx, 424, 72, '#3B82F6', '#1D4ED8', our.name || '我');
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 27px sans-serif';
    ctx.fillText(truncText(ctx, our.name || '我方部落', sideMaxW), leftCx, 492);
    ctx.fillStyle = '#FDE047';
    ctx.font = 'bold 74px sans-serif';
    ctx.fillText(String(ourStars), leftCx, 566);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.88)';
    ctx.font = 'bold 21px sans-serif';
    const ourSubText = ourDest.toFixed(1) + '% · ' + (our.attacks || 0) + (maxAttacks ? ('/' + maxAttacks) : '') + '刀';
    ctx.fillText(truncText(ctx, ourSubText, sideMaxW), leftCx, 600);

    // 中央 VS 发光圆章
    drawCircle(ctx, W / 2, 488, 38, 'rgba(255, 255, 255, 0.08)', 'rgba(251, 191, 36, 0.45)', 2);
    if (a.warIcon) {
      drawImageContain(ctx, a.warIcon, W / 2 - 22, 466, 44, 44);
    } else {
      ctx.fillStyle = '#FDE047';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('VS', W / 2, 498);
    }

    // 右：敌方徽章/盾牌 + 队名 + 巨星分（drawVectorShield 后必须重新居中对齐）
    if (a.enemyBadge) {
      drawImageContain(ctx, a.enemyBadge, rightCx - 42, 424 - 42, 84, 84);
    } else {
      drawVectorShield(ctx, rightCx, 424, 72, '#EF4444', '#991B1B', enemy.name || '敌');
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 27px sans-serif';
    ctx.fillText(truncText(ctx, enemy.name || '敌方部落', sideMaxW), rightCx, 492);
    ctx.fillStyle = '#FCA5A5';
    ctx.font = 'bold 74px sans-serif';
    ctx.fillText(String(enemyStars), rightCx, 566);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.88)';
    ctx.font = 'bold 21px sans-serif';
    const enemySubText = enemyDest.toFixed(1) + '% · ' + (enemy.attacks || 0) + (maxAttacks ? ('/' + maxAttacks) : '') + '刀';
    ctx.fillText(truncText(ctx, enemySubText, sideMaxW), rightCx, 600);
    ctx.textAlign = 'left';

    // 底部拔河进度条（星数对比）
    const totalStarsSum = Math.max(1, ourStars + enemyStars);
    const ourRatio = (ourStars === 0 && enemyStars === 0) ? 0.5 : Math.max(0.08, Math.min(0.92, ourStars / totalStarsSum));
    const tugX = 64, tugY = 620, tugW = W - 128;
    fillRoundRect(ctx, tugX, tugY, tugW, 12, 6, 'rgba(239, 68, 68, 0.72)');
    const ourBarGrad = ctx.createLinearGradient(tugX, 0, tugX + tugW * ourRatio, 0);
    ourBarGrad.addColorStop(0, '#3B82F6');
    ourBarGrad.addColorStop(1, '#FBBF24');
    fillRoundRect(ctx, tugX, tugY, Math.round(tugW * ourRatio), 12, 6, ourBarGrad);

    // 3. 本场 MVP 与进攻之星排行榜（Y = 674..1084）
    drawGlassCard(ctx, 36, 674, W - 72, 410, 28, {
      topBg: 'rgba(20, 22, 38, 0.84)',
      botBg: 'rgba(10, 12, 24, 0.94)'
    });

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 27px sans-serif';
    ctx.fillText('我方进攻之星', 64, 722);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
    ctx.font = '20px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('按总星数 · 均摧毁率排行', W - 64, 722);
    ctx.textAlign = 'left';

    const ranked = (our.members || []).map(m => {
      const atks = Array.isArray(m.attacks) ? m.attacks : [];
      const stars = atks.reduce((s, x) => s + (Number(x.stars) || 0), 0);
      const dest = atks.reduce((s, x) => s + (Number(x.destructionPercentage) || 0), 0);
      return {
        name: m.name || m.tag,
        th: m.townhallLevel || m.townHallLevel || 0,
        used: atks.length,
        stars,
        avgDest: atks.length ? Math.round(dest / atks.length) : 0
      };
    }).sort((x, y) => y.stars - x.stars || y.avgDest - x.avgDest).slice(0, 5);

    if (ranked.length === 0) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.78)';
      ctx.font = '25px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(war.state === 'preparation' ? '备战中 · 开战后实时展示我方战绩榜' : '暂无出刀战绩', W / 2, 900);
      ctx.textAlign = 'left';
    } else {
      const medalColors = ['#F59E0B', '#94A3B8', '#D97706', '#3B82F6', '#3B82F6'];
      ranked.forEach((m, idx) => {
        const ry = 744 + idx * 65;
        const isMvp = idx === 0;
        fillRoundRect(ctx, 60, ry, W - 120, 54, 16, isMvp ? 'rgba(251, 191, 36, 0.16)' : 'rgba(255, 255, 255, 0.05)');
        if (isMvp) {
          strokeRoundRect(ctx, 60, ry, W - 120, 54, 16, 'rgba(251, 191, 36, 0.42)', 1);
        }

        // 名次圆章
        drawCircle(ctx, 90, ry + 27, 16, medalColors[idx] || '#475569');
        ctx.fillStyle = idx < 3 ? '#0F172A' : '#FFFFFF';
        ctx.font = 'bold 18px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(idx + 1), 90, ry + 34);
        ctx.textAlign = 'left';

        // 名字 + MVP / TH 徽章
        let nameX = 118;
        if (isMvp) {
          fillRoundRect(ctx, nameX, ry + 15, 56, 24, 12, '#F59E0B');
          ctx.fillStyle = '#0F172A';
          ctx.font = 'bold 16px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('MVP', nameX + 28, ry + 33);
          ctx.textAlign = 'left';
          nameX += 64;
        } else if (m.th) {
          fillRoundRect(ctx, nameX, ry + 15, 56, 24, 10, 'rgba(59, 130, 246, 0.22)');
          ctx.fillStyle = '#93C5FD';
          ctx.font = 'bold 16px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('TH' + m.th, nameX + 28, ry + 33);
          ctx.textAlign = 'left';
          nameX += 64;
        }

        ctx.fillStyle = '#F8FAFC';
        ctx.font = 'bold 24px sans-serif';
        ctx.fillText(truncText(ctx, m.name, 220), nameX, ry + 36);

        // 右侧星数 + 五角星 + 刀数 + 均毁
        drawVectorStar(ctx, W - 260, ry + 27, 10, 4.5, '#FDE047');
        ctx.fillStyle = '#FDE047';
        ctx.font = 'bold 24px sans-serif';
        ctx.fillText(String(m.stars), W - 242, ry + 36);

        ctx.fillStyle = 'rgba(203, 213, 225, 0.88)';
        ctx.font = 'bold 21px sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(truncText(ctx, m.used + '刀 · ' + m.avgDest + '%', 136), W - 78, ry + 35);
        ctx.textAlign = 'left';
      });
    }

    this._drawFooter(ctx, '部落战战报');
  },

  // ===== 模板四：双服通用「全村进度图」（750 × 1200）=====
  _drawProgressPoster(ctx, data, assets) {
    const a = assets || this._loadedAssets || {};
    const rep = data.report;
    const isCn = !!data.isCn;
    const pct = Number(rep.overallPct || 0);

    let gradeText = '正在冲本';
    let gradeC1 = '#60A5FA';
    let gradeC2 = '#2563EB';
    if (pct >= 98) {
      gradeText = '满本大佬';
      gradeC1 = '#FDE047';
      gradeC2 = '#D97706';
    } else if (pct >= 90) {
      gradeText = '即将满本';
      gradeC1 = '#34D399';
      gradeC2 = '#059669';
    } else if (pct >= 75) {
      gradeText = '稳步发育';
      gradeC1 = '#38BDF8';
      gradeC2 = '#2563EB';
    }

    this._drawPosterCanvasBg(
      ctx,
      isCn ? '#3B1D0A' : '#0F254E',
      '#0B132B',
      isCn ? 'rgba(245, 158, 11, 0.34)' : 'rgba(59, 130, 246, 0.34)',
      'VILLAGE PROGRESS',
      (isCn ? '国服 · ' : '国际服 · ') + 'TH' + rep.th
    );

    // 1. 头部身份卡（Y = 236..366）
    drawGlassCard(ctx, 36, 236, W - 72, 130, 26, {
      topBg: 'rgba(18, 30, 58, 0.84)',
      botBg: 'rgba(10, 17, 36, 0.92)',
      border: isCn ? 'rgba(251, 191, 36, 0.34)' : 'rgba(96, 165, 250, 0.34)'
    });

    // 大本营图标框
    fillRoundRect(ctx, 56, 252, 96, 96, 22, 'rgba(255, 255, 255, 0.08)');
    strokeRoundRect(ctx, 56, 252, 96, 96, 22, 'rgba(255, 255, 255, 0.18)', 1.5);
    if (a.thIcon) {
      drawImageContain(ctx, a.thIcon, 64, 260, 80, 80);
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('TH' + rep.th, 104, 312);
      ctx.textAlign = 'left';
    }

    // 首领名 + 区服胶囊 + 标签
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(truncText(ctx, data.name || data.tag, 330), 170, 294);

    // 评级徽章（右上）
    const gGrad = ctx.createLinearGradient(W - 196, 0, W - 56, 0);
    gGrad.addColorStop(0, gradeC1);
    gGrad.addColorStop(1, gradeC2);
    fillRoundRect(ctx, W - 196, 264, 140, 42, 21, gGrad);
    ctx.fillStyle = pct >= 98 ? '#0F172A' : '#FFFFFF';
    ctx.font = 'bold 21px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(gradeText, W - 126, 293);
    ctx.textAlign = 'left';

    // 次行：标签 + 大本 + 夜世界
    let px = 170;
    fillRoundRect(ctx, px, 312, 86, 30, 15, isCn ? 'rgba(245, 158, 11, 0.24)' : 'rgba(59, 130, 246, 0.26)');
    ctx.fillStyle = isCn ? '#FDE68A' : '#93C5FD';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isCn ? '国服号' : '国际服', px + 43, 333);
    ctx.textAlign = 'left';
    px += 96;

    ctx.fillStyle = 'rgba(203, 213, 225, 0.88)';
    ctx.font = 'bold 21px sans-serif';
    const tagLine = data.tag + (rep.builderBase ? (' · BH' + rep.builderBase.bh) : '');
    ctx.fillText(truncText(ctx, tagLine, 320), px, 334);

    // 2. 全村总进度核心卡（Y = 384..534）
    drawGlassCard(ctx, 36, 384, W - 72, 150, 26, {
      topBg: 'rgba(19, 34, 68, 0.86)',
      botBg: 'rgba(9, 16, 34, 0.94)',
      accent: isCn ? '#F59E0B' : '#3B82F6',
      accentWidth: 110
    });

    ctx.fillStyle = 'rgba(203, 213, 225, 0.85)';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('主世界 TH' + rep.th + ' 满本总进度', 64, 428);

    // 右侧加速口径标签
    fillRoundRect(ctx, W - 270, 404, 206, 34, 17, 'rgba(255, 255, 255, 0.08)');
    ctx.fillStyle = '#93C5FD';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(truncText(ctx, rep.boostSummaryText || '原价无加成', 190), W - 167, 427);
    ctx.textAlign = 'left';

    // 超大总百分比 + 预计工期
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 54px sans-serif';
    ctx.fillText(pct.toFixed(1) + '%', 64, 488);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#FDE68A';
    ctx.font = 'bold 23px sans-serif';
    ctx.fillText('建筑 ' + rep.builderDaysText + ' · 研 ' + rep.labDaysText + ' · 宠 ' + rep.petDaysText, W - 64, 480);
    ctx.textAlign = 'left';

    // 总进度渐变条
    const barX = 64, barY = 504, barW = W - 128;
    fillRoundRect(ctx, barX, barY, barW, 14, 7, 'rgba(255, 255, 255, 0.12)');
    const pGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    pGrad.addColorStop(0, '#38BDF8');
    pGrad.addColorStop(0.55, '#3B82F6');
    pGrad.addColorStop(1, '#FBBF24');
    fillRoundRect(ctx, barX, barY, Math.max(20, Math.round(barW * Math.min(100, pct) / 100)), 14, 7, pGrad);

    // 3. 六大分类进度 2×3 网格（Y = 552..782）
    const catColors = {
      bld: ['#60A5FA', '#2563EB'],
      wall: ['#FBBF24', '#D97706'],
      trap: ['#F87171', '#DC2626'],
      hero: ['#C084FC', '#7C3AED'],
      lab: ['#34D399', '#059669'],
      pet: ['#38BDF8', '#0284C7']
    };
    const cats = (rep.categories || []).slice(0, 6);
    const tileW = 216;
    const tileH = 106;
    const gapX = 15;
    const gapY = 14;
    cats.forEach((c, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const tx = 36 + col * (tileW + gapX);
      const ty = 552 + row * (tileH + gapY);
      const pal = catColors[c.key] || ['#60A5FA', '#2563EB'];

      drawGlassCard(ctx, tx, ty, tileW, tileH, 20, {
        topBg: 'rgba(22, 34, 62, 0.80)',
        botBg: 'rgba(11, 18, 38, 0.90)'
      });

      ctx.fillStyle = '#E2E8F0';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText(c.label, tx + 18, ty + 36);

      ctx.textAlign = 'right';
      ctx.fillStyle = c.pct >= 100 ? '#34D399' : '#FFFFFF';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText(c.pct + '%', tx + tileW - 18, ty + 36);
      ctx.textAlign = 'left';

      // 条形进度
      const bw = tileW - 36;
      fillRoundRect(ctx, tx + 18, ty + 52, bw, 10, 5, 'rgba(255, 255, 255, 0.12)');
      const cg = ctx.createLinearGradient(tx + 18, 0, tx + 18 + bw, 0);
      cg.addColorStop(0, pal[0]);
      cg.addColorStop(1, pal[1]);
      fillRoundRect(ctx, tx + 18, ty + 52, Math.max(10, Math.round(bw * Math.min(100, c.pct) / 100)), 10, 5, cg);

      ctx.fillStyle = 'rgba(148, 163, 184, 0.9)';
      ctx.font = '18px sans-serif';
      ctx.fillText(truncText(ctx, c.pct >= 100 ? '已满本' : c.timeText, bw), tx + 18, ty + 88);
    });

    // 4. 核心摘要 4 宫格（Y = 796..904）
    const totalCols = rep.collections && rep.collections.items
      ? rep.collections.items.reduce((s, it) => s + (Number(it.val) || 0), 0)
      : 0;
    const bbVal = rep.builderBase ? (rep.builderBase.overallPct + '%') : '-';
    const summaryTiles = [
      { label: '英雄总级', val: String(rep.heroTotalLv || 0), color: '#C084FC' },
      { label: '解锁装备', val: String(rep.equipmentCount || 0) + '件', color: '#60A5FA' },
      { label: '夜世界进度', val: bbVal, color: '#34D399' },
      { label: '村庄藏品', val: String(totalCols) + '件', color: '#FDE047' }
    ];
    const sW = 158;
    const sGap = 15;
    summaryTiles.forEach((st, i) => {
      const sx = 36 + i * (sW + sGap);
      drawGlassCard(ctx, sx, 796, sW, 104, 20, {
        topBg: 'rgba(20, 30, 56, 0.84)',
        botBg: 'rgba(10, 16, 34, 0.92)'
      });
      ctx.textAlign = 'center';
      ctx.fillStyle = st.color;
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText(truncText(ctx, st.val, sW - 16), sx + sW / 2, 848);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.88)';
      ctx.font = '19px sans-serif';
      ctx.fillText(st.label, sx + sW / 2, 882);
    });
    ctx.textAlign = 'left';

    // 5. 底部亮点卡：魔法书/锤推荐与剩余资源（Y = 920..1084）
    drawGlassCard(ctx, 36, 920, W - 72, 164, 24, {
      topBg: 'rgba(18, 28, 54, 0.86)',
      botBg: 'rgba(9, 15, 32, 0.94)',
      border: 'rgba(251, 191, 36, 0.24)'
    });

    ctx.fillStyle = '#FDE68A';
    ctx.font = 'bold 23px sans-serif';
    ctx.fillText('魔法书 / 锤推荐与剩余资源', 62, 962);

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(203, 213, 225, 0.86)';
    ctx.font = 'bold 19px sans-serif';
    ctx.fillText('金 ' + rep.totalGoldText + ' · 水 ' + rep.totalElixirText + ' · 黑 ' + rep.totalDarkText, W - 62, 962);
    ctx.textAlign = 'left';

    const topBld = rep.magicRecs && rep.magicRecs.bld && rep.magicRecs.bld[0];
    const topLabOrHero = (rep.magicRecs && rep.magicRecs.hero && rep.magicRecs.hero[0])
      || (rep.magicRecs && rep.magicRecs.lab && rep.magicRecs.lab[0]);
    const recLines = [];
    if (topBld) recLines.push({ badge: '建筑书', text: topBld.name + ' ' + topBld.lvBadge, save: '省 ' + topBld.stepTimeText });
    if (topLabOrHero) recLines.push({ badge: topLabOrHero.bucket === 'hero' ? '英雄书' : '科技书', text: topLabOrHero.name + ' ' + topLabOrHero.lvBadge, save: '省 ' + topLabOrHero.stepTimeText });

    if (recLines.length === 0) {
      ctx.fillStyle = '#34D399';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('当前大本核心建筑与科技已全部满级！', W / 2, 1034);
      ctx.textAlign = 'left';
    } else {
      recLines.forEach((line, idx) => {
        const ly = 984 + idx * 44;
        fillRoundRect(ctx, 62, ly, 86, 30, 15, 'rgba(59, 130, 246, 0.25)');
        ctx.fillStyle = '#93C5FD';
        ctx.font = 'bold 18px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(line.badge, 105, ly + 21);
        ctx.textAlign = 'left';

        ctx.fillStyle = '#F8FAFC';
        ctx.font = 'bold 22px sans-serif';
        ctx.fillText(truncText(ctx, line.text, 340), 162, ly + 23);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#FDE047';
        ctx.font = 'bold 21px sans-serif';
        ctx.fillText(line.save, W - 62, ly + 23);
        ctx.textAlign = 'left';
      });
    }

    this._drawFooter(ctx, '全村进度图');
  },

  async _exportTempFile() {
    if (this._renderPromise) {
      try { await this._renderPromise; } catch (e) {}
    }
    return new Promise((resolve, reject) => {
      if (!this._canvas) {
        reject(new Error('画布尚未就绪'));
        return;
      }
      wx.canvasToTempFilePath({
        canvas: this._canvas,
        fileType: 'png',
        quality: 1,
        success: (res) => resolve(res.tempFilePath),
        fail: (err) => reject(err)
      });
    });
  },

  async onPreviewFull() {
    if (this.data.saving || this.data.loading || this.data.error) return;
    haptics.tap();
    try {
      const filePath = await this._exportTempFile();
      wx.previewImage({ urls: [filePath] });
    } catch (e) {
      wx.showToast({ title: '预览生成失败', icon: 'none' });
    }
  },

  async onSaveAlbum() {
    if (this.data.saving || this.data.loading || this.data.error) return;
    this.setData({ saving: true });
    try {
      const filePath = await this._exportTempFile();
      wx.saveImageToPhotosAlbum({
        filePath,
        success: () => {
          haptics.success();
          wx.showToast({ title: '已保存高清海报到相册', icon: 'success' });
        },
        fail: (err) => {
          if (err && err.errMsg && err.errMsg.includes('auth')) {
            wx.showModal({
              title: '需要相册权限',
              content: '请在设置中开启「添加到相册」权限后再保存',
              confirmText: '去设置',
              success: (r) => { if (r.confirm) wx.openSetting(); }
            });
          } else {
            wx.showToast({ title: '保存失败', icon: 'none' });
          }
        },
        complete: () => this.setData({ saving: false })
      });
    } catch (e) {
      this.setData({ saving: false });
      wx.showToast({ title: '导出图片失败', icon: 'none' });
    }
  },

  async onShareImage() {
    if (this.data.saving || this.data.loading || this.data.error) return;
    this.setData({ saving: true });
    try {
      const filePath = await this._exportTempFile();
      if (wx.showShareImageMenu) {
        wx.showShareImageMenu({
          path: filePath,
          complete: () => this.setData({ saving: false })
        });
      } else {
        wx.previewImage({
          urls: [filePath],
          complete: () => this.setData({ saving: false })
        });
      }
    } catch (e) {
      this.setData({ saving: false });
      wx.showToast({ title: '生成失败', icon: 'none' });
    }
  }
});
