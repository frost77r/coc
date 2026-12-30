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
 * 国服《部落冲突》只读进程内存部落战数据提取器（纯标准 Java，编译为 DEX 后用 Android app_process 在 Root 下运行）。
 *
 * 特点：
 *   - 纯只读：只读取 /proc/<pid>/smaps(maps) 与 /proc/<pid>/mem，不写入内存、不注入、不挂调试器
 *   - 架构无关：同一份 war_mem.dex 同时兼容 ARM64 云手机（如游游蜂）与 x86_64 模拟器（MuMu 12）
 *   - 动态特征定位：不写死 libg.so 偏移或 vtable 地址
 *   - 毫秒级解码：一次扫描直出双方完整名单、大本营等级（TH）、部落等级、玩家标签、绝对结束时间戳与每刀进攻详情
 *
 * 用法：
 *   CLASSPATH=/sdcard/脚本/war_mem.dex app_process / WarMemReader <pid>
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
    private static final int CHUNK_BYTES = 1024 * 1024;

    static final class Region {
        final long start;
        final long end;
        final int size;
        final String name;
        byte[] data;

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

    public static void main(String[] args) {
        if (args != null && args.length >= 1 && "--self-test".equals(args[0])) {
            runSelfTest();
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
            int loadedRegions = 0;
            long totalLoadedBytes = 0;
            ByteBuffer chunk = ByteBuffer.allocate(CHUNK_BYTES);

            for (Region r : regions) {
                if (r.start <= 0 || r.size <= 0 || r.size > MAX_REGION_BYTES) continue;
                byte[] buf = readRegionSafe(ch, r.start, r.size, chunk);
                if (buf != null) {
                    r.data = buf;
                    loadedRegions++;
                    totalLoadedBytes += buf.length;
                }
            }
            if (loadedRegions == 0) {
                return "{\"ok\":false,\"error\":\"无法读取 /proc/" + pid + "/mem（可能被内核或 SELinux 拦截）\"}";
            }

            // Phase 1: 动态扫描 AllianceWarClan 特征
            List<ClanCandidate> clans = findWarClans(regions);
            if (clans.size() < 2) {
                return "{\"ok\":false,\"error\":\"未在内存中定位到部落战数据（可能尚未进入部落战界面或当前未开战）\",\"loaded_mb\":"
                    + String.format(Locale.US, "%.1f", totalLoadedBytes / 1048576.0)
                    + ",\"clan_candidates\":" + clans.size() + "}";
            }

            // Phase 2: 查找包含相邻 (ourClanPtr, oppClanPtr) 的 AllianceWarData 根对象
            WarCandidate war = findWarDataRoot(regions, clans);
            if (war == null) {
                return "{\"ok\":false,\"error\":\"定位到部落对象但未匹配到 AllianceWarData 根结构\",\"clan_candidates\":"
                    + clans.size() + "}";
            }

            // Phase 3: 解析敌我成员
            List<MemberInfo> ourMembers = loadMembers(regions, war.ourClan);
            List<MemberInfo> oppMembers = loadMembers(regions, war.oppClan);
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
            List<AttackEvent> events = isPrep ? Collections.<AttackEvent>emptyList() : loadAttackEvents(regions, war);
            // 按剩余时间降序排列（越早发生的进攻剩余时间越大），确保第 1 攻 / 第 2 攻时间顺序准确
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

            // 回填每个基地的最佳防守记录（被对方打出的最高星数/最高摧毁率）
            for (MemberInfo m : ourMembers) {
                m.bestDef = bestOnOur.get(m.tag);
            }
            for (MemberInfo m : oppMembers) {
                m.bestDef = bestOnOpp.get(m.tag);
            }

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
                ourMembers, oppMembers, elapsedMs, totalLoadedBytes);
        } finally {
            if (raf != null) {
                try { raf.close(); } catch (Exception ignored) {}
            }
        }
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
        try {
            return Long.parseLong(s, 16);
        } catch (Exception e) {
            return -1L;
        }
    }

    private static void classifyRegion(Region r, List<Region> scudo, List<Region> fallback) {
        if ("[anon:scudo:primary]".equals(r.name)) {
            scudo.add(r);
        } else if ("[anon:libc_malloc]".equals(r.name) || "[heap]".equals(r.name) || r.name.length() == 0) {
            fallback.add(r);
        }
    }

    private static byte[] readRegionSafe(FileChannel ch, long start, int size, ByteBuffer chunk) {
        byte[] out = new byte[size];
        int off = 0;
        while (off < size) {
            int want = Math.min(CHUNK_BYTES, size - off);
            chunk.clear();
            chunk.limit(want);
            try {
                int n = ch.read(chunk, start + off);
                if (n <= 0) break;
                chunk.flip();
                chunk.get(out, off, n);
                off += n;
            } catch (Exception e) {
                if (off == 0) return null;
                break;
            }
        }
        return off > 0 ? out : null;
    }

    private static List<ClanCandidate> findWarClans(List<Region> regions) {
        List<ClanCandidate> out = new ArrayList<ClanCandidate>();
        for (Region r : regions) {
            byte[] d = r.data;
            if (d == null || d.length < 0x50) continue;
            int idx = 0;
            while ((idx = indexOf(d, CLAN_SIG, idx)) != -1) {
                long clanPtr = r.start + idx - 8L;
                ClanCandidate cand = tryParseWarClan(regions, clanPtr);
                if (cand != null) {
                    out.add(cand);
                }
                idx += 4;
            }
        }
        return out;
    }

    private static ClanCandidate tryParseWarClan(List<Region> regions, long clanPtr) {
        if (clanPtr <= 0x100000000L) return null;
        long infoPtr = readU64(regions, clanPtr + 0x38L);
        long arrObjPtr = readU64(regions, clanPtr + 0x40L);
        if (infoPtr <= 0x100000000L || arrObjPtr <= 0x100000000L) return null;

        long clanIdPtr = readU64(regions, infoPtr);
        String tag = readLogicLongTag(regions, clanIdPtr);
        if (tag.length() < 4 || tag.charAt(0) != '#') return null;

        String name = readScString(regions, infoPtr + 0x08L);
        if (name.length() == 0) return null;

        int level = readI32(regions, infoPtr + 0x1cL);
        if (level < 1 || level > 60) return null;

        long arrData = readU64(regions, arrObjPtr);
        int size = readI32(regions, arrObjPtr + 0x08L);
        int cap = readI32(regions, arrObjPtr + 0x0cL);
        if (arrData <= 0x100000000L || size < 5 || size > 50 || cap < size || cap > 64) return null;

        ClanCandidate c = new ClanCandidate();
        c.ptr = clanPtr;
        c.tag = tag;
        c.name = name;
        c.level = level;
        c.size = size;
        c.arrData = arrData;
        return c;
    }

    private static WarCandidate findWarDataRoot(List<Region> regions, List<ClanCandidate> clans) {
        Map<Long, ClanCandidate> byPtr = new HashMap<Long, ClanCandidate>();
        for (ClanCandidate c : clans) byPtr.put(c.ptr, c);

        List<WarCandidate> candidates = new ArrayList<WarCandidate>();
        for (Region r : regions) {
            byte[] d = r.data;
            if (d == null || d.length < 0x80) continue;
            // 按 8 字节对齐扫描相邻的 (ourClanPtr, oppClanPtr)
            int limit = d.length - 16;
            for (int off = 0; off <= limit; off += 8) {
                long p0 = getU64LE(d, off);
                ClanCandidate c0 = byPtr.get(p0);
                if (c0 == null) continue;
                long p1 = getU64LE(d, off + 8);
                if (p1 == p0) continue;
                ClanCandidate c1 = byPtr.get(p1);
                if (c1 == null || c0.size != c1.size) continue;

                long warBase = r.start + off - 0x28L;
                int warState = readI32(regions, warBase + 0x10L);
                long endEpoch = readU32(regions, warBase + 0x14L);
                int atkPerMember = readI32(regions, warBase + 0x18L);
                if (warState < 1 || warState > 7) continue;
                if (atkPerMember < 1 || atkPerMember > 2) continue;
                if (endEpoch < 1600000000L || endEpoch > 2500000000L) continue;

                long v1Begin = readU64(regions, warBase + 0x50L);
                long v1End = readU64(regions, warBase + 0x58L);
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
                wc.validMemberScore = scoreMembers(regions, c0) + scoreMembers(regions, c1);
                candidates.add(wc);
            }
        }
        if (candidates.isEmpty()) return null;
        // 如有多个候选，优先有效成员多且 endEpoch 更新的那份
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

    private static int scoreMembers(List<Region> regions, ClanCandidate c) {
        int score = 0;
        for (int i = 0; i < Math.min(3, c.size); i++) {
            long mp = readU64(regions, c.arrData + i * 8L);
            if (mp <= 0x100000000L) continue;
            int pos0 = readI32(regions, mp + 0xc4L);
            int thRaw = readI32(regions, mp + 0x6cL);
            if (pos0 == i && thRaw >= 0 && thRaw <= 25) score++;
        }
        return score;
    }

    private static List<MemberInfo> loadMembers(List<Region> regions, ClanCandidate clan) {
        List<MemberInfo> list = new ArrayList<MemberInfo>();
        for (int i = 0; i < clan.size; i++) {
            long mp = readU64(regions, clan.arrData + i * 8L);
            if (mp <= 0x100000000L) continue;
            long avatarPtr = readU64(regions, mp + 0x38L);
            String tag = readLogicLongTag(regions, avatarPtr);
            String name = readScString(regions, mp + 0x48L);
            int thRaw = readI32(regions, mp + 0x6cL);
            int atkUsed = readI32(regions, mp + 0x7cL);
            int pos0 = readI32(regions, mp + 0xc4L);

            MemberInfo m = new MemberInfo();
            m.pos = (pos0 >= 0 && pos0 < 50) ? (pos0 + 1) : (i + 1);
            m.tag = tag;
            m.name = name.length() > 0 ? name : ("#" + m.pos);
            // Supercell 大本营等级为 0 基（18 -> TH19）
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

    private static List<AttackEvent> loadAttackEvents(List<Region> regions, WarCandidate war) {
        List<AttackEvent> out = new ArrayList<AttackEvent>();
        if (war.v1Begin <= 0x100000000L || war.v1End <= war.v1Begin) return out;
        int count = (int) ((war.v1End - war.v1Begin) / 8L);
        for (int i = 0; i < count; i++) {
            long p = readU64(regions, war.v1Begin + i * 8L);
            if (p <= 0x100000000L) continue;
            long timeVal = readU32(regions, p + 0x10L);
            String atkClan = readLogicLongTag(regions, readU64(regions, p + 0x18L));
            String atkTag = readLogicLongTag(regions, readU64(regions, p + 0x20L));
            String defClan = readLogicLongTag(regions, readU64(regions, p + 0x28L));
            String defTag = readLogicLongTag(regions, readU64(regions, p + 0x30L));
            String atkName = readScString(regions, p + 0x38L);
            String defName = readScString(regions, p + 0x48L);
            int stars = readI32(regions, p + 0x58L);
            int newStars = readI32(regions, p + 0x5cL);
            int pct = readI32(regions, p + 0x60L);
            int dur = readI32(regions, p + 0x64L);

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
        long elapsedMs, long loadedBytes
    ) {
        StringBuilder sb = new StringBuilder(32768);
        sb.append('{');
        sb.append("\"ok\":true,\"source\":\"memory\"");
        sb.append(",\"elapsed_ms\":").append(elapsedMs);
        sb.append(",\"loaded_mb\":").append(String.format(Locale.US, "%.1f", loadedBytes / 1048576.0));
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

    // ---- 内存读取原语 ----

    private static Region findRegion(List<Region> regions, long addr, int len) {
        if (addr <= 0 || len <= 0) return null;
        for (Region r : regions) {
            if (r.data != null && addr >= r.start && (addr + len) <= r.end) {
                int off = (int) (addr - r.start);
                if (off >= 0 && off + len <= r.data.length) return r;
            }
        }
        return null;
    }

    private static int readI32(List<Region> regions, long addr) {
        Region r = findRegion(regions, addr, 4);
        if (r == null) return -1;
        int o = (int) (addr - r.start);
        byte[] d = r.data;
        return (d[o] & 0xff) | ((d[o + 1] & 0xff) << 8) | ((d[o + 2] & 0xff) << 16) | ((d[o + 3] & 0xff) << 24);
    }

    private static long readU32(List<Region> regions, long addr) {
        return readI32(regions, addr) & 0xffffffffL;
    }

    private static long readU64(List<Region> regions, long addr) {
        Region r = findRegion(regions, addr, 8);
        if (r == null) return 0L;
        return getU64LE(r.data, (int) (addr - r.start));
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

    private static String readScString(List<Region> regions, long addr) {
        int len = readI32(regions, addr + 4L);
        if (len <= 0 || len > 192) return "";
        if (len <= 7) {
            Region r = findRegion(regions, addr + 8L, len);
            if (r == null) return "";
            int o = (int) (addr + 8L - r.start);
            return decodeCleanUtf8(r.data, o, len);
        }
        long ptr = readU64(regions, addr + 8L);
        Region r = findRegion(regions, ptr, len);
        if (r == null) return "";
        int o = (int) (ptr - r.start);
        return decodeCleanUtf8(r.data, o, len);
    }

    private static String decodeCleanUtf8(byte[] data, int off, int len) {
        for (int i = 0; i < len; i++) {
            if (data[off + i] == 0) return "";
        }
        String s = new String(data, off, len, StandardCharsets.UTF_8);
        if (s.indexOf('\ufffd') != -1) return "";
        return s;
    }

    private static String readLogicLongTag(List<Region> regions, long ptr) {
        if (ptr <= 0x100000000L) return "";
        Region r = findRegion(regions, ptr, 8);
        if (r == null) return "";
        int o = (int) (ptr - r.start);
        byte[] d = r.data;
        long hi = ((d[o] & 0xffL) | ((d[o + 1] & 0xffL) << 8) | ((d[o + 2] & 0xffL) << 16) | ((d[o + 3] & 0xffL) << 24));
        long lo = ((d[o + 4] & 0xffL) | ((d[o + 5] & 0xffL) << 8) | ((d[o + 6] & 0xffL) << 16) | ((d[o + 7] & 0xffL) << 24));
        return decodeTag(hi, lo);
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

    private static int indexOf(byte[] haystack, byte[] needle, int fromIndex) {
        int max = haystack.length - needle.length;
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
