/**
 * 国服《部落冲突》部落战超轻量截图上报脚本 (VLM 自动判底 + 分批上传版)
 *
 * 特点：
 *   1. 兼容 AutoX.js v7 与 mini 版（零本地 OCR 依赖）
 *   2. 纯图色进村检测（左下「战斗」+ 右下「建造」亮黄按钮，自动处理竖屏启动与常见弹窗）
 *   3. 自动翻页判底（比较相邻两页列表采样像素相似度 >= 95% 即停，通吃 5v5~50v50）
 *   4. 截图拿齐立刻强杀游戏释放内存，再按每批 2~3 张高清裁剪图分批上传合并到同一条快照
 *   5. 密钥只读本地 config.local.json（不入库、不写死在脚本里）
 */

var CFG = {
  pkg: "com.tencent.tmgp.supercell.clashofclans",
  act: "com.supercell.titan.tencent.GameAppTencent",

  reportUrl: "",
  reportToken: "",
  fallbackClanTag: "",
  debugDir: "/sdcard/coc_war_debug/",

  // ---- 2026-12-30 MuMu 12 / 游游蜂云手机 (1280x720) 实测坐标 ----
  btnWar: [62, 466],               // 左侧「部落对战」双剑按钮
  loginRewardCloseX: [1015, 162],  // 「登录奖励」弹窗白色 X
  welcomeCloseX: [1062, 118],      // 「欢迎回家，首领！」弹窗红色 X
  closeCycle: [
    [1062, 118],
    [1015, 162],
    [1120, 58],
    "BACK"
  ],
  btnViewMap: [639, 641],          // 已结束结算面板绿色「查看地图」（绝不点右侧「发起战争！」）
  btnWarDetails: [1196, 646],      // 右下角「对战详细信息」
  btnTab2OurTeam: [575, 58],       // 2-tab 模式（准备日）：我方战队
  btnTab2OppTeam: [730, 58],       // 2-tab 模式（准备日）：敌方战队
  btnTab4OurTeam: [722, 66],       // 4-tab 模式（战斗日/已结束）：我方战队
  btnTab4OppTeam: [884, 66],       // 4-tab 模式（战斗日/已结束）：敌方战队

  listSwipeFrom: [640, 620],
  listSwipeTo: [640, 310],         // 每次上滑 ~310px（约 3.5 行，至少留 ~1.5 行重叠防漏人）
  listSwipeMs: 420,
  maxListPages: 16,                // 安全上限 16 页（足以覆盖 50v50）
  batchSize: 2,                    // 每批 2 张列表图，贴合智谱免费版并发上限，零 429 丢页
  jpgQuality: 60,                  // 保持文字清晰度

  cropStats: [240, 80, 800, 220],  // 顶部红横幅（比分 + 总摧毁率）
  cropClan: [180, 150, 420, 160],  // 我方部落名 + #标签
  cropList: [140, 155, 1000, 540], // 成员列表区域
  cropHome: [310, 12, 660, 160]    // 主页顶部比分/阶段/倒计时条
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
      log("已加载本地配置: " + cands[i]);
      return;
    } catch (e) {
      log("读取配置失败: " + e);
    }
  }
}
loadLocalConfig();

function sh(cmd) { return shell(cmd, true); }
function tap(x, y) { sh("input tap " + Math.round(x) + " " + Math.round(y)); }
function swipe(x1, y1, x2, y2, ms) {
  sh("input swipe " + Math.round(x1) + " " + Math.round(y1) + " "
    + Math.round(x2) + " " + Math.round(y2) + " " + (ms || 380));
}

function grabRaw(tag) {
  var png = CFG.debugDir + (tag || "_tmp") + ".png";
  sh("screencap -p " + png);
  return images.read(png);
}

function toJpgBase64(img, region, saveName) {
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
    if (saveName) images.save(clip, CFG.debugDir + saveName + ".jpg", "jpg", CFG.jpgQuality);
    return images.toBase64(clip, "jpg", CFG.jpgQuality);
  } finally {
    if (clip && clip !== img) clip.recycle();
  }
}

// 采样列表中间区域像素签名，用于判断翻页后是否已经滑到底部（<1ms）
function sampleListSignature(img) {
  var sig = [];
  if (!img) return sig;
  for (var y = 200; y <= 640; y += 22) {
    for (var x = 200; x <= 1060; x += 40) {
      var c = img.pixel(x, y);
      sig.push(colors.red(c), colors.green(c), colors.blue(c));
    }
  }
  return sig;
}

function isSameSignature(a, b) {
  if (!a || !b || a.length === 0 || a.length !== b.length) return false;
  var same = 0;
  var pixels = a.length / 3;
  for (var i = 0; i < a.length; i += 3) {
    if (Math.abs(a[i] - b[i]) <= 12 &&
        Math.abs(a[i + 1] - b[i + 1]) <= 12 &&
        Math.abs(a[i + 2] - b[i + 2]) <= 12) {
      same++;
    }
  }
  return (same / pixels) >= 0.95;
}

