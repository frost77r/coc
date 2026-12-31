package cn.frost77r.warmonitor;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicBoolean;

public final class MonitorRunner {
    public static final String COC_PKG = "com.tencent.tmgp.supercell.clashofclans";
    public static final String COC_ACT = "com.supercell.titan.tencent.GameAppTencent";
    private static final String TMP_PNG = "/data/local/tmp/frost_boot.png";

    /** 0 = 纯静默共存（不拉起、不点屏幕、不强杀，最安全与爱玩同开） */
    public static final int MODE_SILENT = 0;
    /** 1 = 轻触刷新共存（仅当游戏已运行且停在村庄空闲页时，点一次部落战再回营，不强杀） */
    public static final int MODE_COEXIST_TAP = 1;
    /** 2 = 独立独占模式（拉起游戏 → 采集 → 强杀释放内存） */
    public static final int MODE_STANDALONE = 2;

    private static final double[][] CLOSE_CYCLE = new double[][] {
        { 1074.0 / 1280.0, 102.0 / 720.0 },
        { 1096.0 / 1280.0, 120.0 / 720.0 },
        { 1120.0 / 1280.0,  62.0 / 720.0 },
        { 1015.0 / 1280.0, 162.0 / 720.0 },
        { -1.0, -1.0 } // BACK
    };

    private static final AtomicBoolean BUSY = new AtomicBoolean(false);

    private MonitorRunner() {}

    public static String modeLabel(int mode) {
        if (mode == MODE_COEXIST_TAP) return "轻触刷新共存";
        if (mode == MODE_STANDALONE) return "独立独占";
        return "纯静默共存";
    }

    public static boolean isBusy() {
        return BUSY.get();
    }

    public static void stopGame() {
        RootShell.exec("am force-stop " + COC_PKG, 10);
        sleepMs(500);
        String pid = getGamePid();
        LogBus.append("已强杀游戏，当前 PID=" + (pid.length() > 0 ? pid : "无"));
    }

    public static String getGamePid() {
        RootShell.Result r = RootShell.exec("pidof " + COC_PKG, 8);
        String s = r.stdout == null ? "" : r.stdout.trim();
        if (s.length() == 0) return "";
        String[] parts = s.split("\\s+");
        return parts.length > 0 ? parts[0] : "";
    }

    public static void diagnose(Context ctx, String reportUrl) {
        if (!BUSY.compareAndSet(false, true)) {
            LogBus.append("已有任务正在执行，请稍候...");
            return;
        }
        try {
            LogBus.append("=== 开始环境自检 (v1.3.3) ===");
            RootShell.Result rId = RootShell.exec("id", 8);
            String idOut = rId.stdout.trim();
            boolean rootOk = idOut.contains("uid=0");
            LogBus.append("1) Root 检查: " + (rootOk ? "通过 (" + idOut + ")" : "失败 (" + idOut + " " + rId.stderr.trim() + ")"));

            String apkPath = ctx.getApplicationInfo().sourceDir;
            RootShell.Result rDex = RootShell.exec("AP=$(command -v app_process64 || command -v app_process); CLASSPATH='" + apkPath + "' \"$AP\" / WarMemReader --self-test", 12);
            boolean dexOk = rDex.stdout.contains("SELF_TEST_OK");
            LogBus.append("2) 内存引擎(app_process): " + (dexOk ? "通过 (SELF_TEST_OK)" : "失败: " + rDex.stdout.trim() + " " + rDex.stderr.trim()));

            RootShell.Result rPkg = RootShell.exec("pm path " + COC_PKG, 8);
            boolean pkgOk = rPkg.stdout.contains("package:");
            LogBus.append("3) 国服 CoC 安装: " + (pkgOk ? "已安装" : "未检测到 (" + COC_PKG + ")"));

            String pid = getGamePid();
            if (pid.length() > 0) {
                RootShell.Result rMem = RootShell.exec("ls -la /proc/" + pid + "/mem && head -n 1 /proc/" + pid + "/maps", 8);
                LogBus.append("4) 进程内存可读性(PID=" + pid + "): " + (rMem.code == 0 ? "通过" : "受限 (" + rMem.stderr.trim() + ")"));
                if (rMem.code == 0 && dexOk) {
                    JSONObject probe = readWarMemory(apkPath, pid);
                    if (probe != null && probe.optBoolean("ok", false)) {
                        LogBus.append("   ↳ 实测已直接读出部落战: " + probe.optString("our_clan") + "(" + probe.optString("clan_tag")
                            + ") vs " + probe.optString("opp_clan") + " | " + probe.optString("phase")
                            + " (" + probe.optLong("elapsed_ms") + "ms)");
                    } else {
                        String pErr = probe != null ? probe.optString("error", "未命中") : "无返回";
                        LogBus.append("   ↳ 内存扫描已执行（当前无部落战缓存：" + pErr + "）");
                    }
                }
            } else {
                LogBus.append("4) 进程内存可读性: 当前游戏未启动（打开游戏后再自检可顺带实测内存读取）");
            }

            if (reportUrl != null && reportUrl.trim().length() > 0) {
                String resp = postJson(reportUrl.trim(), "{\"action\":\"health\"}", 15000);
                LogBus.append("5) 服务端连通性: " + (resp != null ? resp : "请求失败"));
            }
            LogBus.append("=== 自检完成 ===");
        } catch (Throwable t) {
            LogBus.append("自检异常: " + t.getMessage());
        } finally {
            BUSY.set(false);
        }
    }

