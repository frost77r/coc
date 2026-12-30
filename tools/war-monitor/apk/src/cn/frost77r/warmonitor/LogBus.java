package cn.frost77r.warmonitor;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

public final class LogBus {
    public interface Listener {
        void onLogUpdated(String fullText);
    }

    private static final int MAX_LINES = 250;
    private static final List<String> LINES = new ArrayList<String>();
    private static volatile Listener listener;

    private LogBus() {}

    public static synchronized void setListener(Listener l) {
        listener = l;
    }

    public static synchronized void append(String msg) {
        String ts = new SimpleDateFormat("HH:mm:ss", Locale.US).format(new Date());
        LINES.add("[" + ts + "] " + msg);
        while (LINES.size() > MAX_LINES) {
            LINES.remove(0);
        }
        String text = snapshot();
        Listener l = listener;
        if (l != null) l.onLogUpdated(text);
    }

    public static synchronized void clear() {
        LINES.clear();
        Listener l = listener;
        if (l != null) l.onLogUpdated("");
    }

    public static synchronized String snapshot() {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < LINES.size(); i++) {
            if (i > 0) sb.append('\n');
            sb.append(LINES.get(i));
        }
        return sb.toString();
    }
}
