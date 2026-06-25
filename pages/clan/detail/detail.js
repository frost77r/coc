var warStatus = require('../../../utils/warStatus');
var iconService = require('../../../utils/cocIconService');
var cocDomain = require('../../../utils/cache/domains/coc');

Page({
  data: {
    clan: null,
    members: [],
    loading: true,
    error: '',
    clanWarStatus: 'none',
    collapseMembers: true,
    warLog: [],
    collapseWarLog: true,
    warLogPrivate: false,
    clanWarIconUrl: iconService.getStaticIcon('clan-war'),
    clanCwlIconUrl: iconService.getStaticIcon('clan-cwl'),
    capitalSeasons: [],
    collapseCapital: true,
    expandedCapitalIndex: -1,
    cwlActive: false
  },

  shareCardData: null,

  // ... imports or utils
  formatCocTime(str) {
    if (!str) return '';
    const m = str.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/);
    if (!m) return str;
    return `${m[1]}/${m[2]}/${m[3]} ${m[4]}:${m[5]}:${m[6]}`;
  },
  _shortTime(full) {
    if (!full) return '';
    const m = full.match(/(\d{4})[\/-](\d{2})[\/-](\d{2})\s+(\d{2}:\d{2})/);
    if (m) return m[2] + '-' + m[3] + ' ' + m[4];
    return full;
  },
  formatWarResult(result) {
    if (result === 'win') return '胜利';
    if (result === 'lose' || result === 'lost') return '失败';
    if (result === 'tie') return '平局';
    return '未知';
  },

  goPlayerDetail(e) {
    const targetTag = e.currentTarget.dataset.tag;
    if (targetTag) {
      const pages = getCurrentPages();

      if (pages.length >= 2) {
        const prevPage = pages[pages.length - 2];
        if (prevPage.route === 'pages/player/detail/detail') {
          const prevTag = prevPage.data.targetTag || prevPage.options.tag;
          if (prevTag && decodeURIComponent(prevTag) === targetTag) {
            wx.navigateBack({ delta: 1 });
            return;
          }
        }
      }

      if (pages.length >= 9) {
        wx.redirectTo({
          url: `/pages/player/detail/detail?tag=${encodeURIComponent(targetTag)}`
        });
        return;
      }

      wx.navigateTo({
        url: `/pages/player/detail/detail?tag=${encodeURIComponent(targetTag)}`
      });
    }
  },

  onLoad(options) {
    const tag = options.tag || options.clanTag;
    if (tag) {
      const decodedTag = decodeURIComponent(tag);
      this.setData({ clanTag: decodedTag });
      this.loadClan(decodedTag);
      this.loadClanWarStatus(decodedTag);
    }
  },

  onShow() {
    // _loadedOnce pattern: only show full loading on first load
    if (this._loadedOnce) return;
    this._loadedOnce = true;
  },

  onPullDownRefresh() {
    var tag = this.data.clanTag;
    if (!tag) {
      wx.stopPullDownRefresh();
      return;
    }
    this._loadAllData(tag, { forceRefresh: true });
  },

  _loadAllData(tag, opts) {
    this.setData({ loading: true, error: '' });
    this.loadClan(tag, opts);
    this.loadClanWarStatus(tag);
    wx.stopPullDownRefresh();
  },

  loadClan(tag, opts) {
    var options = opts || {};
    var self = this;
    cocDomain.getClanFull(tag, {
      preferCache: !options.forceRefresh,
      backgroundRefresh: !options.forceRefresh,
      forceRefresh: !!options.forceRefresh
    }).then(function(res) {
      var clanData = res.data || {};
      var clan = normalizeClanData(clanData);

      // 优先使用 getClan 返回的 memberList
      var directMembers = Array.isArray(clanData.memberList)
        ? clanData.memberList
        : [];

      if (directMembers.length > 0) {
        // 直接使用 memberList，成员头像按公共联赛图标规则处理
        var members = directMembers.map(function(item) { return normalizeMemberData(item); });
        sortMembers(members);
        members.forEach(function(item, index) {
          item.rankNo = index + 1;
        });

        self.setData({
          clan: clan,
          clanBadgeUrl: clan.badgeUrl,
          members: members,
          loading: false
        });

        self.loadWarLog(tag, options);
        self.loadCapitalRaid(tag, options);
      } else {
        // fallback: 调用 getMembers
        self.setData({ clan: clan, clanBadgeUrl: clan.badgeUrl });
        self.loadMembers(tag, options);
      }
    }).catch(function() {
      self.setData({ clan: null, members: [], loading: false, error: '网络请求失败' });
    });
  },

  loadMembers(tag, opts) {
    var options = opts || {};
    var self = this;
    cocDomain.getClanMembers(tag, {
      preferCache: !options.forceRefresh,
      forceRefresh: !!options.forceRefresh
    }).then(function(res) {
      var clanData = res.data;
      if (!clanData) {
        self.setData({ loading: false });
        return;
      }
      var items = clanData.items || [];
      var members = items.map(function(item) { return normalizeMemberData(item); });
      sortMembers(members);
      members.forEach(function(item, index) {
        item.rankNo = index + 1;
      });
      self.setData({ members: members, loading: false });
    }).catch(function() {
      self.setData({ loading: false });
    });
  },

  onShareAppMessage() {
    const clan = this.data.clan;
    var title = clan ? `${clan.name} - 部落详情` : 'COC部落详情';
    var imageUrl = '';

    if (this.shareCardData && this.shareCardData.imageUrl) {
      title = 'CWL MVP: ' + (this.shareCardData.mvp ? this.shareCardData.mvp.name : (clan ? clan.name : 'COC'));
      imageUrl = this.shareCardData.imageUrl;
    }

    return {
      title: title,
      path: `/pages/clan/detail/detail?tag=${encodeURIComponent(clan ? clan.tag : '')}`,
      imageUrl: imageUrl
    };
  },

  toggleMembersCollapse() {
    this.setData({ collapseMembers: !this.data.collapseMembers });
  },

  async loadClanWarStatus(clanTag) {
    const requestTag = clanTag;
    this._warStatusTag = requestTag;
    const status = await warStatus.getClanWarStatus(requestTag);
    if (this._warStatusTag === requestTag) {
      this.setData({ clanWarStatus: status });
    }
  },

  goClanWarStatus() {
    const status = this.data.clanWarStatus;
    if (status === 'cwl') {
      wx.navigateTo({ url: `/pages/league/stats/stats?tag=${encodeURIComponent(this.data.clanTag)}` });
    } else if (status === 'war') {
      wx.navigateTo({ url: `/pages/currentwar/index/index?tag=${encodeURIComponent(this.data.clanTag)}` });
    }
  },

  loadWarLog(clanTag, opts) {
    var options = opts || {};
    var self = this;
    cocDomain.getWarLog(clanTag, {
      limit: 10,
      preferCache: !options.forceRefresh,
      forceRefresh: !!options.forceRefresh
    }).then(function(res) {
      var data = res.data;
      // null data typically means private war log or API error
      if (!data) {
        self.setData({ warLog: [], warLogPrivate: true });
        return;
      }
      var log = data.items || [];
      var formattedLog = log.map(function(item) {
        var ts = item.teamSize || 0;
        var resultClass = item.result === 'win' ? 'result-win' : (item.result === 'lose' || item.result === 'lost') ? 'result-lose' : 'result-tie';
        var endTimeText = self.formatCocTime(item.endTime);
        return {
          ...item,
          resultText: self.formatWarResult(item.result),
          resultClass: resultClass,
          teamSizeText: ts + 'v' + ts,
          endTimeText: endTimeText,
          endTimeShortText: self._shortTime(endTimeText),
          opponentName: (item.opponent && item.opponent.name) || '未知',
          scoreText: ((item.clan && item.clan.stars) || 0) + ' - ' + ((item.opponent && item.opponent.stars) || 0),
          destructionText: ((item.clan && item.clan.destructionPercentage) || 0) + '% - ' + ((item.opponent && item.opponent.destructionPercentage) || 0) + '%',
        };
      });
      self.setData({ warLog: formattedLog, warLogPrivate: false });
    }).catch(function() {
      // Most common failure reason: private war log
      self.setData({ warLog: [], warLogPrivate: true });
    });
  },

  loadCapitalRaid(clanTag, opts) {
    var options = opts || {};
    var self = this;
    cocDomain.getCapitalRaid(clanTag, {
      limit: 10,
      preferCache: !options.forceRefresh,
      forceRefresh: !!options.forceRefresh
    }).then(function(res) {
      var data = res.data;
      if (!data) return;
      var items = (data.items || []).map(function(s) {
        var totalLoot = (s.members || []).reduce(function(sum, m) { return sum + (m.capitalResourcesLooted || 0); }, 0);
        var mvp = null;
        (s.members || []).forEach(function(m) {
          if (!mvp || (m.capitalResourcesLooted || 0) > (mvp.capitalResourcesLooted || 0)) {
            mvp = m;
          }
        });
        var stateMap = { 'ongoing': '进行中', 'ended': '已结束', 'preparing': '准备中' };
        var stateText = stateMap[s.state] || s.state;
        var startDate = s.startTime ? (s.startTime.substring(0, 4) + '-' + s.startTime.substring(4, 6) + '-' + s.startTime.substring(6, 8)) : '';
        var endDate = s.endTime ? (s.endTime.substring(0, 4) + '-' + s.endTime.substring(4, 6) + '-' + s.endTime.substring(6, 8)) : '';
        return {
          ...s,
          totalLoot: totalLoot,
          mvp: mvp,
          stateText: stateText,
          startDate: startDate,
          endDate: endDate,
          totalLootText: totalLoot.toLocaleString('en-US'),
          mvpLootText: mvp ? (mvp.capitalResourcesLooted || 0).toLocaleString('en-US') : '0',
          membersFormatted: (s.members || []).map(function(m) {
            return {
              ...m,
              lootText: (m.capitalResourcesLooted || 0).toLocaleString('en-US')
            };
          })
        };
      });
      self.setData({ capitalSeasons: items });
    }).catch(function() {
      // silently ignore capital raid errors
    });
  },

  toggleWarLogCollapse() {
    this.setData({ collapseWarLog: !this.data.collapseWarLog });
  },

  toggleCapitalCollapse() {
    this.setData({ collapseCapital: !this.data.collapseCapital });
  },

  toggleCapitalExpand(e) {
    const idx = e.currentTarget.dataset.index;
    this.setData({ expandedCapitalIndex: this.data.expandedCapitalIndex === idx ? -1 : idx });
  },

  // 复制标签
  copyTag(e) {
    const tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({
        data: tag,
        success: () => {
          wx.showToast({ title: '标签已复制', icon: 'success' });
        }
      });
    }
  },

  // ===== CWL 报表功能 =====

  onExportReport() {
    var self = this;
    var clanTag = this.data.clanTag;
    if (!clanTag) {
      wx.showToast({ title: '请先选择部落', icon: 'none' });
      return;
    }

    wx.showModal({
      title: '导出 CWL 报表',
      content: '将生成完整的 Excel 报表（包含进攻和防守明细），需要等待片刻。',
      confirmText: '开始导出',
      confirmColor: '#27AE60',
      success: function(modalRes) {
        if (!modalRes.confirm) return;
        wx.showLoading({ title: '生成报表中...', mask: true });

        wx.cloud.callFunction({
          name: 'cwlReportService',
          data: { action: 'generateCWLReport', clanTag: clanTag },
          success: function(res) {
            wx.hideLoading();
            var result = res.result || {};
            if (!result.ok) {
              wx.showToast({ title: result.message || '导出失败', icon: 'none', duration: 3000 });
              return;
            }
            if (result.cached) {
              wx.showToast({ title: '已从缓存获取', icon: 'success', duration: 1500 });
            }
            if (result.url) {
              wx.downloadFile({
                url: result.url,
                success: function(dlRes) {
                  if (dlRes.statusCode === 200) {
                    wx.openDocument({
                      filePath: dlRes.tempFilePath,
                      fileType: 'xlsx',
                      showMenu: true,
                      success: function() { wx.showToast({ title: '报表已打开', icon: 'success' }); },
                      fail: function() { wx.showToast({ title: '文件已下载，请在文件管理中查看', icon: 'none', duration: 3000 }); }
                    });
                  } else {
                    wx.showToast({ title: '文件下载失败', icon: 'none' });
                  }
                },
                fail: function() { wx.showToast({ title: '文件下载失败', icon: 'none' }); }
              });
            }
          },
          fail: function(err) {
            wx.hideLoading();
            console.error('cwlReportService error:', err);
            wx.showToast({ title: '云函数调用失败，请检查是否已部署', icon: 'none', duration: 3000 });
          }
        });
      }
    });
  },

  onGenerateShareCard() {
    var self = this;
    var clanTag = this.data.clanTag;
    if (!clanTag) {
      wx.showToast({ title: '请先选择部落', icon: 'none' });
      return;
    }

    wx.showLoading({ title: '生成战报中...', mask: true });

    wx.cloud.callFunction({
      name: 'cwlReportService',
      data: { action: 'generateCWLShareCard', clanTag: clanTag },
      success: function(res) {
        var result = res.result || {};
        if (!result.ok) {
          wx.hideLoading();
          wx.showToast({ title: result.message || '生成战报失败', icon: 'none' });
          return;
        }

        var ranking = result.ranking;
        if (!ranking || !ranking.mvp) {
          wx.hideLoading();
          wx.showToast({ title: '排名数据异常', icon: 'none' });
          return;
        }

        self.drawShareCard(ranking, function(tempFilePath) {
          wx.hideLoading();
          if (!tempFilePath) {
            wx.showToast({ title: '图片生成失败', icon: 'none' });
            return;
          }

          self.shareCardData = {
            imageUrl: tempFilePath,
            ranking: ranking,
            mvp: ranking.mvp
          };

          wx.previewImage({
            urls: [tempFilePath],
            current: tempFilePath
          });
        });
      },
      fail: function() {
        wx.hideLoading();
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      }
    });
  },

  drawShareCard(ranking, callback) {
    var self = this;
    var clanName = ranking.clanName || 'COC 部落';
    var seasonId = ranking.seasonId || '';
    var mvp = ranking.mvp;
    var topAttackers = ranking.topAttackers || [];
    var topDefenders = ranking.topDefenders || [];
    var topStable = ranking.topStable || [];
    var stats = ranking.stats || {};

    var query = wx.createSelectorQuery();
    query.select('#shareCardCanvas')
      .fields({ node: true, size: true })
      .exec(function(res) {
        if (!res || !res[0] || !res[0].node) {
          callback(null);
          return;
        }

        var canvas = res[0].node;
        var ctx = canvas.getContext('2d');
        var dpr = wx.getWindowInfo().pixelRatio || 2;
        var W = 750, H = 1050;

        canvas.width = W * dpr;
        canvas.height = H * dpr;
        ctx.scale(dpr, dpr);

        // 背景渐变
        var bgGrad = ctx.createLinearGradient(0, 0, 0, H);
        bgGrad.addColorStop(0, '#1a1a2e');
        bgGrad.addColorStop(0.5, '#16213e');
        bgGrad.addColorStop(1, '#0f3460');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, W, H);

        var y = 50;

        // 标题
        ctx.fillStyle = '#f5c518';
        ctx.font = 'bold 56px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('CWL 战报', W / 2, y + 56);
        y += 80;

        // 赛季
        ctx.fillStyle = '#8899aa';
        ctx.font = '28px sans-serif';
        var seasonText = seasonId ? seasonId.replace('-', '年') + '月赛季' : '赛季';
        ctx.fillText(clanName + ' · ' + seasonText, W / 2, y + 28);
        y += 55;

        self._drawDivider(ctx, W, y, '#f5c518');
        y += 30;

        // MVP
        if (mvp) {
          self._drawMVP(ctx, mvp, W, y);
          y += 160;
        }

        self._drawDivider(ctx, W, y, '#334466');
        y += 20;

        // 最强进攻
        y = self._drawRankSection(ctx, '最强进攻', topAttackers, W, y, '#3498db', function(p) {
          return p.totalStars + '星  摧毁 ' + p.avgDestruction + '%';
        });
        self._drawDivider(ctx, W, y, '#334466');
        y += 20;

        // 最强防守
        y = self._drawRankSection(ctx, '最强防守', topDefenders, W, y, '#e74c3c', function(p) {
          var successRate = p.defenseCount > 0 ? Math.round((p.defenseCount - p.defenseStar3 - p.defenseStar2 - p.defenseStar1) / p.defenseCount * 100) : 0;
          return '被3星 ' + p.defenseStar3 + '次  成功率 ' + successRate + '%';
        });
        self._drawDivider(ctx, W, y, '#334466');
        y += 20;

        // 最稳定
        y = self._drawRankSection(ctx, '最稳定', topStable, W, y, '#27ae60', function(p) {
          return '波动 ' + p.stabilityStdDev.toFixed(1) + '  评分 ' + Math.round(p.stabilityScore);
        });
        self._drawDivider(ctx, W, y, '#334466');
        y += 20;

        // 数据统计
        y = self._drawStatsSection(ctx, stats, W, y);

        // 底部
        ctx.fillStyle = '#556677';
        ctx.font = '22px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('COC 部落助手 · 自动生成', W / 2, H - 30);

        // 导出为临时文件
        setTimeout(function() {
          wx.canvasToTempFilePath({
            canvas: canvas,
            x: 0, y: 0,
            width: W * dpr, height: H * dpr,
            destWidth: W * 2, destHeight: H * 2,
            fileType: 'png', quality: 1,
            success: function(imgRes) { callback(imgRes.tempFilePath); },
            fail: function() { callback(null); }
          });
        }, 200);
      });
  },

  _drawMVP(ctx, mvp, W, y) {
    this._drawRoundedRect(ctx, 30, y, W - 60, 140, 16, '#2a2a4a');
    ctx.fillStyle = '#f5c518';
    ctx.fillRect(30, y, 6, 140);

    ctx.fillStyle = '#f5c518';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('MVP', 52, y + 35);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 42px sans-serif';
    ctx.fillText(mvp.name || '未知', 52, y + 82);

    ctx.fillStyle = '#aabbcc';
    ctx.font = '24px sans-serif';
    ctx.fillText(
      'TH' + (mvp.townHallLevel || '?') + '  ★' + mvp.totalStars + '  摧毁 ' + mvp.avgDestruction + '%  评分 ' + mvp.powerScore,
      52, y + 118
    );
  },

  _drawRankSection(ctx, title, players, W, y, color, infoFn) {
    ctx.fillStyle = color;
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(title, 40, y + 28);
    y += 42;

    var medals = ['1.', '2.', '3.'];
    for (var i = 0; i < Math.min(3, players.length); i++) {
      var p = players[i];
      this._drawRoundedRect(ctx, 40, y, W - 80, 50, 10, '#1e2d45');

      ctx.fillStyle = '#ffffff';
      ctx.font = '24px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(medals[i] + '  ' + p.name, 58, y + 33);

      ctx.fillStyle = '#8899aa';
      ctx.font = '20px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(infoFn(p), W - 58, y + 33);

      y += 58;
    }
    return y;
  },

  _drawStatsSection(ctx, stats, W, y) {
    ctx.fillStyle = '#f5c518';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('数据统计', 40, y + 28);
    y += 48;

    this._drawRoundedRect(ctx, 40, y, W - 80, 100, 14, '#1e2d45');

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 36px sans-serif';
    ctx.fillText((stats.winRate || 0) + '%', W / 4, y + 42);
    ctx.fillStyle = '#8899aa';
    ctx.font = '20px sans-serif';
    ctx.fillText('胜率 ' + (stats.wins || 0) + '/' + (stats.totalWars || 0), W / 4, y + 70);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 36px sans-serif';
    ctx.fillText((stats.threeStarRate || 0) + '%', W * 3 / 4, y + 42);
    ctx.fillStyle = '#8899aa';
    ctx.font = '20px sans-serif';
    ctx.fillText('三星率 ' + (stats.total3Stars || 0) + '/' + (stats.totalAttacks || 0), W * 3 / 4, y + 70);

    ctx.strokeStyle = '#334466';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(W / 2, y + 15);
    ctx.lineTo(W / 2, y + 85);
    ctx.stroke();

    return y + 100;
  },

  _drawDivider(ctx, W, y, color) {
    ctx.strokeStyle = color || '#334466';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(30, y);
    ctx.lineTo(W - 30, y);
    ctx.stroke();
  },

  _drawRoundedRect(ctx, x, y, w, h, r, fill) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
});