    public static void runOnce(Context ctx, String reportUrl, String reportToken, String fallbackClanTag, int mode) {
        if (!BUSY.compareAndSet(false, true)) {
            LogBus.append("上一轮采集尚未结束，跳过本次触发");
            return;
        }
        long startAll = System.currentTimeMillis();
        boolean touchedWarScreen = false;
        int lastW = 1280;
        int lastH = 720;
        try {
            LogBus.append("=== 开始采集 [" + modeLabel(mode) + "] ===");
            String apkPath = ctx.getApplicationInfo().sourceDir;

            if (mode == MODE_SILENT) {
                // 纯静默模式：绝不拉起、绝不截屏、绝不点击、绝不强杀
                String pid = getGamePid();
                if (pid.length() == 0) {
                    LogBus.append("纯静默检测：CoC 未运行，跳过本轮（不拉起游戏）");
                    return;
                }
                LogBus.append("纯静默检测：发现 CoC PID=" + pid + "，直接只读扫描内存...");
                JSONObject parsed = readWarMemory(apkPath, pid);
                if (parsed == null || !parsed.optBoolean("ok", false)) {
                    String err = parsed != null ? parsed.optString("error", "未命中") : "无输出";
                    LogBus.append("纯静默检测：暂未在内存中发现部落战数据（" + err + "），等待游戏点开部落战后自动读取");
                    return;
                }
                uploadParsed(parsed, reportUrl, reportToken, fallbackClanTag, startAll);
                trySyncClanRosterSilent(apkPath, pid, reportUrl, reportToken);
                return;
            }

            if (mode == MODE_COEXIST_TAP) {
                // 轻触刷新共存模式：绝不拉起、绝不强杀，仅当游戏已在运行且停在村庄空闲画面时点一次部落战再回营
                String pid = getGamePid();
                if (pid.length() == 0) {
                    LogBus.append("共存检测：CoC 未运行，跳过本轮（不抢拉游戏）");
                    return;
                }
                int[] sz = checkIsVillageNow();
                if (sz == null) {
                    LogBus.append("共存检测：游戏当前不在村庄空闲页（爱玩可能在打资源/弹窗中），本轮不点击，先尝试静默直读...");
                    JSONObject silentParsed = readWarMemory(apkPath, pid);
                    if (silentParsed != null && silentParsed.optBoolean("ok", false)) {
                        uploadParsed(silentParsed, reportUrl, reportToken, fallbackClanTag, startAll);
                    } else {
                        LogBus.append("共存检测：未打扰当前画面，下轮再试");
                    }
                    return;
                }
                lastW = sz[0];
                lastH = sz[1];
                int warX = (int) Math.round(lastW * (62.0 / 1280.0));
                int warY = (int) Math.round(lastH * (466.0 / 720.0));
                LogBus.append("共存检测：村庄空闲 (" + lastW + "x" + lastH + ")，轻点部落对战 (" + warX + "," + warY + ") 刷新数据...");
                RootShell.exec("input tap " + warX + " " + warY, 8);
                touchedWarScreen = true;
                sleepMs(3500);

                JSONObject parsed = readWarMemory(apkPath, pid);
                if (parsed == null || !parsed.optBoolean("ok", false)) {
                    sleepMs(2000);
                    parsed = readWarMemory(apkPath, pid);
                }
                // 立刻点左下「回营」交还村庄界面给爱玩（绝不强杀游戏！）
                tapReturnToVillage(lastW, lastH);
                touchedWarScreen = false;

                if (parsed == null || !parsed.optBoolean("ok", false)) {
                    String err = parsed != null ? parsed.optString("error", "未命中") : "无输出";
                    LogBus.append("共存采集未命中部落战数据: " + err);
                    return;
                }
                uploadParsed(parsed, reportUrl, reportToken, fallbackClanTag, startAll);
                trySyncClanRosterSilent(apkPath, pid, reportUrl, reportToken);
                return;
            }

            // MODE_STANDALONE：独立独占模式（拉起 → 进村 → 点部落战 → 读内存 → 强杀游戏 → 上报）
            RootShell.exec("am start -n " + COC_PKG + "/" + COC_ACT, 12);
            int[] screenSize = waitUntilVillage(55);
            if (screenSize == null) {
                LogBus.append("等待进村超时（可能掉登录或卡加载）");
                sendAlert(reportUrl, reportToken, fallbackClanTag, "enter_village_timeout");
                return;
            }

            int w = screenSize[0];
            int h = screenSize[1];
            int warX = (int) Math.round(w * (62.0 / 1280.0));
            int warY = (int) Math.round(h * (466.0 / 720.0));
            sleepMs(800);
            LogBus.append("点击左侧部落对战按钮 (" + warX + "," + warY + ")...");
            RootShell.exec("input tap " + warX + " " + warY, 8);
            sleepMs(3500);

            String pid = getGamePid();
            if (pid.length() == 0) {
                LogBus.append("错误：未找到运行中的 CoC 进程");
                return;
            }
            LogBus.append("检测到 CoC PID=" + pid + "，正在本机只读解码内存...");

            JSONObject parsed = readWarMemory(apkPath, pid);
            if (parsed == null || !parsed.optBoolean("ok", false)) {
                String err1 = parsed != null ? parsed.optString("error", "未知") : "无返回";
                LogBus.append("首次读取未命中（" + err1 + "），等待 2.5s 重试一次...");
                sleepMs(2500);
                parsed = readWarMemory(apkPath, pid);
            }

            stopGame();

            if (parsed == null || !parsed.optBoolean("ok", false)) {
                String err2 = parsed != null ? parsed.optString("error", "未知错误") : "无输出";
                LogBus.append("内存解码失败: " + err2);
                sendAlert(reportUrl, reportToken, fallbackClanTag, "mem_read_failed");
                return;
            }

            uploadParsed(parsed, reportUrl, reportToken, fallbackClanTag, startAll);
        } catch (Throwable t) {
            LogBus.append("采集异常: " + t.getClass().getSimpleName() + ": " + t.getMessage());
        } finally {
            if (touchedWarScreen) {
                tapReturnToVillage(lastW, lastH);
            }
            if (mode == MODE_STANDALONE) {
                stopGame();
            }
            BUSY.set(false);
        }
    }

