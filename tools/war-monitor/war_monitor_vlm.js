/**
 * 国服《部落冲突》部落战超轻量截图上报脚本 (VLM 服务端识图版)
 *
 * 优化点（基于 2026-12-30 MuMu 12 实测）：
 *   1. 纯图色进村判据：检测左下「战斗」+ 右下「建造」两块亮黄按钮（<1ms、零 OCR、兼容 mini 版）
 *   2. 裁剪掉弹窗外无用背景：list 图仅裁 [140,155,1000,540]、stats 图仅裁 [240,80,800,220]
 *      单张体积从 ~311KB 降到 ~55~75KB，整批 POST < 600KB，不会触发 Nginx/HTTP2 体积重置
 *   3. 密钥只读本地 config.local.json（不入库、不写死在脚本里）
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
  btnViewMap: [639, 641],          // 已结束结算面板绿色「查看地图」
  btnWarDetails: [1196, 646],      // 右下角「对战详细信息」
  btnTab4OurTeam: [722, 66],       // 4-tab 模式第 3 个 tab「我方战队」
  listSwipeFrom: [640, 620],
  listSwipeTo: [640, 280],
  listSwipeMs: 420,
  maxListPages: 4,                 // 4 页 × 5 行（含重叠）≈ 覆盖 20v20，控包体 < 220KB 稳过 AutoX OkHttp
  jpgQuality: 52,

  // 裁剪区域 [x, y, w, h]（去掉背景，既省流量又提高大模型识别精度）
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
        // 启动初期仍为竖屏 (720x1280)，等待游戏切到横屏 (1280x720) 后再测按钮颜色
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
        // 轮流尝试关闭常见进村弹窗（欢迎回家红X / 登录奖励白X / 通用红X / BACK）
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
    return false;
  }
  var jsonStr = JSON.stringify(body);
  log("上传包体大小: " + Math.round(jsonStr.length / 1024) + " KB");
  try {
    var r = http.postJson(CFG.reportUrl, body, {
      timeout: 180000,
      headers: { "Connection": "close" }
    });
    log("服务端返回: " + r.statusCode + " " + r.body.string());
    return r.statusCode === 200;
  } catch (e) {
    log("上传失败: " + e);
    return false;
  }
}

function stopGame() {
  sh("am force-stop " + CFG.pkg);
  sleep(800);
  var pid = String(sh("pidof " + CFG.pkg).result || "").trim();
  log("收尾强杀完成，pid=" + (pid || "无"));
}

function main() {
  try {
    log("=== 开始部落战 VLM 轻量截图上报 ===");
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

    var homeRaw = grabRaw("vlm_home");
    var homeB64 = toJpgBase64(homeRaw, CFG.cropHome, "vlm_home_crop");
    if (homeRaw) homeRaw.recycle();

    // 打开「对战详细信息」
    tap(CFG.btnWarDetails[0], CFG.btnWarDetails[1]);
    sleep(2000);
    var statsRaw = grabRaw("vlm_stats");
    var statsB64 = toJpgBase64(statsRaw, CFG.cropStats, "vlm_stats_crop");
    if (statsRaw) statsRaw.recycle();

    // 切到「我方战队」tab，抓部落标签 + 逐页裁剪列表图
    tap(CFG.btnTab4OurTeam[0], CFG.btnTab4OurTeam[1]);
    sleep(1500);
    var clanRaw = grabRaw("vlm_clan");
    var clanB64 = toJpgBase64(clanRaw, CFG.cropClan, "vlm_clan_crop");
    if (clanRaw) clanRaw.recycle();

    var listImages = [];
    for (var p = 0; p < CFG.maxListPages; p++) {
      swipe(CFG.listSwipeFrom[0], CFG.listSwipeFrom[1], CFG.listSwipeTo[0], CFG.listSwipeTo[1], CFG.listSwipeMs);
      sleep(1100);
      var lRaw = grabRaw("vlm_list_" + p);
      var lB64 = toJpgBase64(lRaw, CFG.cropList, "vlm_list_crop_" + p);
      if (lRaw) lRaw.recycle();
      if (lB64) listImages.push(lB64);
    }

    // 截图已全部拿齐，立刻强杀游戏释放云手机内存；脚本继续等服务端返回后再退出
    stopGame();

    log("截图完成：listImages=" + listImages.length + " 张，开始上传服务端调智谱 glm-4v-flash...");
    postJson({
      action: "parseImages",
      token: CFG.reportToken,
      clan_tag: CFG.fallbackClanTag,
      captured_at: Date.now(),
      homeImage: homeB64,
      statsImage: statsB64,
      clanImage: clanB64,
      listImages: listImages
    });
  } finally {
    stopGame();
  }
}

main();
