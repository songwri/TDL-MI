import { describe, expect, it } from "vitest";
import { CHAPTERS, EVENTS, MILESTONES, STORY_END } from "@/config/brief-story";
import { THEMES } from "@/config/brief-themes";
import { TRACKED_TECH } from "@/config/insights";
import { FIRST_ISSUE } from "@/config/jarvis";
import { briefImages } from "@/lib/brief/charts";
import { computeBrief } from "@/lib/brief/compute";
import { renderBriefHtml, renderBriefText } from "@/lib/brief/render";
import { activeEvents, chapterAt, issueNo, phaseOf } from "@/lib/brief/story";
import { themeOfSubject } from "@/lib/brief/theme";
import type { Article } from "@/lib/types";

const DAY = 86_400_000;
const add = (d: string, n: number) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
const at = (key: string) => new Date(`${key}T03:37:00+09:00`);
let n = 0;
const art = (title: string, date: string, extra: Partial<Article> = {}): Article => ({ id: `S${++n}`, collectedAt: date, publishedAt: `${date}T03:00:00Z`, source: "매체", region: "KR", title, link: `https://x/${n}`, summary: "", category: "기타", keywords: [], selected: false, ...extra });
const ev = (name: string) => EVENTS.find((e) => e.short === name)!;

describe("올해의 이야기", () => {
  it("장은 월요일에 시작해 빈 주 없이 이어지고, 일정은 날짜순이며 출처가 있음", () => {
    expect(CHAPTERS[0].from).toBe(FIRST_ISSUE);
    for (const d of [...CHAPTERS.map((c) => c.from), STORY_END]) expect(new Date(d).getUTCDay()).toBe(1);
    expect(CHAPTERS.map((c) => c.from)).toEqual([...CHAPTERS.map((c) => c.from)].sort());
    expect(EVENTS.map((e) => e.start)).toEqual([...EVENTS.map((e) => e.start)].sort());
    const known = new Set(TRACKED_TECH.map((t) => t.name));
    for (const e of EVENTS) {
      expect(e.end >= e.start && e.source.length > 0).toBe(true);
      expect(phaseOf(e, "2026-06-01")).toBeNull();
    }
    for (const t of [...CHAPTERS, ...EVENTS].flatMap((x) => x.techs ?? [])) expect(known.has(t)).toBe(true);
    // 제목에서 지난 초점을 되찾아야 하므로 장·행사·회차 이름이 초점 이름과 겹치면 안 된다
    const labels = new Set(Object.values(THEMES).map((t) => t.label));
    for (const s of [...CHAPTERS.map((c) => c.title), ...EVENTS.map((e) => e.short), ...Object.values(MILESTONES).map((m) => m.label)]) expect(labels.has(s)).toBe(false);
  });

  it("행사 전 → 주간 → 이후로 바뀌고, 같은 주에 겹친 박람회는 함께 다룸", () => {
    expect(["2026-12-14", "2026-12-28", "2027-01-04", "2027-01-11", "2027-01-18"].map((k) => phaseOf(ev("CES"), k))).toEqual([null, "before", "now", "after", null]);
    expect(activeEvents("2027-04-19").map((x) => x.e.short)).toEqual(["ProMat", "KOREA MAT"]);
    expect(activeEvents("2027-04-26").map((x) => `${x.e.short} ${x.phase}`)).toEqual(["ProMat after", "KOREA MAT after", "transport logistic now"]);
    expect([issueNo(FIRST_ISSUE), issueNo("2027-01-04"), issueNo("2027-01-25"), issueNo("2026-12-21")]).toEqual([1, 2, 5, 0]);
  });

  const weekly = (from: string, weeks: number) => Array.from({ length: weeks }, (_, w) => add(from, w * 7)).flatMap((m, w) => [
    art(`한진, ${w}번 허브 증설로 처리량 확대`, m), art(`물류센터 휴머노이드 시범 운영 ${w}단계`, add(m, 1)), art(`소터 교체 계약 ${w}차 수주`, add(m, 2)), art(`식품 창고 ${w}호점 인건비 절감`, add(m, 3)),
  ]);

  it("첫 호는 한 해 안내, 다음 회는 지난 회의 초점과 건수를 이어서 말함", () => {
    const arts = [...weekly("2026-11-23", 6), art("CES 2027 개막 앞둔 물류 로봇 기업", "2026-12-30")];
    const one = computeBrief(arts, { now: at("2026-12-28") });
    expect(one.story).toMatchObject({ no: 1, chapter: { index: 1, week: 1, weeks: 4 } });
    expect(one.story!.roadmap).toHaveLength(CHAPTERS.length);
    expect(one.story!.lines.join()).toContain("**CES 2027** 개막 9일 전입니다(1월 6~9일, 라스베이거스)");
    const two = computeBrief(arts, { now: at("2027-01-04"), history: [{ key: "2026-12-28", theme: "peer" }] });
    expect(two.subject).toMatch(/^\[티아\] 2회 · CES 주간 · /);
    expect(themeOfSubject(two.subject)).toBe(two.theme.key);
    expect(two.story!.roadmap).toEqual([]);
    expect(two.story!.lines.join()).toContain("지난 회에는 '동종사 동향'을 앞에 두었습니다. 관련 소식은 이번에도 1건입니다.");
    expect(two.story!.lines.join()).toContain("지난주 수집 기사 중 1건이 이 행사를 다뤘습니다.");
    // 주요 기사·새 이슈에 나온 기사를 이야기 쪽에 또 싣지 않는다
    const used = [...two.picks.map((p) => p.link), ...two.issues.flatMap((i) => i.articles.map((a) => a.link))];
    expect(two.story!.articles.some((a) => used.includes(a.link))).toBe(false);
    const html = renderBriefHtml(two);
    expect(html).not.toMatch(/<div|<svg|class=|\*\*|한 해를 이렇게/);
    for (const c of briefImages(two)) expect(html).toContain(`src="cid:${c.id}"`);
    expect(renderBriefText(two)).toContain("1장 새해의 신호 (2/4주차)");
  });

  it("5회차 돌아보기와 6주 뒤 되짚기의 숫자는 실제 기사 수와 같음", () => {
    const arts = weekly("2026-11-23", 12); // 11/23 ~ 2/14, 매주 4건
    const five = computeBrief(arts, { now: at("2027-01-25"), history: [{ key: "2026-12-28", theme: "peer" }, { key: "2027-01-04", theme: "deal" }, { key: "2027-01-11", theme: "peer" }, { key: "2027-01-18", theme: "adopt" }] });
    expect(five.subject).toContain("5회 · 한 달 돌아보기 · ");
    expect(five.story!.recap!.lines.join()).toMatch(/\*\*16건\*\*.*동종사 동향 2번, 도입 사례 1번, 수주와 비용 1번.*\*\*한진\*\* 4건/);
    const eight = computeBrief(arts, { now: at("2027-02-15") });
    expect(eight.story!.lines.join()).toContain("행사 전 6주 6건, 이후 6주 6건입니다"); // 휴머노이드 시범 운영 주 1건씩
    // 행사 전 6주치 기사가 없으면 비교하지 않는다
    expect(computeBrief(weekly("2026-12-21", 8), { now: at("2027-02-15") }).story!.lines.join()).toContain("이후 6주 동안 휴머노이드·피지컬 AI의 실증·도입 기사는 6건 나왔습니다");
  });

  it("확정 전 일정은 열렸다고 단정하지 않고, 적어 둔 해가 끝나면 평소 형식으로 나감", () => {
    const wrc = computeBrief(weekly("2027-07-19", 5), { now: at("2027-08-23") }).story!.lines.join();
    expect(wrc).toContain("예정 주간이었습니다");
    expect(wrc).toContain("확정 전 일정");
    expect(wrc).not.toContain("일정이 끝났습니다");
    expect(chapterAt(STORY_END)).toBeNull();
    const after = computeBrief(weekly("2027-11-22", 5), { now: at(STORY_END) });
    expect(after.story).toBeNull();
    expect(after.subject).toMatch(/^\[티아\] 월요일 물류 브리핑 · /);
    expect(renderBriefHtml(after) + renderBriefText(after)).not.toContain("올해의 이야기");
  });
});