    private static void tapReturnToVillage(int w, int h) {
        int backX = (int) Math.round(w * (82.0 / 1280.0));
        int backY = (int) Math.round(h * (640.0 / 720.0));
        RootShell.exec("input tap " + backX + " " + backY, 8);
        LogBus.append("已点击左下「回营」(" + backX + "," + backY + ") 交还村庄界面");
    }

    private static void sendAlert(String reportUrl, String reportToken, String fallbackClanTag, String alertType) {
        if (reportUrl == null || reportUrl.length() == 0 || reportToken == null || reportToken.length() == 0) return;
        try {
            JSONObject alertBody = new JSONObject();
            alertBody.put("action", "reportSnapshot");
            alertBody.put("token", reportToken);
            alertBody.put("captured_at", System.currentTimeMillis());
            alertBody.put("clan_tag", fallbackClanTag);
            alertBody.put("alert", alertType);
            postJson(reportUrl, alertBody.toString(), 20000);
        } catch (Exception ignored) {}
    }

    private static void uploadParsed(JSONObject parsed, String reportUrl, String reportToken, String fallbackClanTag, long startAll) throws Exception {
        JSONObject sum = parsed.optJSONObject("summary");
        String summaryLine = sum != null
            ? (sum.optInt("our_stars") + "-" + sum.optInt("opp_stars")
               + ", " + sum.optDouble("our_destruction") + "% vs " + sum.optDouble("opp_destruction") + "%")
            : "";
        LogBus.append("✓ 内存解码成功(" + parsed.optLong("elapsed_ms") + "ms): "
            + parsed.optString("our_clan") + "(" + parsed.optString("clan_tag") + ") vs "
            + parsed.optString("opp_clan") + " | " + parsed.optString("phase")
            + " | " + summaryLine
            + " | 人数=" + parsed.optInt("member_count") + "/" + (parsed.optJSONArray("enemy_members") != null ? parsed.optJSONArray("enemy_members").length() : 0));

        if (reportUrl == null || reportUrl.length() == 0 || reportToken == null || reportToken.length() == 0) {
            LogBus.append("未填写上报地址或 Token，仅完成本机测试，跳过上传");
            return;
        }

        JSONObject payload = new JSONObject();
        payload.put("action", "reportSnapshot");
        payload.put("token", reportToken);
        payload.put("complete", true);
        payload.put("source", "memory");
        payload.put("captured_at", parsed.optLong("captured_at", System.currentTimeMillis()));
        String tag = parsed.optString("clan_tag", "");
        payload.put("clan_tag", tag.length() > 0 ? tag : fallbackClanTag);
        payload.put("our_clan", parsed.optString("our_clan", ""));
        payload.put("opp_clan", parsed.optString("opp_clan", ""));
        payload.put("phase", parsed.optString("phase", "unknown"));
        payload.put("phase_raw", parsed.optString("phase_raw", ""));
        payload.put("remaining_sec", parsed.optLong("remaining_sec", 0));
        long endEpoch = parsed.optLong("end_epoch", 0);
        payload.put("countdown_raw", endEpoch > 0 ? ("epoch:" + endEpoch) : "");
        payload.put("summary", sum != null ? sum : new JSONObject());
        payload.put("member_count", parsed.optInt("member_count", 0));
        payload.put("not_attacked_count", parsed.optInt("not_attacked_count", 0));
        payload.put("members", parsed.optJSONArray("members"));
        payload.put("enemy_members", parsed.optJSONArray("enemy_members"));

        String bodyStr = payload.toString();
        LogBus.append("正在上报服务端 (" + Math.max(1, bodyStr.length() / 1024) + " KB)...");
        String resp = postJson(reportUrl, bodyStr, 30000);
        long totalSec = (System.currentTimeMillis() - startAll) / 1000L;
        LogBus.append("服务端响应 (" + totalSec + "s): " + (resp != null ? resp : "上传失败"));
    }

