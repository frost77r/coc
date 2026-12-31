import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStreamReader;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 国服《部落冲突》只读进程内存部落战数据提取器（流式 2MB 窗口，峰值内存 < 6MB，零 OOM）。
 *
 * 用法：
 *   CLASSPATH=/data/app/.../base.apk app_process64 / WarMemReader <pid>
 *   java WarMemReader --self-test
 */
public class WarMemReader {
    private static final String TAG_ALPHA = "0289PYLQGRJCUV";
    // AllianceWarClan 经验规则固定特征：u32[10, 25, 50, 40, 60]（位于 AllianceWarClan +0x08..+0x1b）
    private static final byte[] CLAN_SIG = new byte[] {
        0x0a, 0x00, 0x00, 0x00,
        0x19, 0x00, 0x00, 0x00,
        0x32, 0x00, 0x00, 0x00,
        0x28, 0x00, 0x00, 0x00,
        0x3c, 0x00, 0x00, 0x00
    };
    private static final int MAX_REGION_BYTES = 128 * 1024 * 1024;
    private static final int STREAM_BUF_BYTES = 2 * 1024 * 1024; // 单块 2MB 复用缓冲区，绝不 OOM
    private static final int OVERLAP_BYTES = 64;

    static final class Region {
        final long start;
        final long end;
        final int size;
        final String name;

        Region(long start, long end, String name) {
            this.start = start;
            this.end = end;
            this.size = (int) (end - start);
            this.name = name;
        }
    }

    static final class ClanCandidate {
        long ptr;
        String tag;
        String name;
        long badgeId;
        int level;
        int size;
        long arrData;
    }

    static final class WarCandidate {
        long warBase;
        int warState;
        long endEpoch;
        int attacksPerMember;
        ClanCandidate ourClan;
        ClanCandidate oppClan;
        long v1Begin;
        long v1End;
        int validMemberScore;
    }

    static final class AttackEvent {
        int orderIndex;
        long timeVal;
        String atkClan;
        String atkTag;
        String atkName;
        String defClan;
        String defTag;
        String defName;
        int stars;
        int newStars;
        int pct;
        int dur;
    }

    static final class MemberAttack {
        int order;
        int defenderPos;
        String defenderTag;
        String defenderName;
        int destruction;
        int stars;
        int newStars;
        int duration;
    }

    static final class BestDefense {
        int stars;
        int destruction;
    }

    static final class MemberInfo {
        int pos;
        String tag;
        String name;
        int th;
        int atkUsedRaw;
        final List<MemberAttack> attacks = new ArrayList<MemberAttack>();
        BestDefense bestDef;
    }

    /** 封装 /proc/<pid>/mem 的轻量随机只读器（零大数组常驻，仅复用小缓冲） */
    static final class ProcMem {
        final FileChannel ch;
        final List<Region> regions;
        final ByteBuffer smallBuf = ByteBuffer.allocate(256);

        ProcMem(FileChannel ch, List<Region> regions) {
            this.ch = ch;
            this.regions = regions;
        }

        boolean isMapped(long addr, int len) {
            if (addr <= 0x100000000L || len <= 0) return false;
            for (int i = 0; i < regions.size(); i++) {
                Region r = regions.get(i);
                if (addr >= r.start && (addr + len) <= r.end) return true;
            }
            return false;
        }

        byte[] readExact(long addr, int len) {
            if (addr <= 0x100000000L || len <= 0 || len > 4096) return null;
            if (!isMapped(addr, len)) return null;
            ByteBuffer bb = (len <= smallBuf.capacity()) ? smallBuf : ByteBuffer.allocate(len);
            bb.clear();
            bb.limit(len);
            try {
                int got = 0;
                while (got < len) {
                    int n = ch.read(bb, addr + got);
                    if (n <= 0) return null;
                    got += n;
                }
                byte[] out = new byte[len];
                bb.flip();
                bb.get(out, 0, len);
                return out;
            } catch (Exception e) {
                return null;
            }
        }

        int readI32(long addr) {
            byte[] b = readExact(addr, 4);
            if (b == null) return -1;
            return getI32LE(b, 0);
        }

        long readU32(long addr) {
            byte[] b = readExact(addr, 4);
            if (b == null) return -1L;
            return getI32LE(b, 0) & 0xffffffffL;
        }

        long readU64(long addr) {
            byte[] b = readExact(addr, 8);
            if (b == null) return 0L;
            return getU64LE(b, 0);
        }

        String readScString(long addr) {
            byte[] hdr = readExact(addr, 16);
            if (hdr == null) return "";
            int len = getI32LE(hdr, 4);
            if (len <= 0 || len > 192) return "";
            if (len <= 7) {
                return decodeCleanUtf8(hdr, 8, len);
            }
            long ptr = getU64LE(hdr, 8);
            byte[] sb = readExact(ptr, len);
            if (sb == null) return "";
            return decodeCleanUtf8(sb, 0, len);
        }

        String readLogicLongTag(long ptr) {
            byte[] b = readExact(ptr, 8);
            if (b == null) return "";
            long hi = getI32LE(b, 0) & 0xffffffffL;
            long lo = getI32LE(b, 4) & 0xffffffffL;
            return decodeTag(hi, lo);
        }
    }

    public static void main(String[] args) {
        if (args != null && args.length >= 1 && "--self-test".equals(args[0])) {
            runSelfTest();
            return;
        }
        if (args != null && args.length >= 2 && "--clan".equals(args[0])) {
            try {
                int clanPid = Integer.parseInt(args[1].trim());
                String expectedTag = args.length >= 3 ? args[2].trim().toUpperCase(Locale.ROOT) : "";
                if (!expectedTag.isEmpty() && expectedTag.charAt(0) != '#') {
                    expectedTag = "#" + expectedTag;
                }
                System.out.println(readClanRosterFromPid(clanPid, expectedTag, System.currentTimeMillis()));
            } catch (Throwable t) {
                printError(t.getClass().getSimpleName() + ": " + (t.getMessage() == null ? "" : t.getMessage()));
            }
            return;
        }
        if (args != null && args.length >= 2 && "--warlog".equals(args[0])) {
            try {
                int wlPid = Integer.parseInt(args[1].trim());
                System.out.println(readWarLogFromPid(wlPid, System.currentTimeMillis()));
            } catch (Throwable t) {
                printError(t.getClass().getSimpleName() + ": " + (t.getMessage() == null ? "" : t.getMessage()));
            }
            return;
        }
        if (args != null && args.length >= 2 && "--raid".equals(args[0])) {
            try {
                int rdPid = Integer.parseInt(args[1].trim());
                System.out.println(readCapitalRaidFromPid(rdPid, System.currentTimeMillis()));
            } catch (Throwable t) {
                printError(t.getClass().getSimpleName() + ": " + (t.getMessage() == null ? "" : t.getMessage()));
            }
            return;
        }
        if (args != null && args.length >= 2 && "--clan-all".equals(args[0])) {
            long t0 = System.currentTimeMillis();
            try {
                int pid = Integer.parseInt(args[1].trim());
                String expectedTag = args.length >= 3 ? args[2].trim().toUpperCase(Locale.ROOT) : "";
                if (!expectedTag.isEmpty() && expectedTag.charAt(0) != '#') {
                    expectedTag = "#" + expectedTag;
                }
                String rosterJson;
                try { rosterJson = readClanRosterFromPid(pid, expectedTag, t0); }
                catch (Throwable t) { rosterJson = "{\"ok\":false,\"error\":\"" + jsonEscape(t.getClass().getSimpleName() + ": " + (t.getMessage() == null ? "" : t.getMessage())) + "\"}"; }
                String warlogJson;
                try { warlogJson = readWarLogFromPid(pid, t0); }
                catch (Throwable t) { warlogJson = "{\"ok\":false,\"error\":\"" + jsonEscape(t.getClass().getSimpleName() + ": " + (t.getMessage() == null ? "" : t.getMessage())) + "\"}"; }
                String raidJson;
                try { raidJson = readCapitalRaidFromPid(pid, t0); }
                catch (Throwable t) { raidJson = "{\"ok\":false,\"error\":\"" + jsonEscape(t.getClass().getSimpleName() + ": " + (t.getMessage() == null ? "" : t.getMessage())) + "\"}"; }
                System.out.println("{\"ok\":true,\"elapsed_ms\":" + (System.currentTimeMillis() - t0)
                    + ",\"roster\":" + rosterJson
                    + ",\"warlog\":" + warlogJson
                    + ",\"raid\":" + raidJson + "}");
            } catch (Throwable t) {
                printError(t.getClass().getSimpleName() + ": " + (t.getMessage() == null ? "" : t.getMessage()));
            }
            return;
        }
        if (args != null && args.length >= 2 && "--session".equals(args[0])) {
            try {
                int sPid = Integer.parseInt(args[1].trim());
                runSessionLoop(sPid);
            } catch (Throwable t) {
                printError(t.getClass().getSimpleName() + ": " + (t.getMessage() == null ? "" : t.getMessage()));
            }
            return;
        }
        if (args != null && args.length >= 2 && "--rankings".equals(args[0])) {
            try {
                int rkPid = Integer.parseInt(args[1].trim());
                String boardType = args.length >= 3 ? args[2].trim() : "clan";
                if ("all".equals(boardType)) {
                    System.out.println(readAllRankingsFromPid(rkPid, System.currentTimeMillis()));
                } else if ("player".equals(boardType) || "builderPlayer".equals(boardType)) {
                    System.out.println(readPlayerRankingsFromPid(rkPid, boardType, System.currentTimeMillis()));
                } else {
                    System.out.println(readRankingsFromPid(rkPid, boardType, System.currentTimeMillis()));
                }
            } catch (Throwable t) {
                printError(t.getClass().getSimpleName() + ": " + (t.getMessage() == null ? "" : t.getMessage()));
            }
            return;
        }
        if (args != null && args.length >= 3 && "--probe".equals(args[0])) {
            try {
                int probePid = Integer.parseInt(args[1].trim());
                System.out.println(probeKeywordStreaming(probePid, args[2]));
            } catch (Throwable t) {
                printError(t.getClass().getSimpleName() + ": " + (t.getMessage() == null ? "" : t.getMessage()));
            }
            return;
        }
        long t0 = System.currentTimeMillis();
        if (args == null || args.length < 1) {
            printError("缺少 PID 参数");
            return;
        }
        int pid;
        try {
            pid = Integer.parseInt(args[0].trim());
        } catch (Exception e) {
            printError("无效 PID: " + args[0]);
            return;
        }

        try {
            String json = readWarFromPid(pid, t0);
            System.out.println(json);
        } catch (Throwable t) {
            printError(t.getClass().getSimpleName() + ": " + (t.getMessage() == null ? "" : t.getMessage()));
        }
    }

    /**
     * 长驻单进程会话模式（--session <pid>）：
     * 从 stdin 逐行接收指令，停留在当前游戏页面时立即读取对应数据，再切换到下一页，
     * 全程只启动 1 次 app_process64 JVM，既不丢内存也不触发云手机 LMK 杀游戏。
     */
    private static void runSessionLoop(int pid) throws Exception {
        BufferedReader br = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        String line;
        while ((line = br.readLine()) != null) {
            String cmd = line.trim();
            if (cmd.isEmpty()) continue;
            if ("quit".equalsIgnoreCase(cmd) || "exit".equalsIgnoreCase(cmd)) break;
            long t0 = System.currentTimeMillis();
            String out;
            try {
                if (cmd.startsWith("clan")) {
                    String expectedTag = cmd.length() > 4 ? cmd.substring(4).trim().toUpperCase(Locale.ROOT) : "";
                    if (!expectedTag.isEmpty() && expectedTag.charAt(0) != '#') {
                        expectedTag = "#" + expectedTag;
                    }
                    out = readClanRosterFromPid(pid, expectedTag, t0);
                } else if ("warlog".equals(cmd)) {
                    out = readWarLogFromPid(pid, t0);
                } else if ("raid".equals(cmd)) {
                    out = readCapitalRaidFromPid(pid, t0);
                } else if (cmd.startsWith("rank")) {
                    String boardType = cmd.length() > 4 ? cmd.substring(4).trim() : "clan";
                    if ("player".equals(boardType) || "builderPlayer".equals(boardType)) {
                        out = readPlayerRankingsFromPid(pid, boardType, t0);
                    } else {
                        out = readRankingsFromPid(pid, boardType, t0);
                    }
                } else {
                    out = "{\"ok\":false,\"error\":\"未知指令: " + jsonEscape(cmd) + "\"}";
                }
            } catch (Throwable t) {
                out = "{\"ok\":false,\"error\":\"" + jsonEscape(t.getClass().getSimpleName() + ": " + (t.getMessage() == null ? "" : t.getMessage())) + "\"}";
            }
            System.out.println(out);
            System.out.flush();
        }
    }

