package cn.frost77r.warmonitor;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

public class MonitorService extends Service {
    public static final String PREFS_NAME = "frost_war_monitor";
    public static final String KEY_URL = "report_url";
    public static final String KEY_TOKEN = "report_token";
    public static final String KEY_INTERVAL = "interval_min";
    public static final String KEY_TAG = "fallback_tag";
    public static final String KEY_MODE = "run_mode";
    public static final String DEFAULT_URL = "https://api.frost77r.cn/api/warMonitorService";

    private static final String CHANNEL_ID = "frost_war_monitor_ch";
    private static final int NOTIF_ID = 10086;
    private static volatile boolean running = false;

    private ScheduledExecutorService scheduler;
    private ScheduledFuture<?> future;
    private PowerManager.WakeLock wakeLock;

    public static boolean isRunning() {
        return running;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        scheduler = Executors.newSingleThreadScheduledExecutor();
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "FrostWarMonitor::WakeLock");
            wakeLock.setReferenceCounted(false);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        SharedPreferences sp = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        final String url = sp.getString(KEY_URL, DEFAULT_URL).trim();
        final String token = sp.getString(KEY_TOKEN, "").trim();
        final String tag = sp.getString(KEY_TAG, "").trim();
        final int mode = sp.getInt(KEY_MODE, MonitorRunner.MODE_SILENT);
        int intervalMin = sp.getInt(KEY_INTERVAL, 15);
        if (intervalMin < 1) intervalMin = 1;
        if (intervalMin > 180) intervalMin = 180;

        startForeground(NOTIF_ID, buildNotification(MonitorRunner.modeLabel(mode) + " · 每 " + intervalMin + " 分钟采集"));
        running = true;

        if (future != null) {
            future.cancel(false);
            future = null;
        }
        LogBus.append("定时监控已启动 [" + MonitorRunner.modeLabel(mode) + "]，间隔 " + intervalMin + " 分钟，立即执行首轮");
        final Context appCtx = getApplicationContext();
        future = scheduler.scheduleWithFixedDelay(new Runnable() {
            @Override
            public void run() {
                try {
                    if (wakeLock != null && !wakeLock.isHeld()) wakeLock.acquire(180 * 1000L);
                    MonitorRunner.runOnce(appCtx, url, token, tag, mode);
                } finally {
                    if (wakeLock != null && wakeLock.isHeld()) {
                        try { wakeLock.release(); } catch (Exception ignored) {}
                    }
                }
            }
        }, 0, intervalMin, TimeUnit.MINUTES);

        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        if (future != null) future.cancel(true);
        if (scheduler != null) scheduler.shutdownNow();
        if (wakeLock != null && wakeLock.isHeld()) {
            try { wakeLock.release(); } catch (Exception ignored) {}
        }
        LogBus.append("定时监控服务已停止");
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private Notification buildNotification(String text) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm != null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "国服部落战监控", NotificationManager.IMPORTANCE_LOW);
            nm.createNotificationChannel(ch);
        }
        Intent openIntent = new Intent(this, MainActivity.class);
        int piFlags = Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0;
        PendingIntent pi = PendingIntent.getActivity(this, 0, openIntent, piFlags);

        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);
        return builder
            .setContentTitle("Frost 部落战监控运行中")
            .setContentText(text)
            .setSmallIcon(android.R.drawable.ic_menu_compass)
            .setContentIntent(pi)
            .setOngoing(true)
            .build();
    }
}