    private static int[] findRedCloseButton(Bitmap bmp) {
        int w = bmp.getWidth();
        int h = bmp.getHeight();
        int x0 = (int) (w * 0.70);
        int x1 = (int) (w * 0.99);
        int y0 = (int) (h * 0.03);
        int y1 = (int) (h * 0.30);
        int step = Math.max(2, w / 320);
        long sumX = 0L;
        long sumY = 0L;
        int hit = 0;
        for (int y = y0; y <= y1; y += step) {
            for (int x = x0; x <= x1; x += step) {
                int c = bmp.getPixel(x, y);
                if (Color.red(c) > 190 && Color.green(c) < 85 && Color.blue(c) < 85) {
                    sumX += x;
                    sumY += y;
                    hit++;
                }
            }
        }
        if (hit >= 18) {
            return new int[] { (int) (sumX / hit), (int) (sumY / hit) };
        }
        return null;
    }

    private static boolean isTopRightGoldBright(Bitmap bmp) {
        int w = bmp.getWidth();
        int h = bmp.getHeight();
        int x0 = (int) (w * 0.80);
        int x1 = (int) (w * 0.98);
        int y0 = (int) (h * 0.04);
        int y1 = (int) (h * 0.14);
        int step = Math.max(2, w / 320);
        int hit = 0;
        for (int y = y0; y <= y1; y += step) {
            for (int x = x0; x <= x1; x += step) {
                int c = bmp.getPixel(x, y);
                if (Color.red(c) > 210 && Color.green(c) > 175 && Color.blue(c) < 95) {
                    hit++;
                    if (hit >= 8) return true;
                }
            }
        }
        return false;
    }

    private static int[] checkIsVillageNow() {
        RootShell.exec("screencap -p " + TMP_PNG + " && chmod 644 " + TMP_PNG, 10);
        Bitmap bmp = BitmapFactory.decodeFile(TMP_PNG);
        if (bmp == null) return null;
        try {
            int w = bmp.getWidth();
            int h = bmp.getHeight();
            if (w <= h) return null;
            if (findRedCloseButton(bmp) != null) return null;
            boolean leftYellow = hasYellowBtn(bmp,
                (int) (w * 20.0 / 1280.0), (int) (h * 580.0 / 720.0),
                (int) (w * 145.0 / 1280.0), (int) (h * 700.0 / 720.0));
            boolean rightYellow = hasYellowBtn(bmp,
                (int) (w * 1130.0 / 1280.0), (int) (h * 580.0 / 720.0),
                (int) (w * 1260.0 / 1280.0), (int) (h * 700.0 / 720.0));
            return (leftYellow && rightYellow && isTopRightGoldBright(bmp)) ? new int[] { w, h } : null;
        } finally {
            bmp.recycle();
        }
    }

    private static int[] waitUntilVillage(int maxSec) {
        long deadline = System.currentTimeMillis() + maxSec * 1000L;
        int tries = 0;
        int cleanStreak = 0;
        int closeCount = 0;
        while (System.currentTimeMillis() < deadline) {
            tries++;
            RootShell.exec("screencap -p " + TMP_PNG + " && chmod 644 " + TMP_PNG, 10);
            Bitmap bmp = BitmapFactory.decodeFile(TMP_PNG);
            if (bmp != null) {
                try {
                    int w = bmp.getWidth();
                    int h = bmp.getHeight();
                    if (w <= h) {
                        cleanStreak = 0;
                        sleepMs(1800);
                        continue;
                    }
                    int[] redX = findRedCloseButton(bmp);
                    if (redX != null) {
                        cleanStreak = 0;
                        closeCount++;
                        LogBus.append("检测到弹窗红色×，自动关闭 #" + closeCount + " (" + redX[0] + "," + redX[1] + ")");
                        RootShell.exec("input tap " + redX[0] + " " + redX[1], 8);
                        sleepMs(1100);
                        continue;
                    }
                    boolean leftYellow = hasYellowBtn(bmp,
                        (int) (w * 20.0 / 1280.0), (int) (h * 580.0 / 720.0),
                        (int) (w * 145.0 / 1280.0), (int) (h * 700.0 / 720.0));
                    boolean rightYellow = hasYellowBtn(bmp,
                        (int) (w * 1130.0 / 1280.0), (int) (h * 580.0 / 720.0),
                        (int) (w * 1260.0 / 1280.0), (int) (h * 700.0 / 720.0));
                    boolean topGold = isTopRightGoldBright(bmp);
                    if (leftYellow && rightYellow && topGold) {
                        cleanStreak++;
                        if (cleanStreak >= 2) {
                            LogBus.append("第 " + tries + " 次检测：已清空弹窗并进入村庄 (" + w + "x" + h + ")");
                            return new int[] { w, h };
                        }
                        sleepMs(1000);
                        continue;
                    }
                    cleanStreak = 0;
                    if (tries >= 3) {
                        double[] act = CLOSE_CYCLE[(tries - 3) % CLOSE_CYCLE.length];
                        if (act[0] < 0) {
                            LogBus.append("尝试 BACK 关闭非红×弹窗...");
                            RootShell.exec("input keyevent 4", 8);
                        } else {
                            int tx = (int) Math.round(w * act[0]);
                            int ty = (int) Math.round(h * act[1]);
                            RootShell.exec("input tap " + tx + " " + ty, 8);
                        }
                        sleepMs(1200);
                        continue;
                    }
                } finally {
                    bmp.recycle();
                }
            }
            sleepMs(2000);
        }
        return null;
    }

