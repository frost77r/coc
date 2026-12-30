package cn.frost77r.warmonitor;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicBoolean;

public final class MonitorRunner {
    public static final String COC_PKG = "com.tencent.tmgp.supercell.clashofclans";
    public static final String COC_ACT = "com.supercell.titan.tencent.GameAppTencent";
    private static final String TMP_PNG = "/data/local/tmp/frost_boot.png";

    private static final double[][] CLOSE_CYCLE = new double[][] {
        { 1062.0 / 1280.0, 118.0 / 720.0 },
        { 1015.0 / 1280.0, 162.0 / 720.0 },
        { 1120.0 / 1280.0,  58.0 / 720.0 },
        { -1.0, -1.0 } // BACK
    };

    private static final AtomicBoolean BUSY = new AtomicBoolean(false);

    private MonitorRunner() {}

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
            LogBus.append("=== 开始环境自检 ===");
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
            } else {
                LogBus.append("4) 进程内存可读性: 当前游戏未启动（点击「立即采集一次」会自动拉起测试）");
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

    public static void runOnce(Context ctx, String reportUrl, String reportToken, String fallbackClanTag) {
        if (!BUSY.compareAndSet(false, true)) {
            LogBus.append("上一轮采集尚未结束，跳过本次触发");
            return;
        }
        long startAll = System.currentTimeMillis();
        try {
            LogBus.append("=== 开始新一轮国服部落战内存采集 ===");
            String apkPath = ctx.getApplicationInfo().sourceDir;

            RootShell.exec("am start -n " + COC_PKG + "/" + COC_ACT, 12);
            int[] screenSize = waitUntilVillage(55);
            if (screenSize == null) {
                LogBus.append("等待进村超时（可能掉登录或卡加载）");
                if (reportUrl.length() > 0 && reportToken.length() > 0) {
                    JSONObject alertBody = new JSONObject();
                    alertBody.put("action", "reportSnapshot");
                    alertBody.put("token", reportToken);
                    alertBody.put("captured_at", System.currentTimeMillis());
                    alertBody.put("clan_tag", fallbackClanTag);
                    alertBody.put("alert", "enter_village_timeout");
                    postJson(reportUrl, alertBody.toString(), 20000);
                }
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

            // 读完内存立刻强杀释放云手机内存
            stopGame();

            if (parsed == null || !parsed.optBoolean("ok", false)) {
                String err2 = parsed != null ? parsed.optString("error", "未知错误") : "无输出";
                LogBus.append("内存解码失败: " + err2);
                if (reportUrl.length() > 0 && reportToken.length() > 0) {
                    JSONObject alertBody = new JSONObject();
                    alertBody.put("action", "reportSnapshot");
                    alertBody.put("token", reportToken);
                    alertBody.put("captured_at", System.currentTimeMillis());
                    alertBody.put("clan_tag", fallbackClanTag);
                    alertBody.put("alert", "mem_read_failed");
                    postJson(reportUrl, alertBody.toString(), 20000);
                }
                return;
            }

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

            if (reportUrl.length() == 0 || reportToken.length() == 0) {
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
        } catch (Throwable t) {
            LogBus.append("采集异常: " + t.getClass().getSimpleName() + ": " + t.getMessage());
        } finally {
            stopGame();
            BUSY.set(false);
        }
    }

    private static int[] waitUntilVillage(int maxSec) {
        long deadline = System.currentTimeMillis() + maxSec * 1000L;
        int tries = 0;
        while (System.currentTimeMillis() < deadline) {
            tries++;
            RootShell.exec("screencap -p " + TMP_PNG + " && chmod 644 " + TMP_PNG, 10);
            Bitmap bmp = BitmapFactory.decodeFile(TMP_PNG);
            if (bmp != null) {
                try {
                    int w = bmp.getWidth();
                    int h = bmp.getHeight();
                    if (w <= h) {
                        sleepMs(2000);
                        continue;
                    }
                    boolean leftYellow = hasYellowBtn(bmp,
                        (int) (w * 20.0 / 1280.0), (int) (h * 580.0 / 720.0),
                        (int) (w * 145.0 / 1280.0), (int) (h * 700.0 / 720.0));
                    boolean rightYellow = hasYellowBtn(bmp,
                        (int) (w * 1130.0 / 1280.0), (int) (h * 580.0 / 720.0),
                        (int) (w * 1260.0 / 1280.0), (int) (h * 700.0 / 720.0));
                    if (leftYellow && rightYellow) {
                        LogBus.append("第 " + tries + " 次检测：已进入村庄 (" + w + "x" + h + ")");
                        return new int[] { w, h };
                    }
                    if (tries >= 5) {
                        double[] act = CLOSE_CYCLE[(tries - 5) % CLOSE_CYCLE.length];
                        if (act[0] < 0) {
                            RootShell.exec("input keyevent 4", 8);
                        } else {
                            int tx = (int) Math.round(w * act[0]);
                            int ty = (int) Math.round(h * act[1]);
                            RootShell.exec("input tap " + tx + " " + ty, 8);
                        }
                        sleepMs(900);
                    }
                } finally {
                    bmp.recycle();
                }
            }
            sleepMs(2500);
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

    private static JSONObject readWarMemory(String apkPath, String pid) {
        RootShell.Result r = RootShell.exec("AP=$(command -v app_process64 || command -v app_process); CLASSPATH='" + apkPath + "' \"$AP\" / WarMemReader " + pid, 25);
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
                } catch (Exception e) {
                    try {
                        JSONObject o = new JSONObject();
                        o.put("ok", false);
                        o.put("error", "JSON解析失败: " + e.getMessage());
                        return o;
                    } catch (Exception ignored) {}
                }
            }
        }
        return null;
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