    /**
     * 只读流式结构探测（用于在新界面如部落详情/突袭/联赛/排行榜上快速定位 C++ 结构体偏移，峰值内存 < 6MB）。
     * 用法：WarMemReader --probe <pid> <utf8_keyword>
     */
    private static String probeKeywordStreaming(int pid, String keyword) throws Exception {
        byte[] needle = keyword.getBytes(StandardCharsets.UTF_8);
        if (needle.length < 2 || needle.length > 64) {
            return "{\"ok\":false,\"error\":\"keyword 长度需在 2..64 字节之间\"}";
        }
        List<Region> regions = parseHeapRegions(pid);
        if (regions.isEmpty()) return "{\"ok\":false,\"error\":\"未找到可读堆区域\"}";

        RandomAccessFile raf = null;
        try {
            raf = new RandomAccessFile("/proc/" + pid + "/mem", "r");
            ProcMem mem = new ProcMem(raf.getChannel(), regions);
            byte[] streamBuf = new byte[STREAM_BUF_BYTES + OVERLAP_BYTES];
            ByteBuffer bb = ByteBuffer.wrap(streamBuf);

            List<Long> strAddrs = new ArrayList<Long>();
            for (int ri = 0; ri < regions.size() && strAddrs.size() < 24; ri++) {
                Region r = regions.get(ri);
                long pos = r.start;
                while (pos < r.end && strAddrs.size() < 24) {
                    int want = (int) Math.min(STREAM_BUF_BYTES + OVERLAP_BYTES, r.end - pos);
                    int got = readChunk(mem.ch, pos, want, bb);
                    if (got < needle.length) break;
                    int limit = got - needle.length;
                    for (int off = 0; off <= limit && strAddrs.size() < 24; off++) {
                        if (streamBuf[off] != needle[0]) continue;
                        boolean eq = true;
                        for (int k = 1; k < needle.length; k++) {
                            if (streamBuf[off + k] != needle[k]) { eq = false; break; }
                        }
                        if (eq) strAddrs.add(pos + off);
                    }
                    if (pos + got >= r.end) break;
                    pos += STREAM_BUF_BYTES;
                }
            }

            Map<Long, Boolean> addrSet = new HashMap<Long, Boolean>();
            for (Long a : strAddrs) addrSet.put(a, Boolean.TRUE);
            List<Long> ptrRefs = new ArrayList<Long>();
            if (!addrSet.isEmpty()) {
                for (int ri = 0; ri < regions.size() && ptrRefs.size() < 16; ri++) {
                    Region r = regions.get(ri);
                    long pos = r.start;
                    while (pos < r.end && ptrRefs.size() < 16) {
                        int want = (int) Math.min(STREAM_BUF_BYTES + OVERLAP_BYTES, r.end - pos);
                        int got = readChunk(mem.ch, pos, want, bb);
                        if (got < 8) break;
                        int limit = got - 8;
                        for (int off = 0; off <= limit && ptrRefs.size() < 16; off += 8) {
                            long v = getU64LE(streamBuf, off);
                            if (addrSet.containsKey(v)) ptrRefs.add(pos + off);
                        }
                        if (pos + got >= r.end) break;
                        pos += STREAM_BUF_BYTES;
                    }
                }
            }

            StringBuilder sb = new StringBuilder(4096);
            sb.append("{\"ok\":true,\"keyword\":\"").append(jsonEscape(keyword)).append('"');
            sb.append(",\"str_hits\":[");
            for (int i = 0; i < strAddrs.size(); i++) {
                if (i > 0) sb.append(',');
                sb.append("\"0x").append(Long.toHexString(strAddrs.get(i))).append('"');
            }
            sb.append("],\"ptr_refs\":[");
            for (int i = 0; i < ptrRefs.size(); i++) {
                if (i > 0) sb.append(',');
                long ref = ptrRefs.get(i);
                sb.append("{\"ref\":\"0x").append(Long.toHexString(ref)).append("\",\"u32_window\":[");
                byte[] win = mem.readExact(ref - 0x20L, 0x80);
                if (win != null) {
                    for (int o = 0; o < 0x80; o += 4) {
                        if (o > 0) sb.append(',');
                        sb.append(getI32LE(win, o));
                    }
                }
                sb.append("]}");
            }
            sb.append("]}");
            return sb.toString();
        } finally {
            if (raf != null) try { raf.close(); } catch (Exception ignore) {}
        }
    }