    private static boolean hasYellowBtn(Bitmap bmp, int x0, int y0, int x1, int y1) {
        int w = bmp.getWidth();
        int h = bmp.getHeight();
        int sx0 = Math.max(0, Math.min(w - 1, x0));
        int sy0 = Math.max(0, Math.min(h - 1, y0));
        int sx1 = Math.max(0, Math.min(w - 1, x1));
        int sy1 = Math.max(0, Math.min(h - 1, y1));
        int stepX = Math.max(2, (sx1 - sx0) / 20);
        int stepY = Math.max(2, (sy1 - sy0) / 20);
        int hit = 0;
        for (int y = sy0; y <= sy1; y += stepY) {
            for (int x = sx0; x <= sx1; x += stepX) {
                int c = bmp.getPixel(x, y);
                if (Color.red(c) > 220 && Color.green(c) > 170 && Color.blue(c) < 90) {
                    hit++;
                    if (hit >= 8) return true;
                }
            }
        }
        return false;
    }

    private static void trySyncClanRosterSilent(String apkPath, String pid, String reportUrl, String reportToken) {
        if (reportUrl == null || reportUrl.length() == 0 || reportToken == null || reportToken.length() == 0) return;
        try {
            JSONObject clan = readMemCommand(apkPath, "--clan " + pid);
            if (clan == null || !clan.optBoolean("ok", false)) return;
            JSONObject body = new JSONObject();
            body.put("action", "reportClanRoster");
            body.put("token", reportToken);
            body.put("captured_at", System.currentTimeMillis());
            body.put("clan_tag", clan.optString("clan_tag", ""));
            body.put("clan", clan.optJSONObject("clan"));
            body.put("members", clan.optJSONArray("members"));
            String resp = postJson(reportUrl, body.toString(), 25000);
            LogBus.append("顺带同步部落50人成功: " + (resp != null ? resp : "无响应"));
        } catch (Exception ignored) {}
    }

    private static void tapScaled(int w, int h, double x1280, double y720) {
        int tx = (int) Math.round(w * (x1280 / 1280.0));
        int ty = (int) Math.round(h * (y720 / 720.0));
        RootShell.exec("input tap " + tx + " " + ty, 8);
    }