// ========== 工具函数 ==========

function formatNumber(value) {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return '0';
  return n.toLocaleString ? n.toLocaleString('en-US') : String(n);
}

function getClanBadgeUrl(clan) {
  if (!clan || !clan.badgeUrls) return '';
  return clan.badgeUrls.large || clan.badgeUrls.medium || clan.badgeUrls.small || '';
}

function formatClanType(type) {
  if (type === 'open') return '开放';
  if (type === 'inviteOnly') return '仅邀请';
  if (type === 'closed') return '关闭';
  return type || '';
}

function formatRole(role) {
  if (role === 'leader') return '首领';
  if (role === 'coLeader') return '副首领';
  if (role === 'admin') return '长老';
  return '成员';
}

function formatWarFrequency(freq) {
  const map = {
    'always': '总是',
    'moreThanOncePerWeek': '每周多次',
    'oncePerWeek': '每周一次',
    'lessThanOncePerWeek': '偶尔',
    'never': '从不'
  };
  return map[freq] || freq || '未设置';
}

const ROLE_ORDER = { leader: 0, coLeader: 1, admin: 2, member: 3 };

const LEAGUE_MAP = {
  'Unranked': '未排名',
  'Bronze League III': '铜杯 III',
  'Bronze League II': '铜杯 II',
  'Bronze League I': '铜杯 I',
  'Silver League III': '银杯 III',
  'Silver League II': '银杯 II',
  'Silver League I': '银杯 I',
  'Gold League III': '金杯 III',
  'Gold League II': '金杯 II',
  'Gold League I': '金杯 I',
  'Crystal League III': '水晶杯 III',
  'Crystal League II': '水晶杯 II',
  'Crystal League I': '水晶杯 I',
  'Master League III': '大师杯 III',
  'Master League II': '大师杯 II',
  'Master League I': '大师杯 I',
  'Champion League III': '冠军杯 III',
  'Champion League II': '冠军杯 II',
  'Champion League I': '冠军杯 I',
  'Titan League III': '泰坦杯 III',
  'Titan League II': '泰坦杯 II',
  'Titan League I': '泰坦杯 I',
  'Legend League': '传奇杯'
};

