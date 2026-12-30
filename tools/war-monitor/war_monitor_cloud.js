/**
 * 国服《部落冲突》部落战只读监控脚本 (AutoX.js v7 + Root 模式, 混合图色+OCR, Rhino ES5 兼容)
 *
 * 适用环境：
 *   - MuMu 12 / 游游蜂云手机（竖屏 720x1280 dpi 320，进游戏横屏 1280x720）
 *   - 支持全部三种状态：prep_day（准备日）/ battle_day（战斗日）/ war_ended（已结束）
 *
 * 混合识别策略（兼顾爱玩图色的快与稳 + OCR 的动态文字能力）：
 *   - 图色判定：每个进攻槽位「未使用」黄字检测（实测 used=0px, unused=44~50px）、
 *               每刀星数（0~3 颗亮白/银色星 vs 深灰星，精确采样 x=988/1009/1030）
 *   - OCR 识别：部落名、#标签、倒计时、玩家昵称、摧毁率、总比分
 *
 * 安全边界：
 *   - 纯只读：绝不点击「发起战争！」橙色按钮，不花资源/宝石，遇登录页立刻熔断
 */

// ==================== 1. 可调配置 ====================
var CFG = {
  pkg: "com.tencent.tmgp.supercell.clashofclans",
  act: "com.supercell.titan.tencent.GameAppTencent",

  // 敏感配置从本地 config.local.json 读取（不写死在脚本里，不提交到 Git）
  // 手机端放到 /sdcard/脚本/config.local.json 或 /sdcard/coc_war_debug/config.local.json
  reportUrl: "",
  reportToken: "",
  fallbackClanTag: "", // 可在 config.local.json 配 clanTag，OCR 漏读时兜底
  debugDir: "/sdcard/coc_war_debug/",
  ocrEngine: "gmlkit", // MuMu 12(x86_64转译) 下 paddle 原生库会崩溃；真机 ARM64 云手机可按需改 "paddle"

  // ---- 2026-12-30 MuMu 12 (1280x720) 实测标定坐标 ----
  btnWar: [62, 466],               // 左侧「部落对战」双剑按钮
  loginRewardCloseX: [1015, 162],  // 「登录奖励」弹窗右上角白色 X
  btnViewMap: [639, 641],          // 已结束结算面板绿色「查看地图」（避开右侧「发起战争！」）
  commonCloseXs: [
    [1015, 162],
    [1120, 58],
    [1220, 42]
  ],

  // 结算面板 (war_ended overlay)
  roiEndedBanner: [320, 82, 640, 210],

  // 部落战主页 (war_home)
  roiWarTopBar: [320, 14, 640, 156],
  roiWarOurName: [340, 32, 225, 50],
  roiWarOppName: [715, 32, 225, 50],
  roiWarCountdown: [490, 72, 300, 42],
  roiWarPhase: [490, 104, 300, 50],
  btnWarDetails: [1196, 646],

  // 对战详细信息弹窗 (准备日 2 个 tab；战斗日/已结束 4 个 tab)
  btnTab2OurTeam: [575, 58],       // 2-tab 模式：我方战队
  btnTab4Stats: [398, 66],         // 4-tab 模式：部落对战统计数据
  btnTab4Events: [560, 66],        // 4-tab 模式：对战事件
  btnTab4OurTeam: [722, 66],       // 4-tab 模式：我方战队
  btnTab4OppTeam: [884, 66],       // 4-tab 模式：敌方战队
  btnDetailsCloseX: [1120, 58],
  roiClanInfo: [240, 165, 300, 105],
  roiStatsHeader: [320, 90, 640, 195], // 统计数据页顶部红横幅（比分 + 总摧毁率）

  // 成员列表滑动参数（实测单行高 87px，单次滑动约 3.8 行确保页间重叠不漏人）
  roiListBox: [140, 160, 1000, 525],
  listSwipeFrom: [640, 620],
  listSwipeTo: [640, 280],
  listSwipeMs: 420,
  maxScrollPages: 12,
  rowHeight: 87,

  // 实测进攻槽位图色采样范围
  unusedYellowX0: 850,
  unusedYellowX1: 945,
  unusedYellowMinPx: 12,           // 实测：已进攻=0，未使用=44~50
  starCentersX: [988, 1009, 1030], // 实测 3 颗银白星中心 X
  starHalfW: 8,
  starWhiteMinPx: 4                // 单颗亮星阈值
};