    /**
     * 只读流式提取「我的部落 & 50 人成员名单」（零 vtable 依赖，峰值内存 < 6MB）。
     * 已在 MuMu 12 国服实证锁定：
     *   - LogicArrayList<AllianceMemberEntry*>: +0x10 dataPtr, +0x18 size, +0x1c cap
     *   - AllianceMemberEntry: +0x28 avatarId, +0x30 homeId, +0x38 name*, +0x40 role,
     *       +0x44 expLevel, +0x50 trophies, +0x54 bbTrophies, +0x58 donations,
     *       +0x5c donationsReceived, +0x60 clanRank, +0x64 prevClanRank, +0x70 thRaw, +0xb8 == -1
     *   - AllianceFullEntry: +0x18 AllianceHeaderEntry*, +0x20 memberList*
     *   - AllianceHeaderEntry: +0x00 clanId, +0x08 name*, +0x10 badgeId, +0x14 typeCode,
     *       +0x18 membersCount, +0x1c clanPoints, +0x20 clanBuilderBasePoints,
     *       +0x24 requiredTrophies, +0x34 warWinStreak, +0x38 warWins, +0x3c warLosses,
     *       +0x40 warTies, +0x48 clanLevel, +0x68 isWarLogPublic, +0x9c prosperity
     */
    private static String readClanRosterFromPid(int pid, String expectedTag, long t0) throws Exception {
        List<Region> regions = parseHeapRegions(pid);
        if (regions.isEmpty()) return "{\"ok\":false,\"error\":\"未找到可读堆区域\"}";

        RandomAccessFile raf = null;
        try {
            raf = new RandomAccessFile("/proc/" + pid + "/mem", "r");
            ProcMem mem = new ProcMem(raf.getChannel(), regions);
            byte[] streamBuf = new byte[STREAM_BUF_BYTES + OVERLAP_BYTES];
            ByteBuffer bb = ByteBuffer.wrap(streamBuf);

            long bestListAddr = 0L;
            long bestDataPtr = 0L;
            int bestSize = 0;

            for (int ri = 0; ri < regions.size(); ri++) {
                Region r = regions.get(ri);
                long pos = r.start;
                while (pos < r.end) {
                    int want = (int) Math.min(STREAM_BUF_BYTES + OVERLAP_BYTES, r.end - pos);
                    int got = readChunk(mem.ch, pos, want, bb);
                    if (got < 0x20) break;
                    int lim = got - 0x20;
                    for (int off = 0; off <= lim; off += 8) {
                        int sz = getI32LE(streamBuf, off + 0x18);
                        int cap = getI32LE(streamBuf, off + 0x1c);
                        if (sz < 1 || sz > 50 || cap < sz || cap > 64) continue;
                        long dataPtr = getU64LE(streamBuf, off + 0x10);
                        if (dataPtr < 0x100000000L || dataPtr > 0x7fffffffffffL || (dataPtr & 7L) != 0L) continue;
                        byte[] arrFirst = mem.readExact(dataPtr, 8);
                        if (arrFirst == null) continue;
                        long m0 = getU64LE(arrFirst, 0);
                        if (!looksLikeClanMember(mem, m0)) continue;
                        if (sz >= 2) {
                            byte[] arrSecond = mem.readExact(dataPtr + 8L, 8);
                            if (arrSecond == null || !looksLikeClanMember(mem, getU64LE(arrSecond, 0))) continue;
                        }
                        if (sz > bestSize) {
                            bestSize = sz;
                            bestListAddr = pos + off;
                            bestDataPtr = dataPtr;
                        }
                    }
                    if (pos + got >= r.end) break;
                    pos += STREAM_BUF_BYTES;
                }
            }

            if (bestListAddr == 0L || bestSize <= 0) {
                return "{\"ok\":false,\"error\":\"未在内存中定位到部落成员列表（请先打开游戏内「我的部落」页面）\"}";
            }

            // 读取最多 50 位成员
            byte[] ptrsBuf = mem.readExact(bestDataPtr, bestSize * 8);
            if (ptrsBuf == null) return "{\"ok\":false,\"error\":\"成员指针数组读取失败\"}";

            StringBuilder membersJson = new StringBuilder(bestSize * 160);
            membersJson.append('[');
            int validCount = 0;
            for (int i = 0; i < bestSize; i++) {
                long mp = getU64LE(ptrsBuf, i * 8);
                byte[] mb = mem.readExact(mp, 0xc0);
                if (mb == null) continue;
                String tag = mem.readLogicLongTag(getU64LE(mb, 0x28));
                long namePtr = getU64LE(mb, 0x38);
                String name = namePtr > 0x100000000L ? mem.readScString(namePtr) : "";
                if (tag.isEmpty() || name.isEmpty()) continue;

                int roleCode = getI32LE(mb, 0x40);
                String roleStr = roleCode == 2 ? "leader" : roleCode == 4 ? "coLeader" : roleCode == 3 ? "admin" : "member";
                int expLevel = getI32LE(mb, 0x44);
                int leagueTierRaw = getI32LE(mb, 0x4c);
                int leagueTierId = (leagueTierRaw >= 0 && leagueTierRaw <= 36) ? leagueTierRaw : 0;
                int trophies = getI32LE(mb, 0x50);
                int bbTrophies = getI32LE(mb, 0x54);
                int donations = getI32LE(mb, 0x58);
                int donationsRec = getI32LE(mb, 0x5c);
                int clanRank = getI32LE(mb, 0x60);
                int prevRank = getI32LE(mb, 0x64);
                int thRaw = getI32LE(mb, 0x70);
                int th = (thRaw >= 0 && thRaw <= 24) ? (thRaw + 1) : 0;

                if (validCount > 0) membersJson.append(',');
                membersJson.append('{');
                membersJson.append("\"tag\":\"").append(jsonEscape(tag)).append('"');
                membersJson.append(",\"name\":\"").append(jsonEscape(name)).append('"');
                membersJson.append(",\"role\":\"").append(roleStr).append('"');
                membersJson.append(",\"expLevel\":").append(expLevel);
                membersJson.append(",\"townHallLevel\":").append(th);
                membersJson.append(",\"leagueTierId\":").append(leagueTierId);
                membersJson.append(",\"trophies\":").append(trophies);
                membersJson.append(",\"builderBaseTrophies\":").append(bbTrophies);
                membersJson.append(",\"donations\":").append(donations);
                membersJson.append(",\"donationsReceived\":").append(donationsRec);
                membersJson.append(",\"clanRank\":").append(clanRank);
                membersJson.append(",\"previousClanRank\":").append(prevRank);
                membersJson.append('}');
                validCount++;
            }
            membersJson.append(']');

            // 反查父对象 AllianceFullEntry (+0x20 == bestListAddr, hdrPtr 在 off-8 / off-16 / off-24)
            String clanTag = "";
            String clanName = "";
            String clanType = "inviteOnly";
            long badgeId = 0L;
            int clanLevel = 0;
            int clanPoints = 0;
            int clanBbPoints = 0;
            int requiredTrophies = 0;
            int warWinStreak = 0;
            int warWins = 0;
            int warLosses = 0;
            int warTies = 0;
            int warLeagueId = 0;
            int clanCapitalPoints = 0;
            boolean isWarLogPublic = true;
            int prosperity = 0;
            int membersCount = validCount;
            outer:
            for (int ri = 0; ri < regions.size(); ri++) {
                Region r = regions.get(ri);
                long pos = r.start;
                while (pos < r.end) {
                    int want = (int) Math.min(STREAM_BUF_BYTES + OVERLAP_BYTES, r.end - pos);
                    int got = readChunk(mem.ch, pos, want, bb);
                    if (got < 0x20) break;
                    int lim = got - 0x08;
                    for (int off = 8; off <= lim; off += 8) {
                        if (getU64LE(streamBuf, off) != bestListAddr) continue;
                        for (int back = 8; back <= 24; back += 8) {
                            if (off - back < 0) continue;
                            long hdrPtr = getU64LE(streamBuf, off - back);
                            byte[] hb = mem.readExact(hdrPtr, 0xa4);
                            if (hb == null) continue;
                            int lvl = getI32LE(hb, 0x48);
                            int typeCode = getI32LE(hb, 0x14);
                            if (lvl < 1 || lvl > 60 || typeCode < 1 || typeCode > 3) continue;
                            String t = mem.readLogicLongTag(getU64LE(hb, 0x00));
                            long nPtr = getU64LE(hb, 0x08);
                            String n = nPtr > 0x100000000L ? mem.readScString(nPtr) : "";
                            if (t.length() >= 4 && t.charAt(0) == '#' && !n.isEmpty()) {
                                clanTag = t;
                                clanName = n;
                                badgeId = getI32LE(hb, 0x10) & 0xffffffffL;
                                clanType = typeCode == 1 ? "open" : typeCode == 3 ? "closed" : "inviteOnly";
                                membersCount = getI32LE(hb, 0x18);
                                clanPoints = getI32LE(hb, 0x1c);
                                clanBbPoints = getI32LE(hb, 0x20);
                                requiredTrophies = getI32LE(hb, 0x24);
                                warWinStreak = getI32LE(hb, 0x34);
                                warWins = getI32LE(hb, 0x38);
                                warLosses = getI32LE(hb, 0x3c);
                                warTies = getI32LE(hb, 0x40);
                                clanLevel = lvl;
                                int wlId = getI32LE(hb, 0x70);
                                warLeagueId = (wlId >= 0 && wlId <= 18) ? wlId : 0;
                                int capPts = getI32LE(hb, 0x78);
                                clanCapitalPoints = (capPts >= 0 && capPts <= 100000) ? capPts : 0;
                                isWarLogPublic = (hb[0x68] & 1) != 0;
                                prosperity = getI32LE(hb, 0x9c);
                                break outer;
                            }
                        }
                    }
                    if (pos + got >= r.end) break;
                    pos += STREAM_BUF_BYTES;
                }
            }

            // 兜底：若反查未命中，直接按 AllianceHeaderEntry 签名扫描
            if (clanTag.isEmpty()) {
                int bestScore = -1;
                boolean exactMatched = false;
                for (int ri = 0; ri < regions.size() && !exactMatched; ri++) {
                    Region r = regions.get(ri);
                    long pos = r.start;
                    while (pos < r.end && !exactMatched) {
                        int want = (int) Math.min(STREAM_BUF_BYTES + OVERLAP_BYTES, r.end - pos);
                        int got = readChunk(mem.ch, pos, want, bb);
                        if (got < 0xa0) break;
                        int lim = got - 0xa0;
                        for (int off = 0; off <= lim; off += 8) {
                            int typeCode = getI32LE(streamBuf, off + 0x14);
                            if (typeCode < 1 || typeCode > 3) continue;
                            int mCnt = getI32LE(streamBuf, off + 0x18);
                            if (mCnt != validCount) continue;
                            int lvl = getI32LE(streamBuf, off + 0x48);
                            if (lvl < 1 || lvl > 60) continue;
                            int pts = getI32LE(streamBuf, off + 0x1c);
                            if (pts < 0 || pts > 200000) continue;
                            int bbPts = getI32LE(streamBuf, off + 0x20);
                            if (bbPts < 0 || bbPts > 200000) continue;
                            int wins = getI32LE(streamBuf, off + 0x38);
                            if (wins < 0 || wins > 20000) continue;
                            int losses = getI32LE(streamBuf, off + 0x3c);
                            if (losses < 0 || losses > 20000) continue;
                            int ties = getI32LE(streamBuf, off + 0x40);
                            if (ties < 0 || ties > 5000) continue;
                            long badge = getI32LE(streamBuf, off + 0x10) & 0xffffffffL;
                            if (badge <= 0x10000000L) continue;

                            String t = mem.readLogicLongTag(getU64LE(streamBuf, off + 0x00));
                            if (t.length() < 4 || t.charAt(0) != '#') continue;
                            long nPtr = getU64LE(streamBuf, off + 0x08);
                            String n = nPtr > 0x100000000L ? mem.readScString(nPtr) : "";
                            if (n.isEmpty()) continue;

                            int prosp = getI32LE(streamBuf, off + 0x9c);
                            int reqTr = getI32LE(streamBuf, off + 0x24);
                            int streak = getI32LE(streamBuf, off + 0x34);
                            boolean logPub = (streamBuf[off + 0x68] & 1) != 0;
                            int candScore = (prosp > 0 ? prosp : 0) + wins * 10;
                            boolean isExact = !expectedTag.isEmpty() && expectedTag.equals(t);
                            if (isExact || candScore > bestScore) {
                                clanTag = t;
                                clanName = n;
                                badgeId = badge;
                                clanType = typeCode == 1 ? "open" : typeCode == 3 ? "closed" : "inviteOnly";
                                membersCount = mCnt;
                                clanPoints = pts;
                                clanBbPoints = bbPts;
                                requiredTrophies = reqTr;
                                warWinStreak = streak;
                                warWins = wins;
                                warLosses = losses;
                                warTies = ties;
                                clanLevel = lvl;
                                int wlId = getI32LE(streamBuf, off + 0x70);
                                warLeagueId = (wlId >= 0 && wlId <= 18) ? wlId : 0;
                                int capPts = getI32LE(streamBuf, off + 0x78);
                                clanCapitalPoints = (capPts >= 0 && capPts <= 100000) ? capPts : 0;
                                isWarLogPublic = logPub;
                                prosperity = prosp;
                                bestScore = candScore;
                                if (isExact) {
                                    exactMatched = true;
                                    break;
                                }
                            }
                        }
                        if (pos + got >= r.end) break;
                        pos += STREAM_BUF_BYTES;
                    }
                }
            }

            long elapsedMs = System.currentTimeMillis() - t0;
            StringBuilder sb = new StringBuilder(membersJson.length() + 512);
            sb.append("{\"ok\":true,\"source\":\"memory\",\"elapsed_ms\":").append(elapsedMs);
            sb.append(",\"clan_tag\":\"").append(jsonEscape(clanTag)).append('"');
            sb.append(",\"clan\":{\"tag\":\"").append(jsonEscape(clanTag)).append('"');
            sb.append(",\"name\":\"").append(jsonEscape(clanName)).append('"');
            sb.append(",\"type\":\"").append(clanType).append('"');
            sb.append(",\"badgeId\":").append(badgeId);
            sb.append(",\"clanLevel\":").append(clanLevel > 0 ? clanLevel : 1);
            sb.append(",\"clanPoints\":").append(clanPoints);
            sb.append(",\"clanBuilderBasePoints\":").append(clanBbPoints);
            sb.append(",\"requiredTrophies\":").append(requiredTrophies);
            sb.append(",\"warWinStreak\":").append(warWinStreak);
            sb.append(",\"warWins\":").append(warWins);
            sb.append(",\"warLosses\":").append(warLosses);
            sb.append(",\"warTies\":").append(warTies);
            sb.append(",\"warLeagueId\":").append(warLeagueId);
            sb.append(",\"clanCapitalPoints\":").append(clanCapitalPoints);
            sb.append(",\"isWarLogPublic\":").append(isWarLogPublic);
            sb.append(",\"prosperity\":").append(prosperity);
            sb.append(",\"members\":").append(membersCount > 0 ? membersCount : validCount);
            sb.append('}');
            sb.append(",\"members\":").append(membersJson);
            sb.append('}');
            return sb.toString();
        } finally {
            if (raf != null) try { raf.close(); } catch (Exception ignore) {}
        }
    }

    /**
     * 只读流式提取部落历史对战日志（War Log）。
     * 已在 MuMu 12 国服「常规部落对战」实证锁定 AllianceWarLogEntry 结构：
     *   +0x00 ourTag*, +0x08 -1, +0x0c ourNameLen, +0x10 ourNameUtf8*, +0x18 ourBadgeId, +0x1c ourLevel,
     *   +0x28 oppTag*, +0x30 -1, +0x34 oppNameLen, +0x38 oppNameUtf8*, +0x40 oppBadgeId, +0x44 oppLevel,
     *   +0x48 secAgo, +0x58 ourStars, +0x5c oppStars, +0x60 ourDestSum, +0x64 oppDestSum, +0x88 teamSize
     */
    private static String readWarLogFromPid(int pid, long t0) throws Exception {
        List<Region> regions = parseHeapRegions(pid);
        if (regions.isEmpty()) return "{\"ok\":false,\"error\":\"未找到可读堆区域\"}";

        RandomAccessFile raf = null;
        try {
            raf = new RandomAccessFile("/proc/" + pid + "/mem", "r");
            ProcMem mem = new ProcMem(raf.getChannel(), regions);
            byte[] streamBuf = new byte[STREAM_BUF_BYTES + OVERLAP_BYTES];
            ByteBuffer bb = ByteBuffer.wrap(streamBuf);

            long nowSec = System.currentTimeMillis() / 1000L;
            Map<String, Integer> dedupSec = new HashMap<String, Integer>();
            Map<String, String> dedupJson = new HashMap<String, String>();
            String mainClanTag = "";

            for (int ri = 0; ri < regions.size(); ri++) {
                Region r = regions.get(ri);
                long pos = r.start;
                while (pos < r.end) {
                    int want = (int) Math.min(STREAM_BUF_BYTES + OVERLAP_BYTES, r.end - pos);
                    int got = readChunk(mem.ch, pos, want, bb);
                    if (got < 0x90) break;
                    int lim = got - 0x90;
                    for (int off = 0; off <= lim; off += 8) {
                        if (getI32LE(streamBuf, off + 0x08) != -1) continue;
                        if (getI32LE(streamBuf, off + 0x30) != -1) continue;
                        int ourNameLen = getI32LE(streamBuf, off + 0x0c);
                        int oppNameLen = getI32LE(streamBuf, off + 0x34);
                        if (ourNameLen < 1 || ourNameLen > 64 || oppNameLen < 1 || oppNameLen > 64) continue;
                        long ourBadge = getI32LE(streamBuf, off + 0x18) & 0xffffffffL;
                        long oppBadge = getI32LE(streamBuf, off + 0x40) & 0xffffffffL;
                        if (ourBadge <= 0x10000000L || oppBadge <= 0x10000000L) continue;
                        int ourLvl = getI32LE(streamBuf, off + 0x1c);
                        int oppLvl = getI32LE(streamBuf, off + 0x44);
                        if (ourLvl < 1 || ourLvl > 60 || oppLvl < 1 || oppLvl > 60) continue;
                        int secAgo = getI32LE(streamBuf, off + 0x48);
                        if (secAgo < 0 || secAgo > 315360000) continue;
                        int teamSize = getI32LE(streamBuf, off + 0x88);
                        if (teamSize < 5 || teamSize > 50 || (teamSize % 5) != 0) continue;
                        int ourStars = getI32LE(streamBuf, off + 0x58);
                        int oppStars = getI32LE(streamBuf, off + 0x5c);
                        if (ourStars < 0 || ourStars > teamSize * 3 || oppStars < 0 || oppStars > teamSize * 3) continue;
                        int ourDestSum = getI32LE(streamBuf, off + 0x60);
                        int oppDestSum = getI32LE(streamBuf, off + 0x64);
                        if (ourDestSum < 0 || ourDestSum > teamSize * 100 || oppDestSum < 0 || oppDestSum > teamSize * 100) continue;

                        String ourTag = mem.readLogicLongTag(getU64LE(streamBuf, off + 0x00));
                        if (ourTag.length() < 4 || ourTag.charAt(0) != '#') continue;
                        String oppTag = mem.readLogicLongTag(getU64LE(streamBuf, off + 0x28));
                        if (oppTag.length() < 4 || oppTag.charAt(0) != '#') continue;

                        String ourName = readUtf8Printable(mem, getU64LE(streamBuf, off + 0x10), ourNameLen);
                        if (ourName == null || ourName.isEmpty()) continue;
                        String oppName = readUtf8Printable(mem, getU64LE(streamBuf, off + 0x38), oppNameLen);
                        if (oppName == null || oppName.isEmpty()) continue;

                        if (mainClanTag.isEmpty()) mainClanTag = ourTag;
                        String dk = oppTag + "_" + (secAgo / 600);
                        if (dedupJson.containsKey(dk)) continue;

                        long endEpoch = nowSec - secAgo;
                        double ourDest = Math.round((ourDestSum * 100.0) / teamSize) / 100.0;
                        double oppDest = Math.round((oppDestSum * 100.0) / teamSize) / 100.0;
                        String result = ourStars > oppStars ? "win"
                            : (ourStars < oppStars ? "lose"
                            : (ourDest > oppDest ? "win"
                            : (ourDest < oppDest ? "lose" : "tie")));

                        StringBuilder it = new StringBuilder(256);
                        it.append("{\"endEpoch\":").append(endEpoch);
                        it.append(",\"result\":\"").append(result).append('"');
                        it.append(",\"teamSize\":").append(teamSize);
                        it.append(",\"clan\":{\"tag\":\"").append(jsonEscape(ourTag)).append('"');
                        it.append(",\"name\":\"").append(jsonEscape(ourName)).append('"');
                        it.append(",\"badgeId\":").append(ourBadge);
                        it.append(",\"clanLevel\":").append(ourLvl);
                        it.append(",\"stars\":").append(ourStars);
                        it.append(",\"destructionPercentage\":").append(ourDest).append('}');
                        it.append(",\"opponent\":{\"tag\":\"").append(jsonEscape(oppTag)).append('"');
                        it.append(",\"name\":\"").append(jsonEscape(oppName)).append('"');
                        it.append(",\"badgeId\":").append(oppBadge);
                        it.append(",\"clanLevel\":").append(oppLvl);
                        it.append(",\"stars\":").append(oppStars);
                        it.append(",\"destructionPercentage\":").append(oppDest).append('}');
                        it.append('}');
                        dedupSec.put(dk, secAgo);
                        dedupJson.put(dk, it.toString());
                    }
                    if (pos + got >= r.end) break;
                    pos += STREAM_BUF_BYTES;
                }
            }

            if (dedupJson.isEmpty()) {
                return "{\"ok\":false,\"error\":\"未在内存中定位到部落对战日志（请先打开游戏内「部落对战日志」）\"}";
            }

            List<String> keys = new ArrayList<String>(dedupJson.keySet());
            Collections.sort(keys, new Comparator<String>() {
                @Override
                public int compare(String a, String b) {
                    return Integer.compare(dedupSec.get(a), dedupSec.get(b));
                }
            });
            int outCnt = Math.min(keys.size(), 60);
            StringBuilder sb = new StringBuilder(outCnt * 260 + 128);
            sb.append("{\"ok\":true,\"source\":\"memory\",\"elapsed_ms\":").append(System.currentTimeMillis() - t0);
            sb.append(",\"clan_tag\":\"").append(jsonEscape(mainClanTag)).append('"');
            sb.append(",\"count\":").append(outCnt);
            sb.append(",\"items\":[");
            for (int i = 0; i < outCnt; i++) {
                if (i > 0) sb.append(',');
                sb.append(dedupJson.get(keys.get(i)));
            }
            sb.append("]}");
            return sb.toString();
        } finally {
            if (raf != null) try { raf.close(); } catch (Exception ignore) {}
        }
    }

