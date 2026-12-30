/**
 * 国服《部落冲突》部落战超轻量截图上报脚本 (VLM 服务端识图版)
 *
 * 特点：
 *   - 兼容 AutoX.js v7 与 mini 版（不强依赖本地 OCR，体积小、不崩溃）
 *   - 云手机只负责：进村 → 进部落战 → 截压缩图(JPG) → POST 给服务器 parseImages
 *   - 服务器调用智谱 glm-4v-flash（永久免费）统一解析并入库，小程序实时显示
 *   - 密钥只放在本地 config.local.json（不入库、不写死在脚本里）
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
  btnViewMap: [639, 641],          // 已结束结算面板绿色「查看地图」（绝不点右侧「发起战争！」）
  btnWarDetails: [1196, 646],      // 右下角「对战详细信息」
  btnTab4OurTeam: [722, 66],       // 4-tab 模式第 3 个 tab「我方战队」
  listSwipeFrom: [640, 620],
  listSwipeTo: [640, 280],
  listSwipeMs: 420,
  maxListPages: 8,                 // 最多上传 8 张列表页（覆盖 30v30~40v40）
  jpgQuality: 78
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

function grabJpgBase64(tag) {
  var png = CFG.debugDir + (tag || "_tmp") + ".png";
  var jpg = CFG.debugDir + (tag || "_tmp") + ".jpg";
  sh("screencap -p " + png);
  var img = images.read(png);
  if (!img) return "";
  try {
    images.save(img, jpg, "jpg", CFG.jpgQuality);
    return images.toBase64(img, "jpg", CFG.jpgQuality);
  } finally {
    img.recycle();
  }
}

function postJson(body) {
  if (!CFG.reportUrl || !CFG.reportToken) {
    log("未配置 reportUrl / reportToken，跳过上传");
    return;
  }
  try {
    var r = http.postJson(CFG.reportUrl, body, { timeout: 60000 });
    log("服务端返回: " + r.statusCode + " " + r.body.string());
  } catch (e) {
    log("上传失败: " + e);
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
    // 等待冷启动与加载完成（约 22 秒）
    sleep(22000);
    // 若出现登录奖励弹窗，尝试点关闭 X（空白处安全）
    tap(CFG.loginRewardCloseX[0], CFG.loginRewardCloseX[1]);
    sleep(1500);

    // 点击左侧「部落对战」
    tap(CFG.btnWar[0], CFG.btnWar[1]);
    sleep(3000);

    var homeB64 = grabJpgBase64("vlm_home");
    if (!homeB64) {
      postJson({ action: "reportSnapshot", token: CFG.reportToken, captured_at: Date.now(), alert: "capture_failed" });
      return;
    }

    // 若是已结束结算面板，先点绿色「查看地图」再进详情
    // （避免误点右侧「发起战争！」）
    tap(CFG.btnWarDetails[0], CFG.btnWarDetails[1]);
    sleep(2000);
    var statsB64 = grabJpgBase64("vlm_stats");

    // 切到「我方战队」tab，抓部落标签页 + 逐页列表图
    tap(CFG.btnTab4OurTeam[0], CFG.btnTab4OurTeam[1]);
    sleep(1500);
    var clanB64 = grabJpgBase64("vlm_clan");

    var listImages = [];
    for (var p = 0; p < CFG.maxListPages; p++) {
      swipe(CFG.listSwipeFrom[0], CFG.listSwipeFrom[1], CFG.listSwipeTo[0], CFG.listSwipeTo[1], CFG.listSwipeMs);
      sleep(1100);
      var pageB64 = grabJpgBase64("vlm_list_" + p);
      if (pageB64) listImages.push(pageB64);
    }

    log("截图完成：listImages=" + listImages.length + " 张，开始上传服务端调智谱 glm-4v-flash 解析...");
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