files.ensureDir(CFG.debugDir);

function loadLocalConfig() {
  var cands = [
    files.cwd() + "/config.local.json",
    "/sdcard/脚本/config.local.json",
    CFG.debugDir + "config.local.json"
  ];
  for (var i = 0; i < cands.length; i++) {
    try {
      if (!files.exists(cands[i])) continue;
      var raw = JSON.parse(files.read(cands[i]));
      if (raw && raw.reportUrl) CFG.reportUrl = String(raw.reportUrl).trim();
      if (raw && raw.reportToken) CFG.reportToken = String(raw.reportToken).trim();
      if (raw && raw.clanTag) CFG.fallbackClanTag = String(raw.clanTag).trim();
      if (raw && raw.ocrEngine) CFG.ocrEngine = String(raw.ocrEngine).trim();
      log("已加载本地配置: " + cands[i]);
      return;
    } catch (e) {
      log("读取本地配置失败 (" + cands[i] + "): " + e);
    }
  }
}
loadLocalConfig();

// ==================== 2. Root 底层原语 ====================
function sh(cmd) {
  return shell(cmd, true);
}

function tap(x, y) {
  sh("input tap " + Math.round(x) + " " + Math.round(y));
}

function swipe(x1, y1, x2, y2, ms) {
  sh("input swipe " + Math.round(x1) + " " + Math.round(y1) + " "
    + Math.round(x2) + " " + Math.round(y2) + " " + (ms || 350));
}

function grab(tag) {
  var path = CFG.debugDir + (tag || "_cur") + ".png";
  sh("screencap -p " + path);
  return images.read(path);
}

// ==================== 3. 图色判据（毫秒级、零 OCR 误差） ====================
function isAttackUnused(img, yTop, yBot) {
  var x0 = Math.max(0, CFG.unusedYellowX0);
  var x1 = Math.min(img.getWidth() - 1, CFG.unusedYellowX1);
  var y0 = Math.max(0, Math.round(yTop));
  var y1 = Math.min(img.getHeight() - 1, Math.round(yBot));
  var yel = 0;
  for (var y = y0; y <= y1; y += 2) {
    for (var x = x0; x <= x1; x += 2) {
      var c = img.pixel(x, y);
      if (colors.red(c) > 210 && colors.green(c) > 175 && colors.blue(c) < 95) {
        yel++;
        if (yel >= CFG.unusedYellowMinPx) return true;
      }
    }
  }
  return false;
}

function countAttackStars(img, yTop, yBot) {
  var y0 = Math.max(0, Math.round(yTop));
  var y1 = Math.min(img.getHeight() - 1, Math.round(yBot));
  var earned = 0;
  for (var s = 0; s < CFG.starCentersX.length; s++) {
    var cx = CFG.starCentersX[s];
    var x0 = Math.max(0, cx - CFG.starHalfW);
    var x1 = Math.min(img.getWidth() - 1, cx + CFG.starHalfW);
    var white = 0;
    for (var y = y0; y <= y1; y += 2) {
      for (var x = x0; x <= x1; x += 2) {
        var c = img.pixel(x, y);
        if (colors.red(c) > 215 && colors.green(c) > 215 && colors.blue(c) > 215) {
          white++;
        }
      }
    }
    if (white >= CFG.starWhiteMinPx) earned++;
  }
  return earned;
}

// ==================== 4. OCR 封装（只读动态文字） ====================
function nodeChildCount(node) {
  var kids = node && node.children;
  if (!kids) return 0;
  if (typeof kids.size === "function") return kids.size();
  if (typeof kids.length === "number") return kids.length;
  return 0;
}

function nodeChildAt(node, idx) {
  var kids = node.children;
  return (typeof kids.get === "function") ? kids.get(idx) : kids[idx];
}