// 纯图色判据：左下「战斗」+ 右下「建造」均为亮黄按钮（无需 OCR）
function isYellowBtn(img, x0, y0, x1, y1) {
  var hit = 0;
  for (var y = y0; y <= y1; y += 6) {
    for (var x = x0; x <= x1; x += 6) {
      var c = img.pixel(x, y);
      if (colors.red(c) > 220 && colors.green(c) > 170 && colors.blue(c) < 90) {
        hit++;
        if (hit >= 8) return true;
      }
    }
  }
  return false;
}

function waitUntilVillage(maxSec) {
  var deadline = Date.now() + (maxSec || 55) * 1000;
  var tries = 0;
  while (Date.now() < deadline) {
    tries++;
    var img = grabRaw("_boot");
    if (img) {
      try {
        if (img.getWidth() <= img.getHeight()) {
          sleep(2000);
          continue;
        }
        var inBattleBtn = isYellowBtn(img, 20, 580, 145, 700);
        var inBuildBtn = isYellowBtn(img, 1130, 580, 1260, 700);
        if (inBattleBtn && inBuildBtn) {
          log("第 " + tries + " 次检测：已进入村庄！");
          return true;
        }
        if (tries >= 5) {
          var act = CFG.closeCycle[(tries - 5) % CFG.closeCycle.length];
          if (act === "BACK") sh("input keyevent 4");
          else tap(act[0], act[1]);
          sleep(900);
        }
      } finally {
        img.recycle();
      }
    }
    sleep(2500);
  }
  return false;
}

function postJson(body) {
  if (!CFG.reportUrl || !CFG.reportToken) {
    log("未配置 reportUrl / reportToken，跳过上传");
    return null;
  }
  var jsonStr = JSON.stringify(body);
  log("上传包体大小: " + Math.round(jsonStr.length / 1024) + " KB");
  try {
    var r = http.postJson(CFG.reportUrl, body, {
      timeout: 180000,
      headers: { "Connection": "close" }
    });
    var text = r.body.string();
    log("服务端返回: " + r.statusCode + " " + text);
    if (r.statusCode === 200) {
      try { return JSON.parse(text); } catch (e) { return { ok: true }; }
    }
    return null;
  } catch (e) {
    log("上传失败: " + e);
    return null;
  }
}

function stopGame() {
  sh("am force-stop " + CFG.pkg);
  sleep(800);
  var pid = String(sh("pidof " + CFG.pkg).result || "").trim();
  log("收尾强杀完成，pid=" + (pid || "无"));
}

function captureTeamList(sideTag) {
  var listImages = [];
  var prevSig = null;

  // 先抓第 0 页（未滑动前的初始屏底部就包含 1 号位，防止敌方部落简介较短时第一滑把 1 号滑出顶部！）
  var initRaw = grabRaw("vlm_" + sideTag + "_init");
  if (initRaw) {
    var initB64 = toJpgBase64(initRaw, [140, 480, 1000, 215], "vlm_" + sideTag + "_crop_init");
    initRaw.recycle();
    if (initB64) listImages.push(initB64);
  }

  for (var p = 0; p < CFG.maxListPages; p++) {
    swipe(CFG.listSwipeFrom[0], CFG.listSwipeFrom[1], CFG.listSwipeTo[0], CFG.listSwipeTo[1], CFG.listSwipeMs);
    sleep(1100);
    var lRaw = grabRaw("vlm_" + sideTag + "_" + p);
    if (!lRaw) continue;
    var curSig = sampleListSignature(lRaw);
    if (prevSig && isSameSignature(prevSig, curSig)) {
      log("[" + sideTag + "] 第 " + (p + 1) + " 页已滑到底部，停止翻页");
      lRaw.recycle();
      break;
    }
    prevSig = curSig;
    var lB64 = toJpgBase64(lRaw, CFG.cropList, "vlm_" + sideTag + "_crop_" + p);
    lRaw.recycle();
    if (lB64) listImages.push(lB64);
  }
  return listImages;
}

// 区分准备日（2-tab）与战斗日/已结束（4-tab）：4-tab 初始选中第 1 个 tab，(398,66) 为浅米白且下方横幅为暗红
function detectIsFourTabs(img) {
  if (!img) return true;
  var cTab1 = img.pixel(398, 66);
  var lumTab1 = 0.299 * colors.red(cTab1) + 0.587 * colors.green(cTab1) + 0.114 * colors.blue(cTab1);
  return lumTab1 > 200;
}