    private static String readUtf8Printable(ProcMem mem, long addr, int len) {
        if (addr < 0x100000000L || addr > 0x7fffffffffffL || len <= 0 || len > 128) return null;
        byte[] b = mem.readExact(addr, len);
        if (b == null) return null;
        String s = new String(b, StandardCharsets.UTF_8);
        if (s.isEmpty()) return null;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c < 0x20 || c == '\uFFFD') return null;
        }
        return s;
    }

    /**
     * 只读流式提取都城突袭周末（Raid Weekend）概况。
     * 已在 MuMu 12 国服「突袭周末信息」实证锁定 CapitalRaidSeason 结构：
     *   +0x10 startEpoch (u32), +0x14 endEpoch (u32, end - start == 259200),
     *   +0x18 summaryPtr* -> (+0x00 participants, +0x04 totalAttacks, +0x10 capitalTotalLoot,
     *                         +0x14 offensiveReward, +0x18 defensiveReward),
     *   +0x2c newCapitalPoints (u32)
     */
    private static String readCapitalRaidFromPid(int pid, long t0) throws Exception {
        List<Region> regions = parseHeapRegions(pid);
        if (regions.isEmpty()) return "{\"ok\":false,\"error\":\"未找到可读堆区域\"}";

        RandomAccessFile raf = null;
        try {
            raf = new RandomAccessFile("/proc/" + pid + "/mem", "r");
            ProcMem mem = new ProcMem(raf.getChannel(), regions);
            byte[] streamBuf = new byte[STREAM_BUF_BYTES + OVERLAP_BYTES];
            ByteBuffer bb = ByteBuffer.wrap(streamBuf);

            long nowSec = System.currentTimeMillis() / 1000L;
            Map<Long, String> byStart = new HashMap<Long, String>();

            for (int ri = 0; ri < regions.size(); ri++) {
                Region r = regions.get(ri);
                long pos = r.start;
                while (pos < r.end) {
                    int want = (int) Math.min(STREAM_BUF_BYTES + OVERLAP_BYTES, r.end - pos);
                    int got = readChunk(mem.ch, pos, want, bb);
                    if (got < 0x30) break;
                    int lim = got - 0x30;
                    for (int off = 0; off <= lim; off += 8) {
                        long startEpoch = getI32LE(streamBuf, off + 0x10) & 0xffffffffL;
                        long endEpoch = getI32LE(streamBuf, off + 0x14) & 0xffffffffL;
                        if (startEpoch < 1600000000L || startEpoch > 2200000000L) continue;
                        if ((endEpoch - startEpoch) != 259200L) continue;
                        if (byStart.containsKey(startEpoch)) continue;

                        long sumPtr = getU64LE(streamBuf, off + 0x18);
                        if (sumPtr < 0x100000000L || sumPtr > 0x7fffffffffffL || (sumPtr & 7L) != 0L) continue;
                        byte[] sb = mem.readExact(sumPtr, 0x20);
                        if (sb == null) continue;

                        int participants = getI32LE(sb, 0x00);
                        int totalAttacks = getI32LE(sb, 0x04);
                        int totalLoot = getI32LE(sb, 0x10);
                        int offReward = getI32LE(sb, 0x14);
                        int defReward = getI32LE(sb, 0x18);
                        if (participants < 0 || participants > 50) continue;
                        if (totalAttacks < 0 || totalAttacks > 300) continue;
                        if (totalLoot < 0 || totalLoot > 10000000) continue;
                        if (offReward < 0 || offReward > 5000 || defReward < 0 || defReward > 5000) continue;

                        int newCapPts = getI32LE(streamBuf, off + 0x2c);
                        if (newCapPts < 0 || newCapPts > 100000) newCapPts = 0;

                        String state = nowSec < endEpoch ? "ongoing" : "ended";
                        String item = "{\"seasonKey\":\"raid_" + startEpoch + '"'
                            + ",\"state\":\"" + state + '"'
                            + ",\"startEpoch\":" + startEpoch
                            + ",\"endEpoch\":" + endEpoch
                            + ",\"capitalTotalLoot\":" + totalLoot
                            + ",\"totalAttacks\":" + totalAttacks
                            + ",\"participants\":" + participants
                            + ",\"offensiveReward\":" + offReward
                            + ",\"defensiveReward\":" + defReward
                            + ",\"clanCapitalPoints\":" + newCapPts
                            + ",\"members\":[]}";
                        byStart.put(startEpoch, item);
                    }
                    if (pos + got >= r.end) break;
                    pos += STREAM_BUF_BYTES;
                }
            }

            if (byStart.isEmpty()) {
                return "{\"ok\":false,\"error\":\"未在内存中定位到都城突袭周末数据（请先打开游戏内「突袭日志」）\"}";
            }

            List<Long> keys = new ArrayList<Long>(byStart.keySet());
            Collections.sort(keys, Collections.reverseOrder());
            int outCnt = Math.min(keys.size(), 10);
            StringBuilder out = new StringBuilder(outCnt * 220 + 128);
            out.append("{\"ok\":true,\"source\":\"memory\",\"elapsed_ms\":").append(System.currentTimeMillis() - t0);
            out.append(",\"count\":").append(outCnt);
            out.append(",\"items\":[");
            for (int i = 0; i < outCnt; i++) {
                if (i > 0) out.append(',');
                out.append(byStart.get(keys.get(i)));
            }
            out.append("]}");
            return out.toString();
        } finally {
            if (raf != null) try { raf.close(); } catch (Exception ignore) {}
        }
    }

    private static boolean looksLikeClanMember(ProcMem mem, long addr) {
        if (addr < 0x100000000L || addr > 0x7fffffffffffL || (addr & 7L) != 0L) return false;
        byte[] mb = mem.readExact(addr, 0xc0);
        if (mb == null) return false;
        if (getI32LE(mb, 0xb8) != -1) return false;
        int role = getI32LE(mb, 0x40);
        int exp = getI32LE(mb, 0x44);
        int thRaw = getI32LE(mb, 0x70);
        if (role < 1 || role > 4 || exp < 1 || exp > 500 || thRaw < 0 || thRaw > 25) return false;
        long tagPtr = getU64LE(mb, 0x28);
        String tag = mem.readLogicLongTag(tagPtr);
        if (tag.length() < 4 || tag.charAt(0) != '#') return false;
        long namePtr = getU64LE(mb, 0x38);
        String name = namePtr > 0x100000000L ? mem.readScString(namePtr) : "";
        return !name.isEmpty();
    }

    /**
     * 只读流式提取国服 Top 200 部落排行榜（零 vtable 依赖，峰值内存 < 6MB）。
     * 已在 MuMu 12 国服「顶级部落」实证锁定条目结构（stride/字段偏移）：
     *   - +0x00 LogicLong* clanId
     *   - +0x08 sc::String* name
     *   - +0x10 u32 rank (1..200)
     *   - +0x14 u32 score (clanPoints / prosperity)
     *   - +0x18 u32 previousRank
     *   - +0x20 u32 members (1..50)
     *   - +0x24 u32 badgeId
     *   - +0x30 u32 clanLevel (1..60)
     *   - +0x38 u32 flag (262404 = 0x040104)
     */
    private static String readRankingsFromPid(int pid, String boardType, long t0) throws Exception {
        List<Region> regions = parseHeapRegions(pid);
        if (regions.isEmpty()) return "{\"ok\":false,\"error\":\"未找到可读堆区域\"}";

        RandomAccessFile raf = null;
        try {
            raf = new RandomAccessFile("/proc/" + pid + "/mem", "r");
            ProcMem mem = new ProcMem(raf.getChannel(), regions);
            byte[] streamBuf = new byte[STREAM_BUF_BYTES + OVERLAP_BYTES];
            ByteBuffer bb = ByteBuffer.wrap(streamBuf);

            // 按 score 区间聚类：若同时缓存了「顶级繁荣部落」(千万级) 与「顶级联赛部落」(十万级)，
            // 优先选与 boardType 匹配的集合，绝不混榜！
            Map<Integer, String> highScore = new HashMap<Integer, String>(); // >= 1,000,000 (繁荣部落榜)
            Map<Integer, String> lowScore = new HashMap<Integer, String>();  // < 1,000,000 (联赛/积分部落榜)
            for (int ri = 0; ri < regions.size(); ri++) {
                Region r = regions.get(ri);
                long pos = r.start;
                while (pos < r.end) {
                    int want = (int) Math.min(STREAM_BUF_BYTES + OVERLAP_BYTES, r.end - pos);
                    int got = readChunk(mem.ch, pos, want, bb);
                    if (got < 0x40) break;
                    int lim = got - 0x40;
                    for (int off = 0; off <= lim; off += 8) {
                        int rank = getI32LE(streamBuf, off + 0x10);
                        int score = getI32LE(streamBuf, off + 0x14);
                        int prevRank = getI32LE(streamBuf, off + 0x18);
                        int members = getI32LE(streamBuf, off + 0x20);
                        int clanLevel = getI32LE(streamBuf, off + 0x30);
                        if (rank < 1 || rank > 200 || prevRank < 0 || prevRank > 500) continue;
                        if (members < 1 || members > 50 || clanLevel < 1 || clanLevel > 60) continue;
                        if (score < 1000 || score > 500000000) continue;
                        long badgeId = getI32LE(streamBuf, off + 0x24) & 0xffffffffL;
                        if (badgeId <= 0x10000000L) continue;
                        long tagPtr = getU64LE(streamBuf, off);
                        String tag = mem.readLogicLongTag(tagPtr);
                        if (tag.length() < 4 || tag.charAt(0) != '#') continue;
                        long namePtr = getU64LE(streamBuf, off + 0x08);
                        String name = namePtr > 0x100000000L ? mem.readScString(namePtr) : "";
                        if (name.isEmpty()) continue;
                        Map<Integer, String> target = score >= 1000000 ? highScore : lowScore;
                        if (!target.containsKey(rank)) {
                            String item = "{\"rank\":" + rank
                                + ",\"previousRank\":" + (prevRank > 0 ? prevRank : rank)
                                + ",\"tag\":\"" + jsonEscape(tag) + '"'
                                + ",\"name\":\"" + jsonEscape(name) + '"'
                                + ",\"clanLevel\":" + clanLevel
                                + ",\"members\":" + members
                                + ",\"badgeId\":" + badgeId
                                + ",\"score\":" + score
                                + "}";
                            target.put(rank, item);
                        }
                    }
                    if (pos + got >= r.end) break;
                    pos += STREAM_BUF_BYTES;
                }
            }

            if (highScore.size() < 5) highScore.clear();
            if (lowScore.size() < 5) lowScore.clear();
            Map<Integer, String> byRank = (highScore.size() >= lowScore.size() && !highScore.isEmpty())
                ? highScore
                : (!lowScore.isEmpty() ? lowScore : highScore);
            if ("capital".equals(boardType) && !lowScore.isEmpty()) {
                byRank = lowScore;
            } else if ("clan".equals(boardType) && !highScore.isEmpty()) {
                byRank = highScore;
            }

            if (byRank.isEmpty()) {
                return "{\"ok\":false,\"error\":\"未在内存中定位到国服排行榜数据（请先打开游戏内「顶级部落」榜单）\"}";
            }

            List<Integer> ranks = new ArrayList<Integer>(byRank.keySet());
            Collections.sort(ranks);
            StringBuilder sb = new StringBuilder(ranks.size() * 140 + 128);
            sb.append("{\"ok\":true,\"source\":\"memory\",\"boardType\":\"").append(jsonEscape(boardType)).append('"');
            sb.append(",\"elapsed_ms\":").append(System.currentTimeMillis() - t0);
            sb.append(",\"count\":").append(ranks.size());
            sb.append(",\"items\":[");
            for (int i = 0; i < ranks.size(); i++) {
                if (i > 0) sb.append(',');
                sb.append(byRank.get(ranks.get(i)));
            }
            sb.append("]}");
            return sb.toString();
        } finally {
            if (raf != null) try { raf.close(); } catch (Exception ignore) {}
        }
    }

    private static void appendSortedMapJson(StringBuilder sb, Map<Integer, String> map) {
        sb.append('[');
        if (map != null && !map.isEmpty()) {
            List<Integer> ranks = new ArrayList<Integer>(map.keySet());
            Collections.sort(ranks);
            for (int i = 0; i < ranks.size(); i++) {
                if (i > 0) sb.append(',');
                sb.append(map.get(ranks.get(i)));
            }
        }
        sb.append(']');
    }

    /**
     * 单次扫描同时提取国服 Top200 玩家 / 顶级繁荣部落 / 顶级联赛部落三榜，
     * 避免连续 3 次全堆扫描触发 LMK 杀进程，并去掉脆弱的 +0x38 常量校验。
     */
    private static String readAllRankingsFromPid(int pid, long t0) throws Exception {
        List<Region> regions = parseHeapRegions(pid);
        if (regions.isEmpty()) return "{\"ok\":false,\"error\":\"未找到可读堆区域\"}";

        RandomAccessFile raf = null;
        try {
            raf = new RandomAccessFile("/proc/" + pid + "/mem", "r");
            ProcMem mem = new ProcMem(raf.getChannel(), regions);
            byte[] streamBuf = new byte[STREAM_BUF_BYTES + OVERLAP_BYTES];
            ByteBuffer bb = ByteBuffer.wrap(streamBuf);

            Map<Integer, String> clanHigh = new HashMap<Integer, String>();      // >= 1,000,000 (繁荣部落榜)
            Map<Integer, String> clanLow = new HashMap<Integer, String>();       // < 1,000,000 (联赛/积分部落榜)
            Map<Integer, String> playerLeague = new HashMap<Integer, String>();  // 1000..49999 (联赛/奖杯玩家)
            Map<Integer, String> playerProsp = new HashMap<Integer, String>();   // >= 50000 (繁荣玩家)
            Map<Integer, String> playerLow = new HashMap<Integer, String>();     // < 1000

            for (int ri = 0; ri < regions.size(); ri++) {
                Region r = regions.get(ri);
                long pos = r.start;
                while (pos < r.end) {
                    int want = (int) Math.min(STREAM_BUF_BYTES + OVERLAP_BYTES, r.end - pos);
                    int got = readChunk(mem.ch, pos, want, bb);
                    if (got < 0x40) break;
                    int limClan = got - 0x40;
                    int limPlayer = got - 0x60;
                    for (int off = 0; off <= limClan; off += 8) {
                        int rank = getI32LE(streamBuf, off + 0x10);
                        if (rank < 1 || rank > 200) continue;
                        int score = getI32LE(streamBuf, off + 0x14);
                        if (score < 1 || score > 500000000) continue;
                        int prevRank = getI32LE(streamBuf, off + 0x18);
                        if (prevRank < 0 || prevRank > 500) continue;

                        // 1) 尝试按部落榜条目解析
                        int members = getI32LE(streamBuf, off + 0x20);
                        int clanLevel = getI32LE(streamBuf, off + 0x30);
                        long badgeId = getI32LE(streamBuf, off + 0x24) & 0xffffffffL;
                        if (score >= 1000 && members >= 1 && members <= 50 && clanLevel >= 1 && clanLevel <= 60 && badgeId > 0x10000000L) {
                            Map<Integer, String> target = score >= 1000000 ? clanHigh : clanLow;
                            if (!target.containsKey(rank)) {
                                String tag = mem.readLogicLongTag(getU64LE(streamBuf, off));
                                if (tag.length() >= 4 && tag.charAt(0) == '#') {
                                    long namePtr = getU64LE(streamBuf, off + 0x08);
                                    String name = namePtr > 0x100000000L ? mem.readScString(namePtr) : "";
                                    if (!name.isEmpty()) {
                                        String item = "{\"rank\":" + rank
                                            + ",\"previousRank\":" + (prevRank > 0 ? prevRank : rank)
                                            + ",\"tag\":\"" + jsonEscape(tag) + '"'
                                            + ",\"name\":\"" + jsonEscape(name) + '"'
                                            + ",\"clanLevel\":" + clanLevel
                                            + ",\"members\":" + members
                                            + ",\"badgeId\":" + badgeId
                                            + ",\"score\":" + score
                                            + "}";
                                        target.put(rank, item);
                                        continue;
                                    }
                                }
                            }
                        }

                        // 2) 尝试按玩家榜条目解析
                        if (off <= limPlayer && score <= 50000000) {
                            int expLevel = members; // +0x20
                            if (expLevel >= 1 && expLevel <= 500) {
                                long countryPtr = getU64LE(streamBuf, off + 0x38);
                                if (countryPtr >= 0x100000000L && countryPtr <= 0x7fffffffffffL) {
                                    Map<Integer, String> target = score >= 50000
                                        ? playerProsp
                                        : (score >= 1000 ? playerLeague : playerLow);
                                    if (!target.containsKey(rank)) {
                                        String country = mem.readScString(countryPtr);
                                        if ("CN".equals(country)) {
                                            String tag = mem.readLogicLongTag(getU64LE(streamBuf, off));
                                            if (tag.length() >= 4 && tag.charAt(0) == '#') {
                                                long namePtr = getU64LE(streamBuf, off + 0x08);
                                                String name = namePtr > 0x100000000L ? mem.readScString(namePtr) : "";
                                                if (!name.isEmpty()) {
                                                    long clanTagPtr = getU64LE(streamBuf, off + 0x48);
                                                    String clanTag = clanTagPtr > 0x100000000L ? mem.readLogicLongTag(clanTagPtr) : "";
                                                    long clanNamePtr = getU64LE(streamBuf, off + 0x50);
                                                    String clanName = clanNamePtr > 0x100000000L ? mem.readScString(clanNamePtr) : "";
                                                    long cBadge = getI32LE(streamBuf, off + 0x58) & 0xffffffffL;
                                                    StringBuilder it = new StringBuilder(160);
                                                    it.append("{\"rank\":").append(rank);
                                                    it.append(",\"previousRank\":").append(prevRank > 0 ? prevRank : rank);
                                                    it.append(",\"tag\":\"").append(jsonEscape(tag)).append('"');
                                                    it.append(",\"name\":\"").append(jsonEscape(name)).append('"');
                                                    it.append(",\"expLevel\":").append(expLevel);
                                                    it.append(",\"score\":").append(score);
                                                    if (!clanName.isEmpty()) {
                                                        it.append(",\"clan\":{\"tag\":\"").append(jsonEscape(clanTag)).append('"');
                                                        it.append(",\"name\":\"").append(jsonEscape(clanName)).append('"');
                                                        it.append(",\"badgeId\":").append(cBadge).append('}');
                                                    }
                                                    it.append('}');
                                                    target.put(rank, it.toString());
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    if (pos + got >= r.end) break;
                    pos += STREAM_BUF_BYTES;
                }
            }

            Map<Integer, String> player = !playerLeague.isEmpty()
                ? playerLeague
                : (!playerProsp.isEmpty() ? playerProsp : playerLow);
            Map<Integer, String> clan = clanHigh.size() >= 5 ? clanHigh : null;
            Map<Integer, String> capital = clanLow.size() >= 5 ? clanLow : null;

            if ((player == null || player.isEmpty()) && (clan == null || clan.isEmpty()) && (capital == null || capital.isEmpty())) {
                return "{\"ok\":false,\"error\":\"未在内存中定位到任何国服排行榜数据\"}";
            }

            StringBuilder sb = new StringBuilder(4096);
            sb.append("{\"ok\":true,\"source\":\"memory\",\"boardType\":\"all\"");
            sb.append(",\"elapsed_ms\":").append(System.currentTimeMillis() - t0);
            sb.append(",\"player\":");
            appendSortedMapJson(sb, player);
            sb.append(",\"clan\":");
            appendSortedMapJson(sb, clan);
            sb.append(",\"capital\":");
            appendSortedMapJson(sb, capital);
            sb.append('}');
            return sb.toString();
        } finally {
            if (raf != null) try { raf.close(); } catch (Exception ignore) {}
        }
    }

    /**
     * 只读流式提取国服 Top 200 玩家排行榜（零 vtable 依赖，峰值内存 < 6MB）。
     * 已在 MuMu 12 国服「顶级玩家」实证锁定条目结构（以 +0x00 playerId 为基准）：
     *   - +0x00 LogicLong* playerId
     *   - +0x08 sc::String* name
     *   - +0x10 u32 rank (1..200)
     *   - +0x14 u32 score (trophies / 繁荣等级)
     *   - +0x18 u32 previousRank
     *   - +0x20 u32 expLevel
     *   - +0x38 sc::String* country ("CN")
     *   - +0x40 LogicLong* homeId
     *   - +0x48 LogicLong* clanId
     *   - +0x50 sc::String* clanName
     *   - +0x58 u32 clanBadgeId
     */
    private static String readPlayerRankingsFromPid(int pid, String boardType, long t0) throws Exception {
        List<Region> regions = parseHeapRegions(pid);
        if (regions.isEmpty()) return "{\"ok\":false,\"error\":\"未找到可读堆区域\"}";

        RandomAccessFile raf = null;
        try {
            raf = new RandomAccessFile("/proc/" + pid + "/mem", "r");
            ProcMem mem = new ProcMem(raf.getChannel(), regions);
            byte[] streamBuf = new byte[STREAM_BUF_BYTES + OVERLAP_BYTES];
            ByteBuffer bb = ByteBuffer.wrap(streamBuf);

            Map<Integer, String> leagueScore = new HashMap<Integer, String>();     // 1000..49999 (联赛/奖杯玩家)
            Map<Integer, String> prosperityScore = new HashMap<Integer, String>(); // >= 50000 (繁荣玩家)
            Map<Integer, String> lowScore = new HashMap<Integer, String>();        // < 1000
            for (int ri = 0; ri < regions.size(); ri++) {
                Region r = regions.get(ri);
                long pos = r.start;
                while (pos < r.end) {
                    int want = (int) Math.min(STREAM_BUF_BYTES + OVERLAP_BYTES, r.end - pos);
                    int got = readChunk(mem.ch, pos, want, bb);
                    if (got < 0x60) break;
                    int lim = got - 0x60;
                    for (int off = 0; off <= lim; off += 8) {
                        int rank = getI32LE(streamBuf, off + 0x10);
                        int score = getI32LE(streamBuf, off + 0x14);
                        int prevRank = getI32LE(streamBuf, off + 0x18);
                        int expLevel = getI32LE(streamBuf, off + 0x20);
                        if (rank < 1 || rank > 200 || prevRank < 0 || prevRank > 500) continue;
                        if (score < 1 || score > 50000000) continue;
                        if (expLevel < 1 || expLevel > 500) continue;
                        long countryPtr = getU64LE(streamBuf, off + 0x38);
                        if (countryPtr < 0x100000000L || countryPtr > 0x7fffffffffffL) continue;
                        String country = mem.readScString(countryPtr);
                        if (!"CN".equals(country)) continue;

                        long tagPtr = getU64LE(streamBuf, off);
                        String tag = mem.readLogicLongTag(tagPtr);
                        if (tag.length() < 4 || tag.charAt(0) != '#') continue;
                        long namePtr = getU64LE(streamBuf, off + 0x08);
                        String name = namePtr > 0x100000000L ? mem.readScString(namePtr) : "";
                        if (name.isEmpty()) continue;

                        long clanTagPtr = getU64LE(streamBuf, off + 0x48);
                        String clanTag = clanTagPtr > 0x100000000L ? mem.readLogicLongTag(clanTagPtr) : "";
                        long clanNamePtr = getU64LE(streamBuf, off + 0x50);
                        String clanName = clanNamePtr > 0x100000000L ? mem.readScString(clanNamePtr) : "";
                        long clanBadgeId = getI32LE(streamBuf, off + 0x58) & 0xffffffffL;

                        Map<Integer, String> target = score >= 50000
                            ? prosperityScore
                            : (score >= 1000 ? leagueScore : lowScore);
                        if (!target.containsKey(rank)) {
                            StringBuilder it = new StringBuilder(160);
                            it.append("{\"rank\":").append(rank);
                            it.append(",\"previousRank\":").append(prevRank > 0 ? prevRank : rank);
                            it.append(",\"tag\":\"").append(jsonEscape(tag)).append('"');
                            it.append(",\"name\":\"").append(jsonEscape(name)).append('"');
                            it.append(",\"expLevel\":").append(expLevel);
                            it.append(",\"score\":").append(score);
                            if (!clanName.isEmpty()) {
                                it.append(",\"clan\":{\"tag\":\"").append(jsonEscape(clanTag)).append('"');
                                it.append(",\"name\":\"").append(jsonEscape(clanName)).append('"');
                                it.append(",\"badgeId\":").append(clanBadgeId).append('}');
                            }
                            it.append('}');
                            target.put(rank, it.toString());
                        }
                    }
                    if (pos + got >= r.end) break;
                    pos += STREAM_BUF_BYTES;
                }
            }

            Map<Integer, String> byRank = !leagueScore.isEmpty()
                ? leagueScore
                : (!prosperityScore.isEmpty() ? prosperityScore : lowScore);
            if (byRank.isEmpty()) {
                return "{\"ok\":false,\"error\":\"未在内存中定位到国服玩家排行榜数据（请先打开游戏内「顶级玩家」榜单）\"}";
            }

            List<Integer> ranks = new ArrayList<Integer>(byRank.keySet());
            Collections.sort(ranks);
            StringBuilder sb = new StringBuilder(ranks.size() * 180 + 128);
            sb.append("{\"ok\":true,\"source\":\"memory\",\"boardType\":\"").append(jsonEscape(boardType)).append('"');
            sb.append(",\"elapsed_ms\":").append(System.currentTimeMillis() - t0);
            sb.append(",\"count\":").append(ranks.size());
            sb.append(",\"items\":[");
            for (int i = 0; i < ranks.size(); i++) {
                if (i > 0) sb.append(',');
                sb.append(byRank.get(ranks.get(i)));
            }
            sb.append("]}");
            return sb.toString();
        } finally {
            if (raf != null) try { raf.close(); } catch (Exception ignore) {}
        }
    }

    private static void printError(String msg) {
        System.out.println("{\"ok\":false,\"error\":\"" + jsonEscape(msg) + "\"}");
    }

    private static String readWarFromPid(int pid, long t0) throws Exception {
        List<Region> regions = parseHeapRegions(pid);
        if (regions.isEmpty()) {
            return "{\"ok\":false,\"error\":\"未找到可读堆内存区域，请确认 Root 权限与游戏进程仍在运行\"}";
        }

        RandomAccessFile raf = null;
        try {
            raf = new RandomAccessFile("/proc/" + pid + "/mem", "r");
            FileChannel ch = raf.getChannel();
            ProcMem mem = new ProcMem(ch, regions);

            // 单块 2MB 缓冲区复用，整轮扫描常驻堆内存 < 6MB
            byte[] streamBuf = new byte[STREAM_BUF_BYTES + OVERLAP_BYTES];
            ByteBuffer bb = ByteBuffer.wrap(streamBuf);
            long[] scannedBytesOut = new long[] { 0L };

            // Phase 1: 流式扫描 AllianceWarClan 特征
            List<ClanCandidate> clans = findWarClansStreaming(mem, streamBuf, bb, scannedBytesOut);
            if (scannedBytesOut[0] == 0L) {
                return "{\"ok\":false,\"error\":\"无法读取 /proc/" + pid + "/mem（可能被内核或 SELinux 拦截）\"}";
            }
            if (clans.size() < 2) {
                return "{\"ok\":false,\"error\":\"未在内存中定位到部落战数据（可能尚未进入部落战界面或当前未开战）\",\"scanned_mb\":"
                    + String.format(Locale.US, "%.1f", scannedBytesOut[0] / 1048576.0)
                    + ",\"clan_candidates\":" + clans.size() + "}";
            }

            // Phase 2: 流式扫描包含相邻 (ourClanPtr, oppClanPtr) 的 AllianceWarData 根对象
            WarCandidate war = findWarDataRootStreaming(mem, clans, streamBuf, bb);
            if (war == null) {
                return "{\"ok\":false,\"error\":\"定位到部落对象但未匹配到 AllianceWarData 根结构\",\"clan_candidates\":"
                    + clans.size() + "}";
            }

            // Phase 3: 解析敌我成员
            List<MemberInfo> ourMembers = loadMembers(mem, war.ourClan);
            List<MemberInfo> oppMembers = loadMembers(mem, war.oppClan);
            if (ourMembers.isEmpty() || oppMembers.isEmpty()) {
                return "{\"ok\":false,\"error\":\"成员列表为空\"}";
            }

            Map<String, MemberInfo> ourByTag = new HashMap<String, MemberInfo>();
            for (MemberInfo m : ourMembers) {
                if (m.tag != null && m.tag.length() > 0) ourByTag.put(m.tag, m);
            }
            Map<String, MemberInfo> oppByTag = new HashMap<String, MemberInfo>();
            for (MemberInfo m : oppMembers) {
                if (m.tag != null && m.tag.length() > 0) oppByTag.put(m.tag, m);
            }

            boolean isPrep = (war.warState == 4);
            String phase = mapWarState(war.warState);
            int teamSize = Math.max(ourMembers.size(), oppMembers.size());

            // Phase 4: 解析进攻事件向量 v1
            List<AttackEvent> events = isPrep ? Collections.<AttackEvent>emptyList() : loadAttackEvents(mem, war);
            Collections.sort(events, new Comparator<AttackEvent>() {
                @Override
                public int compare(AttackEvent a, AttackEvent b) {
                    if (b.timeVal != a.timeVal) return b.timeVal > a.timeVal ? 1 : -1;
                    return a.orderIndex - b.orderIndex;
                }
            });

            int ourAtkUsed = 0;
            int oppAtkUsed = 0;
            Map<String, BestDefense> bestOnOpp = new HashMap<String, BestDefense>();
            Map<String, BestDefense> bestOnOur = new HashMap<String, BestDefense>();

            for (AttackEvent ev : events) {
                boolean isOur = war.ourClan.tag.equals(ev.atkClan) || ourByTag.containsKey(ev.atkTag);
                boolean isOpp = !isOur && (war.oppClan.tag.equals(ev.atkClan) || oppByTag.containsKey(ev.atkTag));
                if (isOur) {
                    ourAtkUsed++;
                    MemberInfo attacker = ourByTag.get(ev.atkTag);
                    MemberInfo defender = oppByTag.get(ev.defTag);
                    if (attacker != null && attacker.attacks.size() < war.attacksPerMember) {
                        MemberAttack ma = new MemberAttack();
                        ma.order = attacker.attacks.size() + 1;
                        ma.defenderPos = defender != null ? defender.pos : 0;
                        ma.defenderTag = ev.defTag;
                        ma.defenderName = (defender != null && defender.name.length() > 0) ? defender.name : ev.defName;
                        ma.destruction = ev.pct;
                        ma.stars = ev.stars;
                        ma.newStars = ev.newStars;
                        ma.duration = ev.dur;
                        attacker.attacks.add(ma);
                    }
                    updateBest(bestOnOpp, ev.defTag, ev.stars, ev.pct);
                } else if (isOpp) {
                    oppAtkUsed++;
                    MemberInfo attacker = oppByTag.get(ev.atkTag);
                    MemberInfo defender = ourByTag.get(ev.defTag);
                    if (attacker != null && attacker.attacks.size() < war.attacksPerMember) {
                        MemberAttack ma = new MemberAttack();
                        ma.order = attacker.attacks.size() + 1;
                        ma.defenderPos = defender != null ? defender.pos : 0;
                        ma.defenderTag = ev.defTag;
                        ma.defenderName = (defender != null && defender.name.length() > 0) ? defender.name : ev.defName;
                        ma.destruction = ev.pct;
                        ma.stars = ev.stars;
                        ma.newStars = ev.newStars;
                        ma.duration = ev.dur;
                        attacker.attacks.add(ma);
                    }
                    updateBest(bestOnOur, ev.defTag, ev.stars, ev.pct);
                }
            }

            for (MemberInfo m : ourMembers) m.bestDef = bestOnOur.get(m.tag);
            for (MemberInfo m : oppMembers) m.bestDef = bestOnOpp.get(m.tag);

            int ourStars = 0;
            int ourPctSum = 0;
            for (BestDefense bd : bestOnOpp.values()) {
                ourStars += bd.stars;
                ourPctSum += bd.destruction;
            }
            int oppStars = 0;
            int oppPctSum = 0;
            for (BestDefense bd : bestOnOur.values()) {
                oppStars += bd.stars;
                oppPctSum += bd.destruction;
            }
            double ourDestruction = isPrep || teamSize == 0 ? 0.0 : Math.round((ourPctSum * 100.0) / teamSize) / 100.0;
            double oppDestruction = isPrep || teamSize == 0 ? 0.0 : Math.round((oppPctSum * 100.0) / teamSize) / 100.0;

            long nowMs = System.currentTimeMillis();
            long nowSec = nowMs / 1000L;
            long remainingSec = (war.warState == 4 || war.warState == 5)
                ? Math.max(0L, war.endEpoch - nowSec)
                : 0L;

            int notAttackedCount = 0;
            for (MemberInfo m : ourMembers) {
                int used = isPrep ? 0 : m.attacks.size();
                if (war.attacksPerMember - used > 0) notAttackedCount++;
            }

            long elapsedMs = System.currentTimeMillis() - t0;
            return buildJson(war, phase, isPrep, teamSize, nowMs, remainingSec,
                ourStars, oppStars, ourDestruction, oppDestruction,
                ourAtkUsed, oppAtkUsed, notAttackedCount,
                ourMembers, oppMembers, elapsedMs, scannedBytesOut[0]);
        } finally {
            if (raf != null) {
                try { raf.close(); } catch (Exception ignored) {}
            }
        }
    }

    private static List<ClanCandidate> findWarClansStreaming(ProcMem mem, byte[] buf, ByteBuffer bb, long[] scannedBytesOut) {
        List<ClanCandidate> out = new ArrayList<ClanCandidate>();
        Map<Long, Boolean> seen = new HashMap<Long, Boolean>();
        for (int ri = 0; ri < mem.regions.size(); ri++) {
            Region r = mem.regions.get(ri);
            if (r.start <= 0 || r.size < 0x50) continue;
            long pos = r.start;
            while (pos < r.end) {
                int want = (int) Math.min(STREAM_BUF_BYTES + OVERLAP_BYTES, r.end - pos);
                int got = readChunk(mem.ch, pos, want, bb);
                if (got <= 0) break;
                scannedBytesOut[0] += Math.min(got, STREAM_BUF_BYTES);
                int idx = 0;
                while ((idx = indexOf(buf, got, CLAN_SIG, idx)) != -1) {
                    long clanPtr = pos + idx - 8L;
                    if (!seen.containsKey(clanPtr)) {
                        seen.put(clanPtr, Boolean.TRUE);
                        ClanCandidate cand = tryParseWarClan(mem, clanPtr);
                        if (cand != null) out.add(cand);
                    }
                    idx += 4;
                }
                if (pos + got >= r.end) break;
                pos += STREAM_BUF_BYTES;
            }
        }
        return out;
    }

    private static WarCandidate findWarDataRootStreaming(ProcMem mem, List<ClanCandidate> clans, byte[] buf, ByteBuffer bb) {
        Map<Long, ClanCandidate> byPtr = new HashMap<Long, ClanCandidate>();
        for (ClanCandidate c : clans) byPtr.put(c.ptr, c);

        List<WarCandidate> candidates = new ArrayList<WarCandidate>();
        Map<Long, Boolean> seenBase = new HashMap<Long, Boolean>();

        for (int ri = 0; ri < mem.regions.size(); ri++) {
            Region r = mem.regions.get(ri);
            if (r.start <= 0 || r.size < 0x80) continue;
            long pos = r.start;
            while (pos < r.end) {
                int want = (int) Math.min(STREAM_BUF_BYTES + OVERLAP_BYTES, r.end - pos);
                int got = readChunk(mem.ch, pos, want, bb);
                if (got < 16) break;
                int limit = got - 16;
                for (int off = 0; off <= limit; off += 8) {
                    long p0 = getU64LE(buf, off);
                    ClanCandidate c0 = byPtr.get(p0);
                    if (c0 == null) continue;
                    long p1 = getU64LE(buf, off + 8);
                    if (p1 == p0) continue;
                    ClanCandidate c1 = byPtr.get(p1);
                    if (c1 == null || c0.size != c1.size) continue;

                    long warBase = pos + off - 0x28L;
                    if (seenBase.containsKey(warBase)) continue;
                    seenBase.put(warBase, Boolean.TRUE);

                    byte[] wBuf = mem.readExact(warBase, 0x60);
                    if (wBuf == null) continue;
                    int warState = getI32LE(wBuf, 0x10);
                    long endEpoch = getI32LE(wBuf, 0x14) & 0xffffffffL;
                    int atkPerMember = getI32LE(wBuf, 0x18);
                    if (warState < 1 || warState > 7) continue;
                    if (atkPerMember < 1 || atkPerMember > 2) continue;
                    if (endEpoch < 1600000000L || endEpoch > 2500000000L) continue;

                    long v1Begin = getU64LE(wBuf, 0x50);
                    long v1End = getU64LE(wBuf, 0x58);
                    if (v1End < v1Begin) continue;
                    long v1Bytes = v1End - v1Begin;
                    if ((v1Bytes % 8L) != 0L || (v1Bytes / 8L) > 250L) continue;

                    WarCandidate wc = new WarCandidate();
                    wc.warBase = warBase;
                    wc.warState = warState;
                    wc.endEpoch = endEpoch;
                    wc.attacksPerMember = atkPerMember;
                    wc.ourClan = c0;
                    wc.oppClan = c1;
                    wc.v1Begin = v1Begin;
                    wc.v1End = v1End;
                    wc.validMemberScore = scoreMembers(mem, c0) + scoreMembers(mem, c1);
                    candidates.add(wc);
                }
                if (pos + got >= r.end) break;
                pos += STREAM_BUF_BYTES;
            }
        }
        if (candidates.isEmpty()) return null;
        Collections.sort(candidates, new Comparator<WarCandidate>() {
            @Override
            public int compare(WarCandidate a, WarCandidate b) {
                if (b.validMemberScore != a.validMemberScore) return b.validMemberScore - a.validMemberScore;
                if (b.endEpoch != a.endEpoch) return b.endEpoch > a.endEpoch ? 1 : -1;
                return 0;
            }
        });
        return candidates.get(0);
    }

    private static int readChunk(FileChannel ch, long pos, int want, ByteBuffer bb) {
        bb.clear();
        bb.limit(want);
        int got = 0;
        try {
            while (got < want) {
                int n = ch.read(bb, pos + got);
                if (n <= 0) break;
                got += n;
            }
        } catch (Exception e) {
            return got;
        }
        return got;
    }

    private static ClanCandidate tryParseWarClan(ProcMem mem, long clanPtr) {
        byte[] cBuf = mem.readExact(clanPtr + 0x38L, 16);
        if (cBuf == null) return null;
        long infoPtr = getU64LE(cBuf, 0);
        long arrObjPtr = getU64LE(cBuf, 8);
        if (infoPtr <= 0x100000000L || arrObjPtr <= 0x100000000L) return null;

        byte[] infoBuf = mem.readExact(infoPtr, 0x24);
        if (infoBuf == null) return null;
        long clanIdPtr = getU64LE(infoBuf, 0);
        String tag = mem.readLogicLongTag(clanIdPtr);
        if (tag.length() < 4 || tag.charAt(0) != '#') return null;

        String name = mem.readScString(infoPtr + 0x08L);
        if (name.length() == 0) return null;

        long badgeId = getI32LE(infoBuf, 0x18) & 0xffffffffL;
        int level = getI32LE(infoBuf, 0x1c);
        if (level < 1 || level > 60) return null;

        byte[] arrObj = mem.readExact(arrObjPtr, 16);
        if (arrObj == null) return null;
        long arrData = getU64LE(arrObj, 0);
        int size = getI32LE(arrObj, 8);
        int cap = getI32LE(arrObj, 12);
        if (arrData <= 0x100000000L || size < 5 || size > 50 || cap < size || cap > 64) return null;

        ClanCandidate c = new ClanCandidate();
        c.ptr = clanPtr;
        c.tag = tag;
        c.name = name;
        c.badgeId = badgeId;
        c.level = level;
        c.size = size;
        c.arrData = arrData;
        return c;
    }

    private static int scoreMembers(ProcMem mem, ClanCandidate c) {
        int score = 0;
        for (int i = 0; i < Math.min(3, c.size); i++) {
            long mp = mem.readU64(c.arrData + i * 8L);
            if (mp <= 0x100000000L) continue;
            int pos0 = mem.readI32(mp + 0xc4L);
            int thRaw = mem.readI32(mp + 0x6cL);
            if (pos0 == i && thRaw >= 0 && thRaw <= 25) score++;
        }
        return score;
    }

    private static List<MemberInfo> loadMembers(ProcMem mem, ClanCandidate clan) {
        List<MemberInfo> list = new ArrayList<MemberInfo>();
        byte[] ptrs = mem.readExact(clan.arrData, clan.size * 8);
        if (ptrs == null) return list;
        for (int i = 0; i < clan.size; i++) {
            long mp = getU64LE(ptrs, i * 8);
            byte[] mBuf = mem.readExact(mp, 0xd0);
            if (mBuf == null) continue;
            long avatarPtr = getU64LE(mBuf, 0x38);
            String tag = mem.readLogicLongTag(avatarPtr);
            String name = mem.readScString(mp + 0x48L);
            int thRaw = getI32LE(mBuf, 0x6c);
            int atkUsed = getI32LE(mBuf, 0x7c);
            int pos0 = getI32LE(mBuf, 0xc4);

            MemberInfo m = new MemberInfo();
            m.pos = (pos0 >= 0 && pos0 < 50) ? (pos0 + 1) : (i + 1);
            m.tag = tag;
            m.name = name.length() > 0 ? name : ("#" + m.pos);
            m.th = (thRaw >= 0 && thRaw <= 25) ? (thRaw + 1) : 0;
            m.atkUsedRaw = Math.max(0, Math.min(2, atkUsed));
            list.add(m);
        }
        Collections.sort(list, new Comparator<MemberInfo>() {
            @Override
            public int compare(MemberInfo a, MemberInfo b) {
                return a.pos - b.pos;
            }
        });
        return list;
    }

    private static List<AttackEvent> loadAttackEvents(ProcMem mem, WarCandidate war) {
        List<AttackEvent> out = new ArrayList<AttackEvent>();
        if (war.v1Begin <= 0x100000000L || war.v1End <= war.v1Begin) return out;
        int count = (int) ((war.v1End - war.v1Begin) / 8L);
        byte[] ptrs = mem.readExact(war.v1Begin, count * 8);
        if (ptrs == null) return out;
        for (int i = 0; i < count; i++) {
            long p = getU64LE(ptrs, i * 8);
            byte[] eBuf = mem.readExact(p, 0x70);
            if (eBuf == null) continue;
            long timeVal = getI32LE(eBuf, 0x10) & 0xffffffffL;
            String atkClan = mem.readLogicLongTag(getU64LE(eBuf, 0x18));
            String atkTag = mem.readLogicLongTag(getU64LE(eBuf, 0x20));
            String defClan = mem.readLogicLongTag(getU64LE(eBuf, 0x28));
            String defTag = mem.readLogicLongTag(getU64LE(eBuf, 0x30));
            String atkName = mem.readScString(p + 0x38L);
            String defName = mem.readScString(p + 0x48L);
            int stars = getI32LE(eBuf, 0x58);
            int newStars = getI32LE(eBuf, 0x5c);
            int pct = getI32LE(eBuf, 0x60);
            int dur = getI32LE(eBuf, 0x64);

            if (atkTag.length() == 0 || defTag.length() == 0) continue;
            if (stars < 0 || stars > 3 || pct < 0 || pct > 100) continue;
            if (newStars < 0 || newStars > 3) newStars = 0;
            if (dur < 0 || dur > 600) dur = 0;

            AttackEvent ev = new AttackEvent();
            ev.orderIndex = i;
            ev.timeVal = timeVal;
            ev.atkClan = atkClan;
            ev.atkTag = atkTag;
            ev.atkName = atkName;
            ev.defClan = defClan;
            ev.defTag = defTag;
            ev.defName = defName;
            ev.stars = stars;
            ev.newStars = newStars;
            ev.pct = pct;
            ev.dur = dur;
            out.add(ev);
        }
        return out;
    }

    private static void updateBest(Map<String, BestDefense> map, String defTag, int stars, int pct) {
        if (defTag == null || defTag.length() == 0) return;
        BestDefense prev = map.get(defTag);
        if (prev == null) {
            BestDefense bd = new BestDefense();
            bd.stars = stars;
            bd.destruction = pct;
            map.put(defTag, bd);
        } else {
            if (stars > prev.stars) prev.stars = stars;
            if (pct > prev.destruction) prev.destruction = pct;
        }
    }

    private static List<Region> parseHeapRegions(int pid) throws Exception {
        List<Region> scudo = new ArrayList<Region>();
        List<Region> fallback = new ArrayList<Region>();
        File smapsFile = new File("/proc/" + pid + "/smaps");
        boolean useSmaps = smapsFile.exists() && smapsFile.canRead();
        File target = useSmaps ? smapsFile : new File("/proc/" + pid + "/maps");
        BufferedReader br = new BufferedReader(new InputStreamReader(new FileInputStream(target), StandardCharsets.UTF_8));
        try {
            Region cur = null;
            int curRss = useSmaps ? 0 : 1;
            String line;
            while ((line = br.readLine()) != null) {
                if (useSmaps && line.startsWith("Rss:")) {
                    String rest = line.substring(4).trim();
                    int sp = rest.indexOf(' ');
                    if (sp > 0) rest = rest.substring(0, sp);
                    try { curRss = Integer.parseInt(rest); } catch (Exception ignored) {}
                    continue;
                }
                int dash = line.indexOf('-');
                int sp1 = line.indexOf(' ');
                if (dash > 0 && sp1 > dash && isHexRangeLine(line, dash, sp1)) {
                    if (cur != null && curRss > 0) {
                        classifyRegion(cur, scudo, fallback);
                    }
                    cur = null;
                    curRss = useSmaps ? 0 : 1;

                    String[] parts = line.split("\\s+");
                    if (parts.length < 2 || !"rw-p".equals(parts[1])) continue;
                    long start = parseHexLong(parts[0].substring(0, dash));
                    long end = parseHexLong(parts[0].substring(dash + 1));
                    if (start <= 0 || end <= start || (end - start) > MAX_REGION_BYTES) continue;
                    String name = parts.length >= 6 ? parts[5].trim() : "";
                    cur = new Region(start, end, name);
                }
            }
            if (cur != null && curRss > 0) {
                classifyRegion(cur, scudo, fallback);
            }
        } finally {
            br.close();
        }
        return !scudo.isEmpty() ? scudo : fallback;
    }

    private static boolean isHexRangeLine(String line, int dash, int sp1) {
        if (dash > 16 || (sp1 - dash - 1) > 16) return false;
        for (int i = 0; i < sp1; i++) {
            if (i == dash) continue;
            char c = line.charAt(i);
            boolean hex = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
            if (!hex) return false;
        }
        return true;
    }

    private static long parseHexLong(String s) {
        try { return Long.parseLong(s, 16); } catch (Exception e) { return -1L; }
    }

    private static void classifyRegion(Region r, List<Region> scudo, List<Region> fallback) {
        if ("[anon:scudo:primary]".equals(r.name)) {
            scudo.add(r);
        } else if ("[anon:libc_malloc]".equals(r.name) || "[heap]".equals(r.name) || r.name.length() == 0) {
            fallback.add(r);
        }
    }

    private static String mapWarState(int s) {
        if (s == 4) return "prep_day";
        if (s == 5) return "battle_day";
        if (s == 6) return "war_ended";
        if (s == 0 || s == 1) return "not_in_war";
        return "unknown";
    }

    private static String buildJson(
        WarCandidate war, String phase, boolean isPrep, int teamSize, long nowMs, long remainingSec,
        int ourStars, int oppStars, double ourDestruction, double oppDestruction,
        int ourAtkUsed, int oppAtkUsed, int notAttackedCount,
        List<MemberInfo> ourMembers, List<MemberInfo> oppMembers,
        long elapsedMs, long scannedBytes
    ) {
        StringBuilder sb = new StringBuilder(32768);
        sb.append('{');
        sb.append("\"ok\":true,\"source\":\"memory\"");
        sb.append(",\"elapsed_ms\":").append(elapsedMs);
        sb.append(",\"scanned_mb\":").append(String.format(Locale.US, "%.1f", scannedBytes / 1048576.0));
        sb.append(",\"war_state\":").append(war.warState);
        sb.append(",\"phase\":\"").append(phase).append('"');
        sb.append(",\"phase_raw\":\"mem_state_").append(war.warState).append('"');
        sb.append(",\"captured_at\":").append(nowMs);
        sb.append(",\"end_epoch\":").append(war.endEpoch);
        sb.append(",\"remaining_sec\":").append(remainingSec);
        sb.append(",\"clan_tag\":\"").append(jsonEscape(war.ourClan.tag)).append('"');
        sb.append(",\"our_clan\":\"").append(jsonEscape(war.ourClan.name)).append('"');
        sb.append(",\"opp_clan\":\"").append(jsonEscape(war.oppClan.name)).append('"');
        sb.append(",\"opp_clan_tag\":\"").append(jsonEscape(war.oppClan.tag)).append('"');
        sb.append(",\"member_count\":").append(ourMembers.size());
        sb.append(",\"not_attacked_count\":").append(notAttackedCount);

        sb.append(",\"summary\":{");
        sb.append("\"team_size\":").append(teamSize);
        sb.append(",\"attacks_per_member\":").append(war.attacksPerMember);
        sb.append(",\"end_epoch\":").append(war.endEpoch);
        sb.append(",\"our_clan_level\":").append(war.ourClan.level);
        sb.append(",\"opp_clan_level\":").append(war.oppClan.level);
        sb.append(",\"our_badge_id\":").append(war.ourClan.badgeId);
        sb.append(",\"opp_badge_id\":").append(war.oppClan.badgeId);
        sb.append(",\"opp_clan_tag\":\"").append(jsonEscape(war.oppClan.tag)).append('"');
        sb.append(",\"our_stars\":").append(isPrep ? 0 : ourStars);
        sb.append(",\"opp_stars\":").append(isPrep ? 0 : oppStars);
        sb.append(",\"our_attacks_used\":").append(isPrep ? 0 : ourAtkUsed);
        sb.append(",\"opp_attacks_used\":").append(isPrep ? 0 : oppAtkUsed);
        sb.append(",\"our_destruction\":").append(String.format(Locale.US, "%.2f", isPrep ? 0.0 : ourDestruction));
        sb.append(",\"opp_destruction\":").append(String.format(Locale.US, "%.2f", isPrep ? 0.0 : oppDestruction));
        sb.append('}');

        sb.append(",\"members\":");
        appendMembersJson(sb, ourMembers, war.attacksPerMember, isPrep);
        sb.append(",\"enemy_members\":");
        appendMembersJson(sb, oppMembers, war.attacksPerMember, isPrep);
        sb.append('}');
        return sb.toString();
    }

    private static void appendMembersJson(StringBuilder sb, List<MemberInfo> members, int perMember, boolean isPrep) {
        sb.append('[');
        for (int i = 0; i < members.size(); i++) {
            if (i > 0) sb.append(',');
            MemberInfo m = members.get(i);
            int used = isPrep ? 0 : m.attacks.size();
            int left = Math.max(0, perMember - used);
            int totalStars = 0;
            for (MemberAttack a : m.attacks) totalStars += a.stars;

            sb.append('{');
            sb.append("\"pos\":").append(m.pos);
            sb.append(",\"tag\":\"").append(jsonEscape(m.tag)).append('"');
            sb.append(",\"name\":\"").append(jsonEscape(m.name)).append('"');
            sb.append(",\"th\":").append(m.th);
            sb.append(",\"attacks_left\":").append(left);
            sb.append(",\"atk1_stars\":").append((!isPrep && m.attacks.size() >= 1) ? m.attacks.get(0).stars : "null");
            sb.append(",\"atk2_stars\":").append((!isPrep && m.attacks.size() >= 2) ? m.attacks.get(1).stars : "null");
            sb.append(",\"total_stars\":").append(isPrep ? 0 : totalStars);
            if (!isPrep && m.bestDef != null) {
                sb.append(",\"best_opponent_attack\":{\"stars\":").append(m.bestDef.stars)
                  .append(",\"destruction\":").append(m.bestDef.destruction).append('}');
            } else {
                sb.append(",\"best_opponent_attack\":null");
            }
            sb.append(",\"attacks\":[");
            if (!isPrep) {
                for (int j = 0; j < m.attacks.size(); j++) {
                    if (j > 0) sb.append(',');
                    MemberAttack a = m.attacks.get(j);
                    sb.append('{');
                    sb.append("\"order\":").append(a.order);
                    sb.append(",\"used\":true");
                    sb.append(",\"defender_pos\":").append(a.defenderPos > 0 ? a.defenderPos : "null");
                    sb.append(",\"defender_tag\":\"").append(jsonEscape(a.defenderTag)).append('"');
                    sb.append(",\"defender_name\":\"").append(jsonEscape(a.defenderName)).append('"');
                    sb.append(",\"destruction\":").append(a.destruction);
                    sb.append(",\"stars\":").append(a.stars);
                    sb.append(",\"new_stars\":").append(a.newStars);
                    sb.append(",\"duration\":").append(a.duration);
                    sb.append('}');
                }
            }
            sb.append("]}");
        }
        sb.append(']');
    }

    private static int getI32LE(byte[] d, int o) {
        return (d[o] & 0xff)
            | ((d[o + 1] & 0xff) << 8)
            | ((d[o + 2] & 0xff) << 16)
            | ((d[o + 3] & 0xff) << 24);
    }

    private static long getU64LE(byte[] d, int o) {
        return (d[o] & 0xffL)
            | ((d[o + 1] & 0xffL) << 8)
            | ((d[o + 2] & 0xffL) << 16)
            | ((d[o + 3] & 0xffL) << 24)
            | ((d[o + 4] & 0xffL) << 32)
            | ((d[o + 5] & 0xffL) << 40)
            | ((d[o + 6] & 0xffL) << 48)
            | ((d[o + 7] & 0xffL) << 56);
    }

    private static String decodeCleanUtf8(byte[] data, int off, int len) {
        for (int i = 0; i < len; i++) {
            if (data[off + i] == 0) return "";
        }
        String s = new String(data, off, len, StandardCharsets.UTF_8);
        if (s.indexOf('\ufffd') != -1) return "";
        return s;
    }

    static String decodeTag(long hi, long lo) {
        if (hi < 0 || lo < 0 || (hi == 0 && lo == 0)) return "";
        long id = (lo << 8) | (hi & 0xffL);
        if (id <= 0) return "";
        StringBuilder sb = new StringBuilder();
        while (id > 0) {
            int rem = (int) (id % 14L);
            sb.append(TAG_ALPHA.charAt(rem));
            id /= 14L;
        }
        return "#" + sb.reverse().toString();
    }

    private static int indexOf(byte[] haystack, int haystackLen, byte[] needle, int fromIndex) {
        int max = haystackLen - needle.length;
        byte first = needle[0];
        for (int i = fromIndex; i <= max; i++) {
            if (haystack[i] != first) continue;
            int j = 1;
            while (j < needle.length && haystack[i + j] == needle[j]) j++;
            if (j == needle.length) return i;
        }
        return -1;
    }

    static String jsonEscape(String s) {
        if (s == null) return "";
        StringBuilder sb = new StringBuilder(s.length() + 8);
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"': sb.append("\\\""); break;
                case '\\': sb.append("\\\\"); break;
                case '\b': sb.append("\\b"); break;
                case '\f': sb.append("\\f"); break;
                case '\n': sb.append("\\n"); break;
                case '\r': sb.append("\\r"); break;
                case '\t': sb.append("\\t"); break;
                default:
                    if (c < 0x20) {
                        sb.append(String.format(Locale.US, "\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
            }
        }
        return sb.toString();
    }

    private static void runSelfTest() {
        assertEq("#2QGU9YYY", decodeTag(0x47, 0x0009b58d), "decodeTag war");
        assertEq("#89PR92J8P", decodeTag(0x10, 0x00c4de36), "decodeTag player1");
        assertEq("#YPUCYLYY8", decodeTag(0x5c, 0x01d6b3de), "decodeTag player2");
        assertEq("#GPGCGL9P", decodeTag(0x36, 0x003457e1), "decodeTag clan");
        assertEq("a\\\"b\\\\c\\nd", jsonEscape("a\"b\\c\nd"), "jsonEscape");
        System.out.println("SELF_TEST_OK");
    }

    private static void assertEq(String exp, String got, String label) {
        if (!exp.equals(got)) {
            throw new RuntimeException("Self-test failed (" + label + "): expected=" + exp + ", got=" + got);
        }
    }
}