function flattenOcrItems(node, ox, oy, out) {
  if (!node) return;
  var count = nodeChildCount(node);
  if (count > 0) {
    // 停在 TextLine 层（子节点无孙节点），避免把词拆成单字
    var hasGrandChild = false;
    for (var i = 0; i < count; i++) {
      if (nodeChildCount(nodeChildAt(node, i)) > 0) {
        hasGrandChild = true;
        break;
      }
    }
    if (hasGrandChild) {
      for (var j = 0; j < count; j++) {
        flattenOcrItems(nodeChildAt(node, j), ox, oy, out);
      }
      return;
    }
  }
  var txt = String(node.text || node.label || "").trim();
  if (!txt) return;
  var b = node.bounds;
  var cx = 0;
  var cy = 0;
  if (b) {
    if (typeof b.centerX === "function") {
      cx = b.centerX();
      cy = b.centerY();
    } else {
      cx = Math.round(((b.left || 0) + (b.right || 0)) / 2);
      cy = Math.round(((b.top || 0) + (b.bottom || 0)) / 2);
    }
  }
  out.push({ text: txt, x: ox + cx, y: oy + cy });
}

function ocrLines(img, region) {
  if (!img) return [];
  var clip = img;
  var ox = 0;
  var oy = 0;
  if (region) {
    ox = Math.max(0, Math.min(region[0], img.getWidth() - 1));
    oy = Math.max(0, Math.min(region[1], img.getHeight() - 1));
    var w = Math.max(1, Math.min(region[2], img.getWidth() - ox));
    var h = Math.max(1, Math.min(region[3], img.getHeight() - oy));
    clip = images.clip(img, ox, oy, w, h);
  }
  try {
    var out = [];
    if (CFG.ocrEngine === "gmlkit" && typeof gmlkit !== "undefined" && gmlkit.ocr) {
      var resG = gmlkit.ocr(clip, "zh");
      if (resG) flattenOcrItems(resG, ox, oy, out);
    } else if (typeof paddle !== "undefined" && paddle.ocr) {
      var items = paddle.ocr(clip);
      if (items) {
        for (var i = 0; i < items.length; i++) flattenOcrItems(items[i], ox, oy, out);
      }
    } else if (typeof gmlkit !== "undefined" && gmlkit.ocr) {
      var res = gmlkit.ocr(clip, "zh");
      if (res) flattenOcrItems(res, ox, oy, out);
    }
    return out;
  } catch (e) {
    log("OCR lines 异常: " + e);
    return [];
  } finally {
    if (clip && clip !== img) clip.recycle();
  }
}

function ocrText(img, region) {
  if (!img) return "";
  var clip = img;
  if (region) {
    var x = Math.max(0, Math.min(region[0], img.getWidth() - 1));
    var y = Math.max(0, Math.min(region[1], img.getHeight() - 1));
    var w = Math.max(1, Math.min(region[2], img.getWidth() - x));
    var h = Math.max(1, Math.min(region[3], img.getHeight() - y));
    clip = images.clip(img, x, y, w, h);
  }
  try {
    if (CFG.ocrEngine === "gmlkit" && typeof gmlkit !== "undefined" && gmlkit.ocr) {
      var resG = gmlkit.ocr(clip, "zh");
      return resG && resG.text ? String(resG.text).trim() : "";
    }
    if (typeof paddle !== "undefined" && paddle.ocrText) {
      var arr = paddle.ocrText(clip);
      return arr ? arr.join(" ").trim() : "";
    }
    if (typeof gmlkit !== "undefined" && gmlkit.ocr) {
      var res = gmlkit.ocr(clip, "zh");
      return res && res.text ? String(res.text).trim() : "";
    }
    return "";
  } catch (e) {
    log("OCR 异常: " + e);
    return "";
  } finally {
    if (clip && clip !== img) clip.recycle();
  }
}

// ==================== 5. 登录熔断与进村状态机 ====================
function isLoginPage(txt) {
  return /QQ登录|微信登录|授权登录|同意并继续|输入密码|验证码|扫码|滑块|安全验证/.test(txt);
}

