const cocDomain = require('../../../utils/cache/domains/coc');
const bindingDomain = require('../../../utils/cache/domains/binding');
const themeManager = require('../../../utils/themeManager');
const haptics = require('../../../utils/haptics');
const { formatNumber, translateItemName } = require('../../../utils/cocI18n');
const { DEFAULT_PLAYER, DEFAULT_CLAN } = require('../../../utils/storageKeys');

const W = 750;
const H = 1040;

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
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

Page({
  data: {
    themeStyle: '',
    mode: 'profile', // 'profile' | 'ranked' | 'war'
    loading: true,
    error: '',
    saving: false,
    canvasReady: false,

    playerTag: '',
    clanTag: '',
    statusHint: ''
  },

  onLoad(options) {
    this.setData({
      themeStyle: themeManager.getThemeStyle(wx.getStorageSync('appTheme') || 'default'),
      mode: (options && options.mode) || 'profile',
      playerTag: options && options.playerTag ? decodeURIComponent(options.playerTag) : '',
      clanTag: options && options.clanTag ? decodeURIComponent(options.clanTag) : ''
    });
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
      const dpr = Math.min(2, (wx.getSystemInfoSync && wx.getSystemInfoSync().pixelRatio) || 2);
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      const ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);
      this._canvas = canvas;
      this._ctx = ctx;
      this.setData({ canvasReady: true });
      if (this._pendingDraw) {
        this._pendingDraw = false;
        this._renderCurrentPoster();
      }
    });
  },

  async _resolveTargetsAndLoad() {
    this.setData({ loading: true, error: '' });
    try {
      let pTag = this.data.playerTag;
      let cTag = this.data.clanTag;

      if (!pTag) {
        const localDef = wx.getStorageSync(DEFAULT_PLAYER) || null;
        pTag = (localDef && (localDef.playerTag || localDef.tag)) || '';
        if (!pTag) {
          const pRes = await bindingDomain.getPlayers({ preferCache: true }).catch(() => null);
          const list = (pRes && Array.isArray(pRes.data)) ? pRes.data : [];
          const def = list.find(x => x && x.isDefault) || list[0];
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
          const cRes = await bindingDomain.getClans({ preferCache: true }).catch(() => null);
          const clist = (cRes && Array.isArray(cRes.data)) ? cRes.data : [];
          const dc = clist.find(x => x && x.isDefault) || clist[0];
          cTag = (dc && (dc.clanTag || dc.tag)) || '';
        }
      }

      this.setData({ playerTag: pTag, clanTag: cTag });
      await this._loadModeData(this.data.mode, pTag, cTag);
    } catch (e) {
      this.setData({ loading: false, error: '加载数据失败，请重试' });
    }
  },

  async _loadModeData(mode, pTag, cTag) {
    this.setData({ loading: true, error: '' });
    try {
      if (mode === 'profile' || mode === 'ranked') {
        if (!pTag) {
          this.setData({ loading: false, error: '请先绑定一个游戏账号再生成名片' });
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
        }
        this.setData({ loading: false });
        this._scheduleDraw();
      } else if (mode === 'war') {
        const targetClan = cTag || (this._player && this._player.clan && this._player.clan.tag) || '';
        if (!targetClan) {
          this.setData({ loading: false, error: '请先绑定账号或关注部落再生成部落战报' });
          return;
        }
        const wRes = await cocDomain.getCurrentWar(targetClan, { preferCache: true }).catch(() => null);
        const war = wRes && wRes.data ? (wRes.data.data || wRes.data) : null;
        if (!war || !war.state || war.state === 'notInWar') {
          this.setData({ loading: false, error: '当前部落暂无进行中或刚结束的部落战' });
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
    this.setData({ mode });
    this._loadModeData(mode, this.data.playerTag, this.data.clanTag);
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

  async _renderCurrentPoster() {
    const ctx = this._ctx;
    if (!ctx) return;

    const mode = this.data.mode;
    const choices = [1, 2, 3];
    const pick = choices[Math.floor(Math.random() * choices.length)];
    const background = `https://api.frost77r.cn/poster-bg/${mode}-${pick}.webp`;
    const generation = (this._posterGeneration || 0) + 1;
    this._posterGeneration = generation;
    this._loadedBackground = null;
    try {
      const image = this._canvas.createImage();
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
        image.src = background;
      });
      if (generation !== this._posterGeneration) return;
      this._loadedBackground = image;
    } catch (e) {
      // 背景加载失败时由 _drawBg 使用现有渐变兜底。
    }
    if (generation !== this._posterGeneration) return;
    ctx.clearRect(0, 0, W, H);
    if (mode === 'profile' && this._player) {
      this._drawProfilePoster(ctx, this._player);
    } else if (mode === 'ranked' && this._player) {
      this._drawRankedPoster(ctx, this._player, this._history || []);
    } else if (mode === 'war' && this._war) {
      this._drawWarPoster(ctx, this._war);
    }
  },

  _drawBg(ctx, c1, c2, panelTop) {
    if (this._loadedBackground) {
      const image = this._loadedBackground;
      const scale = Math.max(W / image.width, H / image.height);
      const sw = W / scale;
      const sh = H / scale;
      ctx.drawImage(image, (image.width - sw) / 2, (image.height - sh) / 2, sw, sh, 0, 0, W, H);
      // 先压暗背景，再用高对比深色信息区稳定承载文字（按各模式内容起点自适应顶部位置）
      ctx.fillStyle = 'rgba(5, 10, 22, 0.48)';
      ctx.fillRect(0, 0, W, H);
      const topY = typeof panelTop === 'number' ? panelTop : 214;
      const panelH = Math.max(300, 918 - topY);
      fillRoundRect(ctx, 28, topY, W - 56, panelH, 30, 'rgba(5, 10, 22, 0.80)');
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 2;
      drawRoundRect(ctx, 28, topY, W - 56, panelH, 30);
      ctx.stroke();
      return;
    }
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, c1);
    grad.addColorStop(1, c2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // 顶部微光圆
    const glow = ctx.createRadialGradient(620, 120, 20, 620, 120, 320);
    glow.addColorStop(0, 'rgba(255,255,255,0.16)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, 500);
  },

  _drawFooter(ctx, label) {
    fillRoundRect(ctx, 40, H - 98, W - 80, 66, 18, 'rgba(5,10,22,0.72)');
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 2;
    drawRoundRect(ctx, 40, H - 98, W - 80, 66, 18);
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('frost助手 · ' + label, 64, H - 56);
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.font = '22px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(todayStr(), W - 64, H - 56);
    ctx.textAlign = 'left';
  },

  _drawProfilePoster(ctx, p) {
    this._drawBg(ctx, '#1E3A8A', '#0F172A');

    // 顶部身份区
    fillRoundRect(ctx, 40, 44, 110, 46, 23, '#3B82F6');
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('TH' + (p.townHallLevel || '-'), 95, 75);

    fillRoundRect(ctx, 164, 44, 118, 46, 23, 'rgba(255,255,255,0.16)');
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillText('Lv.' + (p.expLevel || '-'), 223, 75);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 52px sans-serif';
    ctx.fillText(truncText(ctx, p.name || p.tag, 650), 40, 158);

    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.font = '26px sans-serif';
    const subLine = (p.tag || '') + (p.clan && p.clan.name ? ('  ·  ' + p.clan.name) : '');
    ctx.fillText(truncText(ctx, subLine, 660), 40, 204);

    // 4 核心数据卡
    const heroes = (p.heroes || []).filter(h => h.village === 'home' || !h.village);
    const heroTotal = heroes.reduce((sum, h) => sum + (Number(h.level) || 0), 0);
    const stats = [
      { label: '当前奖杯', val: formatNumber(p.trophies || 0), color: '#60A5FA' },
      { label: '历史最高', val: formatNumber(p.bestTrophies || 0), color: '#FBBF24' },
      { label: '战争之星', val: formatNumber(p.warStars || 0), color: '#34D399' },
      { label: '英雄总等级', val: String(heroTotal), color: '#C084FC' }
    ];

    stats.forEach((st, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = 40 + col * 345;
      const y = 242 + row * 136;
      fillRoundRect(ctx, x, y, 325, 118, 22, 'rgba(255,255,255,0.12)');
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.font = '23px sans-serif';
      ctx.fillText(st.label, x + 26, y + 42);
      ctx.fillStyle = st.color;
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText(st.val, x + 26, y + 94);
    });

    // 英雄等级进度条区
    fillRoundRect(ctx, 40, 526, W - 80, 386, 26, 'rgba(255,255,255,0.10)');
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('主世界英雄等级', 68, 574);

    const eqCount = (p.heroEquipment || []).filter(e => e.village === 'home' || !e.village).length;
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.font = '22px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('已解锁装备 ' + eqCount + ' 件', W - 68, 574);
    ctx.textAlign = 'left';

    const showHeroes = heroes.slice(0, 6);
    showHeroes.forEach((h, idx) => {
      const y = 602 + idx * 48;
      const nameCn = translateItemName(h.name);
      const lv = Number(h.level) || 0;
      const maxLv = Math.max(lv, Number(h.maxLevel) || 1);
      const pct = Math.min(1, lv / maxLv);

      ctx.fillStyle = '#E2E8F0';
      ctx.font = '24px sans-serif';
      ctx.fillText(truncText(ctx, nameCn, 160), 68, y + 26);

      fillRoundRect(ctx, 236, y + 10, 330, 18, 9, 'rgba(255,255,255,0.16)');
      fillRoundRect(ctx, 236, y + 10, Math.max(18, Math.round(330 * pct)), 18, 9, pct >= 1 ? '#F59E0B' : '#3B82F6');

      ctx.fillStyle = pct >= 1 ? '#FCD34D' : '#FFFFFF';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(lv + ' / ' + maxLv, W - 68, y + 26);
      ctx.textAlign = 'left';
    });

    this._drawFooter(ctx, '首领资料名片');
  },

  _drawRankedPoster(ctx, p, history) {
    this._drawBg(ctx, '#78350F', '#1E1B4B');

    fillRoundRect(ctx, 40, 44, 154, 44, 22, 'rgba(251,191,36,0.28)');
    ctx.fillStyle = '#FDE68A';
    ctx.font = 'bold 23px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('排位战绩卡', 117, 74);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 50px sans-serif';
    ctx.fillText(truncText(ctx, p.name || p.tag, 650), 40, 152);

    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '25px sans-serif';
    ctx.fillText((p.tag || '') + '  ·  TH' + (p.townHallLevel || '-'), 40, 194);

    // 三项奖杯核心指标
    const metrics = [
      { label: '当前奖杯', val: formatNumber(p.trophies || 0), color: '#FDE047' },
      { label: '历史最高', val: formatNumber(p.bestTrophies || 0), color: '#FFFFFF' },
      { label: '本季进攻胜', val: formatNumber(p.attackWins || 0), color: '#6EE7B7' }
    ];
    metrics.forEach((m, i) => {
      const x = 40 + i * 230;
      fillRoundRect(ctx, x, 232, 212, 126, 22, 'rgba(255,255,255,0.14)');
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.font = '22px sans-serif';
      ctx.fillText(m.label, x + 22, 272);
      ctx.fillStyle = m.color;
      ctx.font = 'bold 38px sans-serif';
      ctx.fillText(m.val, x + 22, 326);
    });

    // 赛季奖杯柱状图
    fillRoundRect(ctx, 40, 392, W - 80, 510, 26, 'rgba(255,255,255,0.11)');
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('近赛季奖杯走势', 68, 444);

    const sorted = (history || []).slice()
      .sort((a, b) => Number(b.leagueSeasonId || b.id || 0) - Number(a.leagueSeasonId || a.id || 0))
      .slice(0, 7)
      .reverse();

    if (sorted.length > 0) {
      const vals = sorted.map(s => Number(s.leagueTrophies || s.trophies || 0));
      const maxV = Math.max(...vals, 1);
      const minV = Math.min(...vals);
      const span = Math.max(1, maxV - minV);
      const barAreaW = W - 150;
      const step = barAreaW / sorted.length;

      sorted.forEach((s, idx) => {
        const v = vals[idx];
        const ratio = maxV === minV ? 0.65 : (0.25 + ((v - minV) / span) * 0.7);
        const barH = Math.round(310 * ratio);
        const cx = 75 + idx * step + step / 2;
        const barW = Math.min(54, step * 0.56);
        const by = 824 - barH;

        fillRoundRect(ctx, cx - barW / 2, by, barW, barH, 10, v === maxV ? '#FBBF24' : '#60A5FA');
        ctx.fillStyle = v === maxV ? '#FDE047' : '#E2E8F0';
        ctx.font = 'bold 20px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(v), cx, by - 12);

        const lbl = String(s.leagueSeasonId || s.season || '').slice(-4);
        ctx.fillStyle = 'rgba(255,255,255,0.68)';
        ctx.font = '20px sans-serif';
        ctx.fillText(lbl, cx, 862);
      });
      ctx.textAlign = 'left';
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.font = '26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('暂无历史赛季记录', W / 2, 650);
      ctx.textAlign = 'left';
    }

    this._drawFooter(ctx, '排位战绩海报');
  },

  _drawWarPoster(ctx, war) {
    this._drawBg(ctx, '#7F1D1D', '#1E293B', 100);

    const our = war.clan || {};
    const enemy = war.opponent || {};
    const stateMap = { preparation: '准备日', inWar: '战斗中', warEnded: '已结束' };
    const stateText = stateMap[war.state] || war.state || '';

    fillRoundRect(ctx, 40, 44, 150, 44, 22, 'rgba(255,255,255,0.2)');
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 23px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText((war.teamSize || 0) + 'v' + (war.teamSize || 0) + ' · ' + stateText, 115, 74);

    // 比分大面板
    fillRoundRect(ctx, 40, 114, W - 80, 260, 26, 'rgba(255,255,255,0.14)');

    // 我方
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(truncText(ctx, our.name || '我方', 260), 196, 174);
    ctx.fillStyle = '#FDE047';
    ctx.font = 'bold 72px sans-serif';
    ctx.fillText(String(our.stars || 0), 196, 262);
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.font = '24px sans-serif';
    ctx.fillText((Number(our.destructionPercentage || 0)).toFixed(1) + '%  ·  ' + (our.attacks || 0) + '刀', 196, 318);

    // VS
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('VS', W / 2, 248);

    // 敌方
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(truncText(ctx, enemy.name || '敌方', 260), W - 196, 174);
    ctx.fillStyle = '#FCA5A5';
    ctx.font = 'bold 72px sans-serif';
    ctx.fillText(String(enemy.stars || 0), W - 196, 262);
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.font = '24px sans-serif';
    ctx.fillText((Number(enemy.destructionPercentage || 0)).toFixed(1) + '%  ·  ' + (enemy.attacks || 0) + '刀', W - 196, 318);

    // 我方前 6 进攻之星
    fillRoundRect(ctx, 40, 406, W - 80, 496, 26, 'rgba(255,255,255,0.11)');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('我方战绩榜', 68, 456);

    const ranked = (our.members || []).map(m => {
      const atks = Array.isArray(m.attacks) ? m.attacks : [];
      const stars = atks.reduce((s, a) => s + (Number(a.stars) || 0), 0);
      const dest = atks.reduce((s, a) => s + (Number(a.destructionPercentage) || 0), 0);
      return { name: m.name || m.tag, th: m.townhallLevel || 0, used: atks.length, stars, avgDest: atks.length ? Math.round(dest / atks.length) : 0 };
    }).sort((a, b) => b.stars - a.stars || b.avgDest - a.avgDest).slice(0, 6);

    ranked.forEach((m, idx) => {
      const y = 486 + idx * 66;
      fillRoundRect(ctx, 64, y, W - 128, 54, 14, idx === 0 ? 'rgba(251,191,36,0.18)' : 'rgba(255,255,255,0.06)');
      ctx.fillStyle = idx === 0 ? '#FDE047' : '#CBD5E1';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText('#' + (idx + 1), 84, y + 36);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 25px sans-serif';
      ctx.fillText(truncText(ctx, m.name, 260), 140, y + 36);

      ctx.fillStyle = '#FDE047';
      ctx.font = 'bold 25px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(m.stars + '星 · ' + m.used + '刀 · ' + m.avgDest + '%', W - 86, y + 36);
      ctx.textAlign = 'left';
    });

    this._drawFooter(ctx, '部落战战报');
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

  async onSaveAlbum() {
    if (this.data.saving || this.data.loading || this.data.error) return;
    this.setData({ saving: true });
    try {
      const filePath = await this._exportTempFile();
      wx.saveImageToPhotosAlbum({
        filePath,
        success: () => {
          haptics.success();
          wx.showToast({ title: '已保存到相册', icon: 'success' });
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