function main() {
  try {
    log("=== 开始部落战 VLM 全量采集 (自动识别 2-tab/4-tab + 敌我双方) ===");
    sh("am start -n " + CFG.pkg + "/" + CFG.act);

    var ok = waitUntilVillage(55);
    if (!ok) {
      log("等待进村超时");
      postJson({ action: "reportSnapshot", token: CFG.reportToken, captured_at: Date.now(), alert: "enter_village_timeout" });
      return;
    }

    sleep(1000);
    tap(CFG.btnWar[0], CFG.btnWar[1]);
    sleep(3000);

    var homeCapturedAt = Date.now();
    var homeRaw = grabRaw("vlm_home");
    var homeB64 = toJpgBase64(homeRaw, CFG.cropHome, "vlm_home_crop");
    if (homeRaw) homeRaw.recycle();

    // 打开「对战详细信息」，纯图色判断是准备日（2-tab）还是战斗日/已结束（4-tab）
    tap(CFG.btnWarDetails[0], CFG.btnWarDetails[1]);
    sleep(2000);
    var detRaw = grabRaw("vlm_stats");
    var isFourTabs = detectIsFourTabs(detRaw);
    log("详细信息面板模式: " + (isFourTabs ? "4-tab(战斗日/已结束)" : "2-tab(准备日)"));
    var statsB64 = isFourTabs ? toJpgBase64(detRaw, CFG.cropStats, "vlm_stats_crop") : "";
    var clanB64 = !isFourTabs ? toJpgBase64(detRaw, CFG.cropClan, "vlm_clan_crop") : "";
    if (detRaw) detRaw.recycle();

    // 切到「我方战队」→ 准备日已在我方战队无需再点；战斗日点 4-tab 第 3 项
    if (isFourTabs) {
      tap(CFG.btnTab4OurTeam[0], CFG.btnTab4OurTeam[1]);
      sleep(1500);
      var clanRaw = grabRaw("vlm_clan");
      clanB64 = toJpgBase64(clanRaw, CFG.cropClan, "vlm_clan_crop");
      if (clanRaw) clanRaw.recycle();
    }
    var ourImages = captureTeamList("our");

    // 切到「敌方战队」→ 准备日点 (730,58)，战斗日点 (884,66)
    var oppBtn = isFourTabs ? CFG.btnTab4OppTeam : CFG.btnTab2OppTeam;
    tap(oppBtn[0], oppBtn[1]);
    sleep(1500);
    var enemyImages = captureTeamList("enemy");

    // 所有截图拿齐，立刻强杀游戏释放云手机内存；脚本继续分批上传直到全部完成
    stopGame();
    log("截图完成：我方 " + ourImages.length + " 页，敌方 " + enemyImages.length + " 页，开始分批上传服务端...");

    var hasMoreBatches = (ourImages.length > 2) || (enemyImages.length > 0);
    // 第 1 批：主页 + 统计 + 部落标签 + 我方前 2 页列表（还有后续批次时标记 complete: false，小程序先不渲染半成品）
    var firstRes = postJson({
      action: "parseImages",
      token: CFG.reportToken,
      side: "our",
      finalize: !hasMoreBatches,
      clan_tag: CFG.fallbackClanTag,
      captured_at: homeCapturedAt,
      homeImage: homeB64,
      statsImage: statsB64,
      clanImage: clanB64,
      listImages: ourImages.slice(0, 2)
    });

    if (!firstRes || !firstRes.id) {
      log("首批上传失败，中止后续批次");
      return;
    }

    var snapshotId = firstRes.id;
    var clanTag = firstRes.clanTag || CFG.fallbackClanTag;

    // 我方后续批次
    for (var i = 2; i < ourImages.length; i += CFG.batchSize) {
      var ourBatch = ourImages.slice(i, i + CFG.batchSize);
      var isLastOur = (i + CFG.batchSize >= ourImages.length) && (enemyImages.length === 0);
      log("上传我方追加批次 [" + (i + 1) + "~" + (i + ourBatch.length) + "] / " + ourImages.length);
      postJson({
        action: "parseImages",
        token: CFG.reportToken,
        snapshotId: snapshotId,
        side: "our",
        finalize: isLastOur,
        clan_tag: clanTag,
        listImages: ourBatch
      });
    }

    // 敌方全部批次（仅最后一批 finalize: true，届时小程序才切换到这条完整快照）
    for (var j = 0; j < enemyImages.length; j += CFG.batchSize) {
      var enemyBatch = enemyImages.slice(j, j + CFG.batchSize);
      var isLastEnemy = (j + CFG.batchSize >= enemyImages.length);
      log("上传敌方批次 [" + (j + 1) + "~" + (j + enemyBatch.length) + "] / " + enemyImages.length + (isLastEnemy ? " [FINAL]" : ""));
      postJson({
        action: "parseImages",
        token: CFG.reportToken,
        snapshotId: snapshotId,
        side: "enemy",
        finalize: isLastEnemy,
        clan_tag: clanTag,
        listImages: enemyBatch
      });
    }

    log("✓ 敌我双方全部批次上传与合并完成，snapshotId=" + snapshotId);
  } finally {
    stopGame();
  }
}

main();