function enterVillage() {
  sh("am start -n " + CFG.pkg + "/" + CFG.act);
  for (var i = 0; i < 14; i++) {
    sleep(2500);
    var img = grab("_boot");
    if (!img) continue;
    try {
      var txt = ocrText(img);
      log("[进村 " + (i + 1) + "] " + txt.substring(0, 80).replace(/\n/g, " "));
      if (isLoginPage(txt)) {
        return { ok: false, reason: "login_page" };
      }
      if (/登录奖励|立即签到/.test(txt)) {
        log("检测到「登录奖励」弹窗，关闭");
        tap(CFG.loginRewardCloseX[0], CFG.loginRewardCloseX[1]);
        sleep(1200);
        continue;
      }
      if (/重新载入|连接失败|还在吗/.test(txt)) {
        log("检测到断线框，点击重新载入");
        tap(img.getWidth() / 2, img.getHeight() * 0.85);
        sleep(6000);
        continue;
      }
      if (/对战详细信息|准备[日E目田]|战斗[日E目田]|查看地图|战争已经结束/.test(txt)) {
        return { ok: true, alreadyInWar: true };
      }
      if (/建造/.test(txt) && /战斗/.test(txt)) {
        return { ok: true, alreadyInWar: false, villageRemainingSec: parseRemainingSec(txt) };
      }
      if (i >= 4) {
        if (i % 2 === 0) {
          var idx = Math.min(Math.floor((i - 4) / 2), CFG.commonCloseXs.length - 1);
          tap(CFG.commonCloseXs[idx][0], CFG.commonCloseXs[idx][1]);
        } else {
          sh("input keyevent 4");
        }
      }
    } finally {
      img.recycle();
    }
  }
  return { ok: false, reason: "enter_village_timeout" };
}

// ==================== 6. 解析与成员列表混合扫描 ====================
function parseRemainingSec(txt) {
  var sec = 0;
  var s = txt || "";
  var h = s.match(/(\d{1,2})\s*小时/);
  var m = s.match(/(\d{1,2})\s*分/);
  if (h) sec += parseInt(h[1], 10) * 3600;
  if (m) sec += parseInt(m[1], 10) * 60;
  // 部落战倒计时上限 24 小时，超过 25 小时一定是误读（如聊天角标 100 混入）
  if (sec <= 0 || sec > 25 * 3600) return null;
  return sec;
}

function parsePhase(txt) {
  var s = txt || "";
  if (/准备[日E目田]/.test(s)) return "prep_day";
  if (/战斗[日E目田]/.test(s)) return "battle_day";
  if (/战争已经结束|战争结束|已结束|查看地图|发起战争|对战结果/.test(s)) return "war_ended";
  return "unknown";
}