    public static void runClanRosterOnce(Context ctx, String reportUrl, String reportToken, String fallbackClanTag, int mode) {
        if (!BUSY.compareAndSet(false, true)) {
            LogBus.append("已有采集任务运行中，跳过");
            return;
        }
        boolean touchedUi = false;
        int lastW = 1280;
        int lastH = 720;
        try {
            LogBus.append("=== 开始同步部落 50 人名单 [" + modeLabel(mode) + "] ===");
            String apkPath = ctx.getApplicationInfo().sourceDir;
            String pid = getGamePid();

            if (mode == MODE_STANDALONE) {
                if (pid.length() == 0) {
                    RootShell.exec("am start -n " + COC_PKG + "/" + COC_ACT, 12);
                }
                int[] sz = waitUntilVillage(65);
                if (sz == null) {
                    LogBus.append("等待进入村庄超时（可能掉登录或弹窗未关完）");
                    return;
                }
                lastW = sz[0];
                lastH = sz[1];
                touchedUi = true;
                LogBus.append("自动点击左上头像 → 「我的部落」...");
                tapScaled(lastW, lastH, 66.0, 75.0);
                sleepMs(1500);
                tapScaled(lastW, lastH, 372.0, 62.0);
                sleepMs(2500);
                pid = getGamePid();
            } else if (mode == MODE_COEXIST_TAP) {
                if (pid.length() == 0) {
                    LogBus.append("共存模式：CoC 未在运行，请先启动或切到「独立独占」");
                    return;
                }
                int[] sz = checkIsVillageNow();
                if (sz == null) {
                    LogBus.append("共存模式：当前不在空闲村庄页，跳过触控");
                    return;
                }
                lastW = sz[0];
                lastH = sz[1];
                touchedUi = true;
                LogBus.append("共存模式：轻触左上头像 → 「我的部落」...");
                tapScaled(lastW, lastH, 66.0, 75.0);
                sleepMs(1500);
                tapScaled(lastW, lastH, 372.0, 62.0);
                sleepMs(2500);
            } else {
                if (pid.length() == 0) {
                    LogBus.append("静默模式：未找到运行中的 CoC 进程");
                    return;
                }
            }

            String safeExpected = (fallbackClanTag == null ? "" : fallbackClanTag.trim().toUpperCase(java.util.Locale.ROOT));
            if (pid.length() == 0) {
                LogBus.append("未找到运行中的 CoC 进程");
                return;
            }
            JSONObject res = null;
            JSONObject wlRes = null;
            JSONObject rdRes = null;
            MemSession session = MemSession.open(apkPath, pid);
            if (session == null) {
                LogBus.append("启动内存会话失败");
                return;
            }
            try {
                // 1) 停留在「我的部落」时立刻读取 50 人名单
                String clanCmd = safeExpected.length() > 0 ? ("clan " + safeExpected) : "clan";
                res = session.query(clanCmd);
                if ((res == null || !res.optBoolean("ok", false)) && mode != MODE_SILENT) {
                    LogBus.append("部落名单首次未命中，等待 2.5s 重试一次...");
                    sleepMs(2500);
                    res = session.query(clanCmd);
                }

                // 2) 切到「部落对战日志 → 常规部落对战」后立刻读取战争日志
                if (mode != MODE_SILENT) {
                    LogBus.append("打开「部落对战日志 → 常规部落对战」...");
                    tapScaled(lastW, lastH, 460.0, 492.0);
                    sleepMs(1800);
                    tapScaled(lastW, lastH, 410.0, 126.0);
                    sleepMs(2200);
                }
                wlRes = session.query("warlog");
                if ((wlRes == null || !wlRes.optBoolean("ok", false)) && mode != MODE_SILENT) {
                    sleepMs(2000);
                    wlRes = session.query("warlog");
                }

                // 3) 切到「部落都城 → 突袭日志 → 前往」后立刻读取都城突袭
                if (mode != MODE_SILENT) {
                    LogBus.append("打开「部落都城 → 突袭日志」...");
                    tapScaled(lastW, lastH, 96.0, 62.0);
                    sleepMs(1000);
                    tapScaled(lastW, lastH, 960.0, 126.0);
                    sleepMs(1800);
                    tapScaled(lastW, lastH, 435.0, 492.0);
                    sleepMs(1800);
                    tapScaled(lastW, lastH, 986.0, 405.0);
                    sleepMs(2200);
                }
                rdRes = session.query("raid");
                if ((rdRes == null || !rdRes.optBoolean("ok", false)) && mode != MODE_SILENT) {
                    sleepMs(2000);
                    rdRes = session.query("raid");
                }
            } finally {
                session.close();
            }
            if (touchedUi && mode == MODE_COEXIST_TAP) {
                tapScaled(lastW, lastH, 1085.0, 58.0);
                sleepMs(500);
                tapScaled(lastW, lastH, 1120.0, 62.0);
                touchedUi = false;
                LogBus.append("已关闭突袭与部落弹窗，交还村庄界面");
            }
            if (mode == MODE_STANDALONE) {
                stopGame();
            }

            String finalTag = safeExpected.length() > 0
                ? (safeExpected.startsWith("#") ? safeExpected : ("#" + safeExpected))
                : "";
            String clanNameForRaid = "";
            if (res != null && res.optBoolean("ok", false)) {
                int cnt = res.optJSONArray("members") != null ? res.optJSONArray("members").length() : 0;
                JSONObject clanObj = res.optJSONObject("clan");
                if (clanObj == null) clanObj = new JSONObject();
                String rTag = res.optString("clan_tag", "").trim();
                if (rTag.length() > 0) finalTag = rTag;
                if (clanObj.optString("tag", "").trim().length() == 0 && finalTag.length() > 0) {
                    clanObj.put("tag", finalTag);
                }
                clanNameForRaid = clanObj.optString("name", "");
                LogBus.append("✓ 部落名单(" + res.optLong("elapsed_ms") + "ms): "
                    + clanNameForRaid + " " + finalTag
                    + " | Lv" + clanObj.optInt("clanLevel", 0)
                    + " | 奖杯=" + clanObj.optInt("clanPoints", 0) + "/" + clanObj.optInt("clanBuilderBasePoints", 0)
                    + " | 战绩=" + clanObj.optInt("warWins", 0) + "胜" + clanObj.optInt("warLosses", 0) + "负" + clanObj.optInt("warTies", 0) + "平"
                    + " | 成员=" + cnt);
                if (reportUrl != null && reportUrl.length() > 0 && reportToken != null && reportToken.length() > 0) {
                    JSONObject body = new JSONObject();
                    body.put("action", "reportClanRoster");
                    body.put("token", reportToken);
                    body.put("captured_at", System.currentTimeMillis());
                    body.put("clan_tag", finalTag);
                    body.put("clan", clanObj);
                    body.put("members", res.optJSONArray("members"));
                    String resp = postJson(reportUrl, body.toString(), 30000);
                    LogBus.append("部落名单上报响应: " + (resp != null ? resp : "失败"));
                }
            } else {
                LogBus.append("部落名单未命中: " + (res != null ? res.optString("error", "无数据") : "无输出"));
            }

            if (wlRes != null && wlRes.optBoolean("ok", false)) {
                int wlCnt = wlRes.optInt("count", 0);
                String wlTag = wlRes.optString("clan_tag", "").trim();
                if (finalTag.length() == 0 && wlTag.length() > 0) finalTag = wlTag;
                LogBus.append("✓ 战争日志读取 " + wlCnt + " 场 (" + wlRes.optLong("elapsed_ms") + "ms)");
                if (finalTag.length() > 0 && reportUrl != null && reportUrl.length() > 0 && reportToken != null && reportToken.length() > 0) {
                    JSONObject wlBody = new JSONObject();
                    wlBody.put("action", "reportWarLog");
                    wlBody.put("token", reportToken);
                    wlBody.put("clan_tag", finalTag);
                    wlBody.put("captured_at", System.currentTimeMillis());
                    wlBody.put("items", wlRes.optJSONArray("items"));
                    String wlResp = postJson(reportUrl, wlBody.toString(), 30000);
                    LogBus.append("战争日志上报响应: " + (wlResp != null ? wlResp : "失败"));
                }
            } else {
                LogBus.append("战争日志未命中: " + (wlRes != null ? wlRes.optString("error", "无数据") : "无输出"));
            }

            if (rdRes != null && rdRes.optBoolean("ok", false)) {
                int rdCnt = rdRes.optInt("count", 0);
                LogBus.append("✓ 都城突袭读取 " + rdCnt + " 期 (" + rdRes.optLong("elapsed_ms") + "ms)");
                if (finalTag.length() > 0 && reportUrl != null && reportUrl.length() > 0 && reportToken != null && reportToken.length() > 0) {
                    JSONObject rdBody = new JSONObject();
                    rdBody.put("action", "reportCapitalRaid");
                    rdBody.put("token", reportToken);
                    rdBody.put("clan_tag", finalTag);
                    rdBody.put("clan_name", clanNameForRaid);
                    rdBody.put("captured_at", System.currentTimeMillis());
                    rdBody.put("items", rdRes.optJSONArray("items"));
                    String rdResp = postJson(reportUrl, rdBody.toString(), 30000);
                    LogBus.append("都城突袭上报响应: " + (rdResp != null ? rdResp : "失败"));
                }
            } else {
                LogBus.append("都城突袭未命中: " + (rdRes != null ? rdRes.optString("error", "无数据") : "无输出"));
            }
        } catch (Throwable t) {
            LogBus.append("同步部落异常: " + t.getClass().getSimpleName() + ": " + t.getMessage());
        } finally {
            if (touchedUi && mode == MODE_COEXIST_TAP) {
                tapScaled(lastW, lastH, 1120.0, 62.0);
            }
            if (mode == MODE_STANDALONE) {
                stopGame();
            }
            BUSY.set(false);
        }
    }