function formatLeagueName(name) {
  if (!name) return '未排名';
  return LEAGUE_MAP[name] || name;
}

const LOCATION_MAP = {
  'International': '国际',
  'China': '中国',
  'Japan': '日本',
  'South Korea': '韩国',
  'United States': '美国',
  'United Kingdom': '英国',
  'Germany': '德国',
  'France': '法国',
  'Italy': '意大利',
  'Spain': '西班牙',
  'Russia': '俄罗斯',
  'Brazil': '巴西',
  'India': '印度',
  'Canada': '加拿大',
  'Australia': '澳大利亚',
  'Vietnam': '越南',
  'Indonesia': '印度尼西亚',
  'Philippines': '菲律宾',
  'Thailand': '泰国',
  'Malaysia': '马来西亚',
  'Singapore': '新加坡',
  'Taiwan': '中国台湾',
  'Hong Kong': '中国香港',
  'Macau': '中国澳门',
  'Cuba': '古巴',
  'Mexico': '墨西哥',
  'Argentina': '阿根廷',
  'Colombia': '哥伦比亚',
  'Egypt': '埃及',
  'Turkey': '土耳其',
  'Iran': '伊朗',
  'Saudi Arabia': '沙特阿拉伯',
  'United Arab Emirates': '阿联酋'
};

