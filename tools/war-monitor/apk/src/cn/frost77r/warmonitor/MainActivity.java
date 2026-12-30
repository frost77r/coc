package cn.frost77r.warmonitor;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {
    private EditText etUrl;
    private EditText etToken;
    private EditText etInterval;
    private EditText etTag;
    private RadioGroup rgMode;
    private RadioButton rbSilent;
    private RadioButton rbCoexistTap;
    private RadioButton rbStandalone;
    private Button btnToggleService;
    private TextView tvLog;
    private ScrollView svLog;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setTitle("Frost 国服部落战监控");
        buildUi();
        loadPrefs();

        LogBus.setListener(new LogBus.Listener() {
            @Override
            public void onLogUpdated(final String fullText) {
                mainHandler.post(new Runnable() {
                    @Override
                    public void run() {
                        tvLog.setText(fullText);
                        svLog.post(new Runnable() {
                            @Override
                            public void run() {
                                svLog.fullScroll(View.FOCUS_DOWN);
                            }
                        });
                    }
                });
            }
        });
        tvLog.setText(LogBus.snapshot());
        if (LogBus.snapshot().length() == 0) {
            LogBus.append("就绪：填入 WAR_MONITOR_TOKEN 后，先点「检测 Root 与环境」，再点「立即采集一次」。");
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        refreshServiceButton();
    }

    @Override
    protected void onDestroy() {
        LogBus.setListener(null);
        super.onDestroy();
    }

    private void buildUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#F1F5F9"));
        int pad = dp(12);
        root.setPadding(pad, pad, pad, pad);

        TextView header = new TextView(this);
        header.setText("Frost 国服部落战只读内存监控");
        header.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        header.setTypeface(Typeface.DEFAULT_BOLD);
        header.setTextColor(Color.parseColor("#0F172A"));
        root.addView(header);

        TextView sub = new TextView(this);
        sub.setText("v1.1.0 · 支持与爱玩辅助共存 · 零OCR/零模型费");
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        sub.setTextColor(Color.parseColor("#475569"));
        sub.setPadding(0, dp(2), 0, dp(6));
        root.addView(sub);

        etUrl = addField(root, "上报接口 URL", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        etToken = addField(root, "上报令牌 WAR_MONITOR_TOKEN", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);

        LinearLayout rowSmall = new LinearLayout(this);
        rowSmall.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout colLeft = new LinearLayout(this);
        colLeft.setOrientation(LinearLayout.VERTICAL);
        colLeft.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        etInterval = addField(colLeft, "轮询间隔(分钟)", InputType.TYPE_CLASS_NUMBER);
        rowSmall.addView(colLeft);

        View spacer = new View(this);
        spacer.setLayoutParams(new LinearLayout.LayoutParams(dp(8), 1));
        rowSmall.addView(spacer);

        LinearLayout colRight = new LinearLayout(this);
        colRight.setOrientation(LinearLayout.VERTICAL);
        colRight.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        etTag = addField(colRight, "备用标签(可留空)", InputType.TYPE_CLASS_TEXT);
        rowSmall.addView(colRight);
        root.addView(rowSmall);

        // 运行模式选择（与爱玩共存必选前两种，绝不强杀游戏）
        TextView modeLabel = new TextView(this);
        modeLabel.setText("运行模式");
        modeLabel.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        modeLabel.setTextColor(Color.parseColor("#334155"));
        modeLabel.setPadding(0, dp(6), 0, dp(2));
        root.addView(modeLabel);

        rgMode = new RadioGroup(this);
        rgMode.setOrientation(RadioGroup.VERTICAL);
        rgMode.setBackgroundColor(Color.WHITE);
        rgMode.setPadding(dp(8), dp(4), dp(8), dp(4));

        rbSilent = makeRadio("纯静默共存（不点屏幕/不杀游戏，推荐与爱玩同开）");
        rbCoexistTap = makeRadio("轻触刷新共存（村庄空闲时点一次部落战再回营，不杀游戏）");
        rbStandalone = makeRadio("独立独占（自动启动游戏 → 采集 → 强杀释放内存）");
        rgMode.addView(rbSilent);
        rgMode.addView(rbCoexistTap);
        rgMode.addView(rbStandalone);
        root.addView(rgMode);

        // 按钮行 1
        LinearLayout btnRow1 = makeBtnRow();
        Button btnDiag = makeButton("检测 Root 与环境", "#0284C7");
        btnDiag.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                savePrefs();
                final String url = etUrl.getText().toString().trim();
                new Thread(new Runnable() {
                    @Override public void run() { MonitorRunner.diagnose(getApplicationContext(), url); }
                }).start();
            }
        });
        btnRow1.addView(btnDiag);

        View sp1 = new View(this);
        sp1.setLayoutParams(new LinearLayout.LayoutParams(dp(8), 1));
        btnRow1.addView(sp1);

        Button btnRunOnce = makeButton("立即采集一次", "#16A34A");
        btnRunOnce.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                savePrefs();
                final String url = etUrl.getText().toString().trim();
                final String token = etToken.getText().toString().trim();
                final String tag = etTag.getText().toString().trim();
                final int mode = getSelectedMode();
                new Thread(new Runnable() {
                    @Override public void run() { MonitorRunner.runOnce(getApplicationContext(), url, token, tag, mode); }
                }).start();
            }
        });
        btnRow1.addView(btnRunOnce);
        root.addView(btnRow1);

        // 按钮行 2
        LinearLayout btnRow2 = makeBtnRow();
        btnToggleService = makeButton("启动定时监控", "#2563EB");
        btnToggleService.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                savePrefs();
                if (MonitorService.isRunning()) {
                    stopService(new Intent(MainActivity.this, MonitorService.class));
                    mainHandler.postDelayed(new Runnable() {
                        @Override public void run() { refreshServiceButton(); }
                    }, 300);
                } else {
                    if (etToken.getText().toString().trim().length() == 0) {
                        Toast.makeText(MainActivity.this, "请先填写 WAR_MONITOR_TOKEN", Toast.LENGTH_SHORT).show();
                        return;
                    }
                    Intent svc = new Intent(MainActivity.this, MonitorService.class);
                    if (Build.VERSION.SDK_INT >= 26) startForegroundService(svc);
                    else startService(svc);
                    mainHandler.postDelayed(new Runnable() {
                        @Override public void run() { refreshServiceButton(); }
                    }, 300);
                }
            }
        });
        btnRow2.addView(btnToggleService);

        View sp2 = new View(this);
        sp2.setLayoutParams(new LinearLayout.LayoutParams(dp(8), 1));
        btnRow2.addView(sp2);

        Button btnKill = makeButton("强杀游戏", "#DC2626");
        btnKill.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                new Thread(new Runnable() {
                    @Override public void run() { MonitorRunner.stopGame(); }
                }).start();
            }
        });
        btnRow2.addView(btnKill);
        root.addView(btnRow2);

        // 日志标题栏
        LinearLayout logBar = new LinearLayout(this);
        logBar.setOrientation(LinearLayout.HORIZONTAL);
        logBar.setGravity(Gravity.CENTER_VERTICAL);
        logBar.setPadding(0, dp(8), 0, dp(4));

        TextView logTitle = new TextView(this);
        logTitle.setText("运行日志");
        logTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        logTitle.setTypeface(Typeface.DEFAULT_BOLD);
        logTitle.setTextColor(Color.parseColor("#334155"));
        logTitle.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        logBar.addView(logTitle);

        TextView btnCopy = new TextView(this);
        btnCopy.setText("复制日志");
        btnCopy.setTextColor(Color.parseColor("#2563EB"));
        btnCopy.setPadding(dp(8), dp(2), dp(8), dp(2));
        btnCopy.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null) {
                    cm.setPrimaryClip(ClipData.newPlainText("frost_log", LogBus.snapshot()));
                    Toast.makeText(MainActivity.this, "日志已复制", Toast.LENGTH_SHORT).show();
                }
            }
        });
        logBar.addView(btnCopy);

        TextView btnClear = new TextView(this);
        btnClear.setText("清空");
        btnClear.setTextColor(Color.parseColor("#64748B"));
        btnClear.setPadding(dp(8), dp(2), 0, dp(2));
        btnClear.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { LogBus.clear(); }
        });
        logBar.addView(btnClear);
        root.addView(logBar);

        svLog = new ScrollView(this);
        svLog.setBackgroundColor(Color.parseColor("#0F172A"));
        svLog.setPadding(dp(8), dp(8), dp(8), dp(8));
        LinearLayout.LayoutParams svLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f);
        svLog.setLayoutParams(svLp);

        tvLog = new TextView(this);
        tvLog.setTextColor(Color.parseColor("#E2E8F0"));
        tvLog.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        tvLog.setTypeface(Typeface.MONOSPACE);
        tvLog.setTextIsSelectable(true);
        svLog.addView(tvLog);
        root.addView(svLog);

        setContentView(root);
    }

    private EditText addField(LinearLayout parent, String labelText, int inputType) {
        TextView lb = new TextView(this);
        lb.setText(labelText);
        lb.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        lb.setTextColor(Color.parseColor("#334155"));
        lb.setPadding(0, dp(4), 0, dp(2));
        parent.addView(lb);

        EditText et = new EditText(this);
        et.setSingleLine(true);
        et.setInputType(inputType);
        et.setBackgroundColor(Color.WHITE);
        et.setTextColor(Color.parseColor("#0F172A"));
        et.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        int p = dp(8);
        et.setPadding(p, p, p, p);
        parent.addView(et);
        return et;
    }

    private LinearLayout makeBtnRow() {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setPadding(0, dp(8), 0, 0);
        return row;
    }

    private Button makeButton(String text, String colorHex) {
        Button b = new Button(this);
        b.setText(text);
        b.setTextColor(Color.WHITE);
        b.setBackgroundColor(Color.parseColor(colorHex));
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        b.setLayoutParams(new LinearLayout.LayoutParams(0, dp(42), 1f));
        return b;
    }

    private RadioButton makeRadio(String text) {
        RadioButton rb = new RadioButton(this);
        rb.setText(text);
        rb.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        rb.setTextColor(Color.parseColor("#0F172A"));
        rb.setPadding(dp(2), dp(3), dp(2), dp(3));
        return rb;
    }

    private int getSelectedMode() {
        if (rbCoexistTap != null && rbCoexistTap.isChecked()) return MonitorRunner.MODE_COEXIST_TAP;
        if (rbStandalone != null && rbStandalone.isChecked()) return MonitorRunner.MODE_STANDALONE;
        return MonitorRunner.MODE_SILENT;
    }

    private void loadPrefs() {
        SharedPreferences sp = getSharedPreferences(MonitorService.PREFS_NAME, MODE_PRIVATE);
        String url = sp.getString(MonitorService.KEY_URL, MonitorService.DEFAULT_URL);
        String token = sp.getString(MonitorService.KEY_TOKEN, "");
        int interval = sp.getInt(MonitorService.KEY_INTERVAL, 15);
        String tag = sp.getString(MonitorService.KEY_TAG, "");
        int mode = sp.getInt(MonitorService.KEY_MODE, MonitorRunner.MODE_SILENT);

        // 如尚未填写 Token，尝试自动读取 /sdcard/脚本/config.local.json（方便已配过的设备一键导入）
        if (token.length() == 0) {
            try {
                File f = new File("/sdcard/脚本/config.local.json");
                if (f.exists() && f.canRead()) {
                    FileInputStream fis = new FileInputStream(f);
                    byte[] data = new byte[(int) f.length()];
                    int n = fis.read(data);
                    fis.close();
                    if (n > 0) {
                        JSONObject j = new JSONObject(new String(data, 0, n, StandardCharsets.UTF_8));
                        if (j.optString("reportUrl").length() > 0) url = j.optString("reportUrl");
                        if (j.optString("reportToken").length() > 0) token = j.optString("reportToken");
                        if (j.optString("clanTag").length() > 0) tag = j.optString("clanTag");
                    }
                }
            } catch (Exception ignored) {}
        }

        etUrl.setText(url);
        etToken.setText(token);
        etInterval.setText(String.valueOf(interval));
        etTag.setText(tag);
        if (mode == MonitorRunner.MODE_COEXIST_TAP) rbCoexistTap.setChecked(true);
        else if (mode == MonitorRunner.MODE_STANDALONE) rbStandalone.setChecked(true);
        else rbSilent.setChecked(true);
    }

    private void savePrefs() {
        int interval = 15;
        try { interval = Integer.parseInt(etInterval.getText().toString().trim()); } catch (Exception ignored) {}
        if (interval < 1) interval = 1;
        if (interval > 180) interval = 180;
        SharedPreferences sp = getSharedPreferences(MonitorService.PREFS_NAME, MODE_PRIVATE);
        sp.edit()
            .putString(MonitorService.KEY_URL, etUrl.getText().toString().trim())
            .putString(MonitorService.KEY_TOKEN, etToken.getText().toString().trim())
            .putInt(MonitorService.KEY_INTERVAL, interval)
            .putString(MonitorService.KEY_TAG, etTag.getText().toString().trim())
            .putInt(MonitorService.KEY_MODE, getSelectedMode())
            .apply();
    }

    private void refreshServiceButton() {
        if (MonitorService.isRunning()) {
            btnToggleService.setText("停止定时监控");
            btnToggleService.setBackgroundColor(Color.parseColor("#EA580C"));
        } else {
            btnToggleService.setText("启动定时监控");
            btnToggleService.setBackgroundColor(Color.parseColor("#2563EB"));
        }
    }

    private int dp(int v) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }
}