    public static void runRankingsOnce(Context ctx, String reportUrl, String reportToken, int mode) {
        if (!BUSY.compareAndSet(false, true)) {
            LogBus.append("已有采集任务运行中，跳过");
            return;
        }
        boolean touchedUi = false;
        int lastW = 1280;
        int lastH = 720;
        try {
            LogBus.append("=== 开始同步国服 Top200 排行榜 [" + modeLabel(mode) + "] ===");
            String apkPath = ctx.getApplicationInfo().sourceDir;
            String pid = getGamePid();

            if (mode == MODE_STANDALONE) {
                if (pid.length() == 0) {
                    RootShell.exec("am start -n " + COC_PKG + "/" + COC_ACT, 12);
                }
                int[] sz = waitUntilVillage(65);
                if (sz == null) {
                    LogBus.append("等待进入村庄超时（可能掉登录或弹窗未关完）");
                    return;
                }
                lastW = sz[0];
                lastH = sz[1];
                touchedUi = true;
                LogBus.append("自动点击奖杯按钮，逐榜切换采集...");
                tapScaled(lastW, lastH, 58.0, 195.0);
                sleepMs(2000);
                pid = getGamePid();
            } else if (mode == MODE_COEXIST_TAP) {
                if (pid.length() == 0) {
                    LogBus.append("共存模式：CoC 未在运行，请先启动或切到「独立独占」");
                    return;
                }
                int[] sz = checkIsVillageNow();
                if (sz == null) {
                    LogBus.append("共存模式：当前不在空闲村庄页，跳过触控");
                    return;
                }
                lastW = sz[0];
                lastH = sz[1];
                touchedUi = true;
                LogBus.append("共存模式：轻触奖杯按钮，逐榜切换采集...");
                tapScaled(lastW, lastH, 58.0, 195.0);
                sleepMs(2000);
            } else {
                if (pid.length() == 0) {
                    LogBus.append("静默模式：未找到运行中的 CoC 进程");
                    return;
                }
            }

            if (pid.length() == 0) {
                LogBus.append("未找到运行中的 CoC 进程");
                return;
            }
            String[] boards = new String[] { "player", "clan", "capital" };
            JSONObject[] boardResults = new JSONObject[boards.length];
            MemSession session = MemSession.open(apkPath, pid);
            if (session == null) {
                LogBus.append("启动内存会话失败");
                return;
            }
            try {
                for (int i = 0; i < boards.length; i++) {
                    String b = boards[i];
                    if (mode != MODE_SILENT) {
                        if ("player".equals(b)) {
                            LogBus.append("切换到「顶级玩家」→「顶级联赛玩家」并立即读取...");
                            tapScaled(lastW, lastH, 795.0, 76.0);
                            sleepMs(1500);
                            tapScaled(lastW, lastH, 856.0, 152.0);
                            sleepMs(2600);
                        } else if ("clan".equals(b)) {
                            LogBus.append("切换到「顶级部落」并立即读取...");
                            tapScaled(lastW, lastH, 1060.0, 76.0);
                            sleepMs(2800);
                        } else if ("capital".equals(b)) {
                            LogBus.append("切换到「顶级联赛部落」并立即读取...");
                            tapScaled(lastW, lastH, 638.0, 152.0);
                            sleepMs(2800);
                        }
                    }
                    JSONObject r = session.query("rank " + b);
                    if ((r == null || !r.optBoolean("ok", false)) && mode != MODE_SILENT) {
                        LogBus.append("榜单 [" + b + "] 首次未命中，等待 2.5s 重试一次...");
                        sleepMs(2500);
                        r = session.query("rank " + b);
                    }
                    boardResults[i] = r;
                    if (r != null && r.optBoolean("ok", false)) {
                        LogBus.append("✓ 榜单 [" + b + "] 读取 " + r.optInt("count", 0) + " 条 (" + r.optLong("elapsed_ms") + "ms)");
                    } else {
                        LogBus.append("榜单 [" + b + "] 未命中: " + (r != null ? r.optString("error", "无数据") : "无输出"));
                    }
                }
            } finally {
                session.close();
            }
            if (touchedUi && mode == MODE_COEXIST_TAP) {
                tapScaled(lastW, lastH, 1236.0, 72.0);
                touchedUi = false;
                LogBus.append("已关闭排行榜弹窗，交还村庄界面");
            }
            if (mode == MODE_STANDALONE) {
                stopGame();
            }
            for (int i = 0; i < boards.length; i++) {
                String b = boards[i];
                JSONObject r = boardResults[i];
                if (r == null || !r.optBoolean("ok", false)) continue;
                org.json.JSONArray arr = r.optJSONArray("items");
                if (arr == null || arr.length() == 0) continue;
                if (reportUrl == null || reportUrl.length() == 0 || reportToken == null || reportToken.length() == 0) {
                    continue;
                }
                JSONObject body = new JSONObject();
                body.put("action", "reportRankings");
                body.put("token", reportToken);
                body.put("boardType", b);
                body.put("captured_at", System.currentTimeMillis());
                body.put("items", arr);
                String resp = postJson(reportUrl, body.toString(), 30000);
                LogBus.append("榜单 [" + b + "] 上报响应: " + (resp != null ? resp : "失败"));
            }
        } catch (Throwable t) {
            LogBus.append("同步榜单异常: " + t.getClass().getSimpleName() + ": " + t.getMessage());
        } finally {
            if (touchedUi && mode == MODE_COEXIST_TAP) {
                tapScaled(lastW, lastH, 1236.0, 72.0);
            }
            if (mode == MODE_STANDALONE) {
                stopGame();
            }
            BUSY.set(false);
        }
    }