function formatLocationName(name) {
  if (!name) return '';
  return LOCATION_MAP[name] || name;
}

function normalizeClanData(clan) {
  if (!clan) return null;
  return {
    ...clan,
    badgeUrl: getClanBadgeUrl(clan),
    warLeagueNameText: clan.warLeague && clan.warLeague.name ? formatLeagueName(clan.warLeague.name) : '未排名',
    typeText: formatClanType(clan.type),
    warFrequencyText: formatWarFrequency(clan.warFrequency),
    locationName: clan.location && clan.location.name ? formatLocationName(clan.location.name) : '',
    membersText: formatNumber(clan.members || 0),
    pointsText: formatNumber(clan.clanPoints || 0),
    versusPointsText: formatNumber(clan.clanBuilderBasePoints || 0),
    requiredTrophiesText: formatNumber(clan.requiredTrophies || 0),
    warWinsText: formatNumber(clan.warWins || 0),
    capitalHallLevel: clan.clanCapital && clan.clanCapital.capitalHallLevel ? clan.clanCapital.capitalHallLevel : 0,
    capitalPoints: clan.clanCapitalPoints || 0,
    capitalLeagueName: clan.capitalLeague && clan.capitalLeague.name ? formatLeagueName(clan.capitalLeague.name) : '未排名'
  };
}

// 成员头像：优先 leagueTier，其次 league
function getMemberAvatarIcon(member) {
  return iconService.getLeagueTierIcon(member);
}

function normalizeMemberData(member) {
  const avatarIconUrl = getMemberAvatarIcon(member);
  const leagueName = member.league && member.league.name ? formatLeagueName(member.league.name) : '未排名';
  const leagueTierName = member.leagueTier && member.leagueTier.name ? formatLeagueName(member.leagueTier.name) : '';

  return {
    ...member,
    rankNo: 0,
    roleText: formatRole(member.role),
    avatarIconUrl,
    hasLeagueIcon: !!avatarIconUrl,
    leagueNameText: leagueName,
    leagueTierNameText: leagueTierName,
    trophiesText: formatNumber(member.trophies || 0),
    donationsText: formatNumber(member.donations || 0),
    donationsReceivedText: formatNumber(member.donationsReceived || 0)
  };
}

function sortMembers(members) {
  members.sort((a, b) => {
    const r = (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9);
    if (r !== 0) return r;
    return (b.trophies || 0) - (a.trophies || 0);
  });
}
