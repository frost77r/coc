/**
 * 国服《部落冲突》部落战纯只读内存极速监控脚本 (AutoX.js v7 / mini + Root)
 *
 * 特点：
 *   1. 零 OCR、零视觉大模型、零翻页：进游戏点一下「部落对战」后，用自带 war_mem.dex 本机直读内存秒出全量 JSON
 *   2. 100% 精准：原样保留生僻字与特殊符号，自动拿到大本营等级（TH）、双方部落等级、所有玩家真实标签、精确到秒的绝对时间戳与每刀进攻明细
 *   3. 跨架构通用：war_mem.dex 通过系统内置 app_process 运行，同时支持 ARM64 云手机（游游蜂等）与 x86_64 模拟器（MuMu 12）
 *   4. 密钥只读本地 config.local.json（与 war_monitor_vlm.js 共用同一份配置）
 *   5. 纯只读安全边界：绝不写入游戏内存、绝不点击「发起战争！」、采集完毕立刻强杀游戏释放云手机内存
 *
 * 部署文件（放在同一个脚本目录，如 /sdcard/脚本/）：
 *   - war_monitor_mem.js
 *   - war_mem.dex
 *   - config.local.json
 */

var CFG = {
  pkg: "com.tencent.tmgp.supercell.clashofclans",
  act: "com.supercell.titan.tencent.GameAppTencent",

  reportUrl: "",
  reportToken: "",
  fallbackClanTag: "",
  debugDir: "/sdcard/coc_war_debug/",
  dexTmpPath: "/data/local/tmp/war_mem.dex",

  // ---- 1280x720 (竖屏 720x1280 dpi 320) 坐标 ----
  btnWar: [62, 466],
  closeCycle: [
    [1062, 118],  // 「欢迎回家，首领！」红 X
    [1015, 162],  // 「登录奖励」白 X
    [1120, 58],   // 通用右上角红 X
    "BACK"
  ]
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

function findDexPath() {
  var cands = [
    files.cwd() + "/war_mem.dex",
    "/sdcard/脚本/war_mem.dex",
    CFG.debugDir + "war_mem.dex",
    CFG.dexTmpPath
  ];
  for (var i = 0; i < cands.length; i++) {
    if (files.exists(cands[i])) return cands[i];
  }
  return "";
}

function stageDex() {
  var src = findDexPath();
  if (!src) return "";
  if (src !== CFG.dexTmpPath) {
    sh("cp '" + src + "' " + CFG.dexTmpPath + " && chmod 444 " + CFG.dexTmpPath);
  } else {
    sh("chmod 444 " + CFG.dexTmpPath);
  }
  return CFG.dexTmpPath;
}

function grabRaw(tag) {
  var png = CFG.debugDir + (tag || "_tmp") + ".png";
  sh("screencap -p " + png);
  return images.read(png);
}

// 纯图色判据：左下「战斗」+ 右下「建造」均为亮黄按钮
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
    var img = grabRaw("_mem_boot");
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

function getGamePid() {
  var r = sh("pidof " + CFG.pkg);
  var s = String((r && r.result) || "").trim();
  if (!s) return "";
  return s.split(/\s+/)[0];
}

function stopGame() {
  sh("am force-stop " + CFG.pkg);
  sleep(600);
  var pid = getGamePid();
  log("收尾强杀完成，pid=" + (pid || "无"));
}

function readWarFromMemory(dexPath, pid) {
  var cmd = "CLASSPATH=" + dexPath + " app_process / WarMemReader " + pid;
  var r = sh(cmd);
  var out = String((r && r.result) || "").trim();
  var err = String((r && r.error) || "").trim();
  if (!out) {
    return { ok: false, error: "app_process 无输出" + (err ? (": " + err) : "") };
  }
  // 过滤 app_process 可能输出的非 JSON 调试行，只取最后一行 JSON
  var lines = out.split(/\r?\n/);
  for (var i = lines.length - 1; i >= 0; i--) {
    var line = String(lines[i] || "").trim();
    if (line.charAt(0) === "{") {
      try {
        return JSON.parse(line);
      } catch (e) {
        return { ok: false, error: "JSON 解析失败: " + e + " | raw=" + line.slice(0, 160) };
      }
    }
  }
  return { ok: false, error: "未找到 JSON 输出: " + out.slice(0, 200) };
}

function postJson(body) {
  if (!CFG.reportUrl || !CFG.reportToken) {
    log("未配置 reportUrl / reportToken，跳过上传");
    return null;
  }
  var jsonStr = JSON.stringify(body);
  log("上报包体大小: " + Math.round(jsonStr.length / 1024) + " KB");
  try {
    var r = http.postJson(CFG.reportUrl, body, {
      timeout: 30000,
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

function main() {
  try {
    log("=== 开始国服部落战纯只读内存极速采集 ===");
    var dexPath = stageDex();
    if (!dexPath) {
      log("错误：未找到 war_mem.dex，请将其放在与脚本同目录下（如 /sdcard/脚本/war_mem.dex）");
      return;
    }

    sh("am start -n " + CFG.pkg + "/" + CFG.act);
    var ok = waitUntilVillage(55);
    if (!ok) {
      log("等待进村超时");
      postJson({
        action: "reportSnapshot",
        token: CFG.reportToken,
        captured_at: Date.now(),
        clan_tag: CFG.fallbackClanTag,
        alert: "enter_village_timeout"
      });
      return;
    }

    // 点一下左侧「部落对战」按钮，触发游戏把完整 WarData 拉入内存（无需点详情、无需翻页）
    sleep(800);
    tap(CFG.btnWar[0], CFG.btnWar[1]);
    sleep(3500);

    var pid = getGamePid();
    if (!pid) {
      log("未检测到游戏进程 PID");
      return;
    }
    log("检测到游戏 PID=" + pid + "，开始只读内存解码...");

    var parsed = readWarFromMemory(dexPath, pid);
    if (!parsed || !parsed.ok) {
      log("首次读取未命中（" + (parsed && parsed.error ? parsed.error : "未知") + "），等待 2.5 秒重试一次...");
      sleep(2500);
      parsed = readWarFromMemory(dexPath, pid);
    }

    // 读完内存立刻强杀游戏，释放云手机内存
    stopGame();

    if (!parsed || !parsed.ok) {
      log("内存读取失败: " + (parsed && parsed.error ? parsed.error : "未知错误"));
      postJson({
        action: "reportSnapshot",
        token: CFG.reportToken,
        captured_at: Date.now(),
        clan_tag: CFG.fallbackClanTag,
        alert: "mem_read_failed"
      });
      return;
    }

    log("✓ 内存解码成功(" + parsed.elapsed_ms + "ms): "
      + parsed.our_clan + "(" + parsed.clan_tag + ") vs " + parsed.opp_clan
      + " | phase=" + parsed.phase
      + " | " + (parsed.summary ? (parsed.summary.our_stars + "-" + parsed.summary.opp_stars + ", " + parsed.summary.our_destruction + "% vs " + parsed.summary.opp_destruction + "%") : "")
      + " | members=" + parsed.member_count + "/" + (parsed.enemy_members ? parsed.enemy_members.length : 0));

    // 组装 reportSnapshot 请求体直接上报（无需 VLM！）
    var payload = {
      action: "reportSnapshot",
      token: CFG.reportToken,
      complete: true,
      source: "memory",
      captured_at: parsed.captured_at || Date.now(),
      clan_tag: parsed.clan_tag || CFG.fallbackClanTag,
      our_clan: parsed.our_clan || "",
      opp_clan: parsed.opp_clan || "",
      phase: parsed.phase || "unknown",
      phase_raw: parsed.phase_raw || "",
      remaining_sec: parsed.remaining_sec,
      countdown_raw: parsed.end_epoch ? ("epoch:" + parsed.end_epoch) : "",
      summary: parsed.summary || {},
      member_count: parsed.member_count || 0,
      not_attacked_count: parsed.not_attacked_count || 0,
      members: parsed.members || [],
      enemy_members: parsed.enemy_members || []
    };

    var res = postJson(payload);
    if (res && res.ok) {
      log("✓ 上报完成，snapshotId=" + res.id);
    }
  } finally {
    stopGame();
  }
}

main();