function parseClanTag(txt) {
  var m = String(txt || "").replace(/[Oo]/g, "0").match(/#[0-9A-Z]{5,12}/);
  return m ? m[0] : "";
}

function parseScoreAndDestruction(txt) {
  var s = String(txt || "");
  var score = s.match(/(\d+)\s*[-–—]\s*(\d+)/);
  var pcts = s.match(/\d+(?:\.\d+)?%/g) || [];
  return {
    our_stars: score ? parseInt(score[1], 10) : null,
    opp_stars: score ? parseInt(score[2], 10) : null,
    our_destruction: pcts.length >= 1 ? parseFloat(pcts[0]) : null,
    opp_destruction: pcts.length >= 2 ? parseFloat(pcts[1]) : null
  };
}

/**
 * 纯几何找行中心：在「第1次进攻/第2次进攻」分隔线 x=700 处扫暗线（实测严格间隔 87px），
 * 1ms 找到整屏所有完整成员行，彻底消除整屏 OCR 漏序号的问题。
 */
function findRowCenters(img) {
  var lines = [];
  var h = Math.min(675, img.getHeight() - 1);
  for (var y = 175; y <= h; y++) {
    var c = img.pixel(700, y);
    var lum = 0.299 * colors.red(c) + 0.587 * colors.green(c) + 0.114 * colors.blue(c);
    if (lum < 155) {
      if (lines.length === 0 || y - lines[lines.length - 1] > 4) {
        lines.push(y);
      }
    }
  }
  // 相邻行距应在 78~96px 之间；过滤掉外框粗分隔线（距下一条仅 ~42px 的保留内线）
  var centers = [];
  for (var i = 0; i < lines.length; i++) {
    var yCur = lines[i];
    if (yCur - CFG.rowHeight / 2 < 162 || yCur + CFG.rowHeight / 2 > 690) continue;
    // 内部分隔线两侧都是浅灰背景（y-20 和 y+20 亮度 > 180），外框粗线则不是
    var cUp = img.pixel(700, Math.max(0, yCur - 18));
    var cDn = img.pixel(700, Math.min(img.getHeight() - 1, yCur + 18));
    var lUp = 0.299 * colors.red(cUp) + 0.587 * colors.green(cUp) + 0.114 * colors.blue(cUp);
    var lDn = 0.299 * colors.red(cDn) + 0.587 * colors.green(cDn) + 0.114 * colors.blue(cDn);
    if (lUp > 180 && lDn > 180) {
      if (centers.length === 0 || yCur - centers[centers.length - 1] > 65) {
        centers.push(yCur);
      }
    }
  }
  return centers;
}

function scrapeOurMembers() {
  var members = {};
  var seenNames = {};

  for (var page = 0; page < CFG.maxScrollPages; page++) {
    swipe(CFG.listSwipeFrom[0], CFG.listSwipeFrom[1], CFG.listSwipeTo[0], CFG.listSwipeTo[1], CFG.listSwipeMs);
    sleep(1100);

    var img = grab("_list_" + page);
    if (!img) continue;
    try {
      var centers = findRowCenters(img);
      var newCount = 0;
      for (var i = 0; i < centers.length; i++) {
        var cy = centers[i];
        var rowTop = Math.round(cy - CFG.rowHeight / 2);
        var rowBot = Math.round(cy + CFG.rowHeight / 2);

        // 先用极速 OCR 读昵称与序号
        var posRaw = ocrText(img, [148, rowTop + 16, 62, 54]);
        var pm = posRaw.match(/(\d{1,2})/);
        var posNum = pm ? parseInt(pm[1], 10) : null;
        if (posNum && (posNum < 1 || posNum > 50)) posNum = null;

        var nameRaw = ocrText(img, [265, rowTop + 6, 275, 42]).replace(/\n/g, " ").trim();
        var key = posNum ? ("p_" + posNum) : (nameRaw ? ("n_" + nameRaw) : "");
        if (!key || members[key] || (nameRaw && seenNames[nameRaw])) continue;

        // 图色判定 2 个进攻槽位（实测 used=0px, unused=44~50px，零 OCR 误判）
        var unused1 = isAttackUnused(img, rowTop + 4, cy - 2);
        var unused2 = isAttackUnused(img, cy + 2, rowBot - 4);
        var stars1 = unused1 ? null : countAttackStars(img, rowTop + 4, cy - 2);
        var stars2 = unused2 ? null : countAttackStars(img, cy + 2, rowBot - 4);

        members[key] = {
          pos: posNum,
          name: nameRaw,
          attacks_left: (unused1 ? 1 : 0) + (unused2 ? 1 : 0),
          atk1_stars: stars1,
          atk2_stars: stars2,
          total_stars: (stars1 || 0) + (stars2 || 0)
        };
        if (nameRaw) seenNames[nameRaw] = true;
        newCount++;
      }

      log("第 " + (page + 1) + " 页几何检出 " + centers.length + " 行，新增成员: " + newCount);
      if (page >= 1 && newCount === 0) break;
    } finally {
      img.recycle();
    }
  }

  var keys = Object.keys(members);
  var list = [];
  for (var k = 0; k < keys.length; k++) list.push(members[keys[k]]);
  list.sort(function (a, b) {
    if (a.pos !== null && b.pos !== null) return a.pos - b.pos;
    if (a.pos !== null) return -1;
    if (b.pos !== null) return 1;
    return 0;
  });
  return list;
}

// ==================== 7. 上报与收尾 ====================
function report(payload) {
  var body = { action: "reportSnapshot", token: CFG.reportToken };
  for (var k in payload) {
    if (Object.prototype.hasOwnProperty.call(payload, k)) body[k] = payload[k];
  }
  var json = JSON.stringify(body, null, 2);
  log("上报数据:\n" + json);
  if (!CFG.reportUrl) {
    files.write(CFG.debugDir + "last_report.json", json);
    return;
  }
  try {
    var r = http.postJson(CFG.reportUrl, body, { timeout: 10000 });
    log("上报返回: " + r.statusCode + " " + r.body.string());
  } catch (e) {
    log("上报失败: " + e);
  }
}

function stopGame() {
  sh("am force-stop " + CFG.pkg);
  sleep(800);
  var pid = String(sh("pidof " + CFG.pkg).result || "").trim();
  log("收尾强杀完成，pid=" + (pid || "无"));
}

// ==================== 8. 主流程（单次执行） ====================
function main() {
  try {
    log("=== 开始部落战监控 (混合图色+OCR) ===");
    var entered = enterVillage();
    if (!entered.ok) {
      report({ captured_at: Date.now(), alert: entered.reason });
      return;
    }

    if (!entered.alreadyInWar) {
      tap(CFG.btnWar[0], CFG.btnWar[1]);
      sleep(3000);
    }

    var warImg = grab("last_war_home");
    if (!warImg) return;
    var ourName = "", oppName = "", phase = "unknown", remainingSec = null, summary = {};
    try {
      var homeTxt = ocrText(warImg);
      phase = parsePhase(homeTxt);

      // 若是「已结束」结算弹窗，先读结算比分，再点绿色「查看地图」（绝不点「发起战争！」）
      if (/查看地图/.test(homeTxt)) {
        phase = "war_ended";
        var bannerTxt = ocrText(warImg, CFG.roiEndedBanner);
        summary = parseScoreAndDestruction(bannerTxt);
        log("检测到结算面板，比分=" + summary.our_stars + "-" + summary.opp_stars + "，点击查看地图");
        tap(CFG.btnViewMap[0], CFG.btnViewMap[1]);
        sleep(2000);
      } else {
        var topRaw = ocrText(warImg, CFG.roiWarTopBar);
        ourName = ocrText(warImg, CFG.roiWarOurName);
        oppName = ocrText(warImg, CFG.roiWarOppName);
        remainingSec = parseRemainingSec(topRaw) || entered.villageRemainingSec || null;
      }
      log("主页状态: phase=" + phase + " | 我方=" + ourName + " | 敌方=" + oppName + " | 倒计时秒=" + remainingSec);
    } finally {
      warImg.recycle();
    }

    // 打开「对战详细信息」
    tap(CFG.btnWarDetails[0], CFG.btnWarDetails[1]);
    sleep(2000);

    var clanTag = "";
    var isFourTabs = false;
    var detImg = grab("last_war_details");
    if (detImg) {
      try {
        var detTxt = ocrText(detImg, [150, 20, 980, 95]);
        isFourTabs = /统计数据|对战事件/.test(detTxt);
        log("详细信息面板模式: " + (isFourTabs ? "4标签(战斗日/已结束)" : "2标签(准备日)"));
        if (isFourTabs) {
          var statsBanner = ocrText(detImg, CFG.roiStatsHeader);
          var parsed = parseScoreAndDestruction(statsBanner);
          if (parsed.our_stars !== null) summary = parsed;
          // 切到第 3 个 tab「我方战队」
          tap(CFG.btnTab4OurTeam[0], CFG.btnTab4OurTeam[1]);
          sleep(1500);
          var ourTabImg = grab("_our_tab");
          if (ourTabImg) {
            try { clanTag = parseClanTag(ocrText(ourTabImg, CFG.roiClanInfo)); }
            finally { ourTabImg.recycle(); }
          }
        } else {
          clanTag = parseClanTag(ocrText(detImg, CFG.roiClanInfo));
        }
        if (!clanTag && CFG.fallbackClanTag) clanTag = CFG.fallbackClanTag;
      } finally {
        detImg.recycle();
      }
    }

    var members = scrapeOurMembers();
    var notAttacked = [];
    for (var i = 0; i < members.length; i++) {
      if (members[i].attacks_left > 0) notAttacked.push(members[i]);
    }

    report({
      captured_at: Date.now(),
      clan_tag: clanTag,
      our_clan: ourName,
      opp_clan: oppName,
      phase: phase,
      remaining_sec: remainingSec,
      summary: summary,
      member_count: members.length,
      not_attacked_count: notAttacked.length,
      not_attacked: notAttacked,
      members: members
    });
  } finally {
    stopGame();
  }
}

main();
