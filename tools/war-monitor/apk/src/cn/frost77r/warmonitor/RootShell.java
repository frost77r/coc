package cn.frost77r.warmonitor;

import java.io.ByteArrayOutputStream;
import java.io.DataOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;

public final class RootShell {
    public static final class Result {
        public final int code;
        public final String stdout;
        public final String stderr;

        public Result(int code, String stdout, String stderr) {
            this.code = code;
            this.stdout = stdout;
            this.stderr = stderr;
        }
    }

    private RootShell() {}

    public static Result exec(String cmd, int timeoutSec) {
        Process p = null;
        try {
            p = new ProcessBuilder("su").start();
            DataOutputStream os = new DataOutputStream(p.getOutputStream());
            os.write((cmd + "\nexit\n").getBytes(StandardCharsets.UTF_8));
            os.flush();
            os.close();

            final ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
            final ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
            final InputStream isOut = p.getInputStream();
            final InputStream isErr = p.getErrorStream();

            Thread tOut = new Thread(new Runnable() {
                @Override public void run() { drain(isOut, outBuf); }
            });
            Thread tErr = new Thread(new Runnable() {
                @Override public void run() { drain(isErr, errBuf); }
            });
            tOut.start();
            tErr.start();

            boolean finished = p.waitFor(timeoutSec, TimeUnit.SECONDS);
            if (!finished) {
                p.destroyForcibly();
                return new Result(-1, outBuf.toString("UTF-8"), "命令超时(" + timeoutSec + "s)");
            }
            tOut.join(2000);
            tErr.join(2000);
            return new Result(p.exitValue(), outBuf.toString("UTF-8"), errBuf.toString("UTF-8"));
        } catch (Exception e) {
            return new Result(-1, "", e.getClass().getSimpleName() + ": " + e.getMessage());
        } finally {
            if (p != null) {
                try { p.destroy(); } catch (Exception ignored) {}
            }
        }
    }

    private static void drain(InputStream in, ByteArrayOutputStream out) {
        byte[] buf = new byte[8192];
        try {
            int n;
            while ((n = in.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
        } catch (Exception ignored) {}
    }
}