    private static final class MemSession {
        private final Process proc;
        private final BufferedWriter writer;
        private final BufferedReader reader;

        private MemSession(Process proc) {
            this.proc = proc;
            this.writer = new BufferedWriter(new OutputStreamWriter(proc.getOutputStream(), StandardCharsets.UTF_8));
            this.reader = new BufferedReader(new InputStreamReader(proc.getInputStream(), StandardCharsets.UTF_8));
        }

        static MemSession open(String apkPath, String pid) {
            try {
                String cmd = "AP=$(command -v app_process64 || command -v app_process); CLASSPATH='" + apkPath + "' \"$AP\" / WarMemReader --session " + pid;
                Process p = new ProcessBuilder("su", "-c", cmd).start();
                return new MemSession(p);
            } catch (Exception e) {
                LogBus.append("启动 MemSession 异常: " + e.getMessage());
                return null;
            }
        }

        JSONObject query(String cmd) {
            try {
                writer.write(cmd);
                writer.newLine();
                writer.flush();
                String line;
                while ((line = reader.readLine()) != null) {
                    String t = line.trim();
                    if (t.startsWith("{")) {
                        return new JSONObject(t);
                    }
                }
            } catch (Exception e) {
                LogBus.append("会话读取异常(" + cmd + "): " + e.getMessage());
            }
            return null;
        }

        void close() {
            try {
                writer.write("quit");
                writer.newLine();
                writer.flush();
            } catch (Exception ignored) {}
            try { writer.close(); } catch (Exception ignored) {}
            try { reader.close(); } catch (Exception ignored) {}
            try { proc.destroy(); } catch (Exception ignored) {}
        }
    }

    private static JSONObject readMemCommand(String apkPath, String args) {
        RootShell.Result r = RootShell.exec("AP=$(command -v app_process64 || command -v app_process); CLASSPATH='" + apkPath + "' \"$AP\" / WarMemReader " + args, 60);
        String out = r.stdout == null ? "" : r.stdout.trim();
        if (out.length() == 0) {
            try {
                JSONObject o = new JSONObject();
                o.put("ok", false);
                o.put("error", "app_process 无输出: " + (r.stderr == null ? "" : r.stderr.trim()));
                return o;
            } catch (Exception ignored) {
                return null;
            }
        }
        String[] lines = out.split("\\r?\\n");
        for (int i = lines.length - 1; i >= 0; i--) {
            String line = lines[i].trim();
            if (line.startsWith("{")) {
                try {
                    return new JSONObject(line);
                } catch (Exception ignored) {}
            }
        }
        return null;
    }

    private static JSONObject readWarMemory(String apkPath, String pid) {
        return readMemCommand(apkPath, pid);
    }

    private static String postJson(String urlStr, String bodyStr, int timeoutMs) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(timeoutMs);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            conn.setRequestProperty("Connection", "close");
            byte[] bytes = bodyStr.getBytes(StandardCharsets.UTF_8);
            conn.setFixedLengthStreamingMode(bytes.length);
            OutputStream os = conn.getOutputStream();
            os.write(bytes);
            os.flush();
            os.close();

            int code = conn.getResponseCode();
            InputStream is = (code >= 200 && code < 400) ? conn.getInputStream() : conn.getErrorStream();
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            if (is != null) {
                byte[] buf = new byte[4096];
                int n;
                while ((n = is.read(buf)) != -1) baos.write(buf, 0, n);
                is.close();
            }
            return "HTTP " + code + " " + baos.toString("UTF-8");
        } catch (Exception e) {
            return "网络错误: " + e.getClass().getSimpleName() + ": " + e.getMessage();
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static void sleepMs(long ms) {
        try { Thread.sleep(ms); } catch (InterruptedException ignored) {}
    }
}
