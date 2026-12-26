import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { TRACKED_TECH } from "@/config/insights";
import { CLOSERS, FUTURE_NOTES, OPENERS } from "@/config/jarvis";
import { briefCharts, briefImages } from "@/lib/brief/charts";
import { brief2, computeBrief } from "@/lib/brief/compute";
import { pickTheme, themeOfSubject } from "@/lib/brief/theme";
import { stem } from "@/lib/brief/issues";
import { josa } from "@/lib/brief/josa";
import { renderBriefHtml, renderBriefText } from "@/lib/brief/render";
import { upsertBriefRow, __setClient, listBriefTopics } from "@/lib/store/sheets";
import type { Article } from "@/lib/types";
import { createFakeSheets } from "./fakeSheets";

// 한국 시간 2026-12-28(월) 03:37
const NOW = new Date("2026-12-27T18:37:00Z");
let n = 0;
const art = (title: string, date: string, extra: Partial<Article> = {}): Article => ({
  id: `B${++n}`, collectedAt: date, publishedAt: `${date}T03:00:00Z`, source: "매체", region: "KR", title, link: `https://x/${n}?a=1&b=2`,
  summary: "", category: "기타", keywords: [], selected: false, ...extra,
});

const base = () => [
  // 앞 4주: 소터가 매주 2건, AMR 1건
  ...["2026-11-25", "2026-12-02", "2026-12-09", "2026-12-16"].flatMap((d, i) => [art(`소터 증설 소식 ${i}번째 현장`, d), art(`분류기 신제품 공개 행사 ${i}회차`, d), art(`AMR 시범 운영 ${i}단계`, d)]),
  // 지난주(12/21~12/27)
  art("휴머노이드 물류센터 투입 시범 운영 시작", "2026-12-21"),
  art("물류센터 휴머노이드 투입 시범 운영 시작한다", "2026-12-22", { source: "다른 매체" }),
  art("휴머노이드 스타트업 투자 유치 성공", "2026-12-23"),
  art("CJ대한통운, 터미널 자동화 지연 우려", "2026-12-24", { summary: "CJ대한통운은 일정이 지연됐다고 밝혔다." }),
  art("AMR 도입 확대하는 유통사", "2026-12-25"),
];

describe("월요일 티아 브리핑", () => {
  it("한국 시간 기준 지난주 월~일만 다루고, 오늘 기사와 그 전 기사는 섞지 않음", () => {
    const edge = [art("AMR 일요일 밤", "x", { publishedAt: "2026-12-27T14:59:00Z" }), art("AMR 월요일 새벽", "x", { publishedAt: "2026-12-27T15:01:00Z" }), art("AMR 전주 일요일", "x", { publishedAt: "2026-12-20T14:59:00Z" })];
    const b = computeBrief(edge, { now: NOW });
    expect([b.key, b.from, b.to, b.total]).toEqual(["2026-12-28", "2026-12-21", "2026-12-27", 1]);
    // 주중에 다시 돌려도 같은 주를 다룬다
    expect(computeBrief(edge, { now: new Date("2026-12-31T03:00:00Z") }).key).toBe("2026-12-28");
  });

  it("앞 4주 평균과 비교해 새로 등장·줄어듦을 찾고 숫자가 실제 건수와 같음", () => {
    const b = computeBrief(base(), { now: NOW });
    expect(b.priorWeeks).toBe(4);
    expect(b.avgTotal).toBe(3);
    expect(b.shifts.find((s) => s.name === "휴머노이드")).toMatchObject({ now: 3, avg: 0, kind: "new" });
    expect(b.shifts.find((s) => s.name === "소터")).toMatchObject({ now: 0, avg: 2, kind: "down" });
    expect(b.changes.join()).toContain("**소터**는 주 평균 2건에서 0건");
  });

  it("같은 소식은 하나로 묶고, 동종사 리스크 기사도 주요 기사에 듦", () => {
    const b = computeBrief(base(), { now: NOW });
    const dup = b.picks.filter((p) => p.title.includes("시범 운영 시작"));
    expect(dup).toHaveLength(1);
    expect(dup[0].others).toBe(1);
    const cj = b.picks.find((p) => p.peers.includes("CJ대한통운"))!;
    expect(cj.signal).toBe("doubt");
    expect(b.questions.some((q) => q.includes(cj.title))).toBe(true);
  });

  // 2026-12-27 시험 메일에서 실제로 잘못 뽑힌 제목들
  it("주요 기사: 학회·수상·국방은 빼고, 한 매체의 연재를 큰 소식으로 치지 않으며, 동종사와 사업 소식을 앞에 둠", () => {
    const d = "2026-12-22", robot = { source: "로봇신문", keywords: ["피지컬 AI", "휴머노이드"] };
    const b = computeBrief([
      art("[제6회 국방로봇학회 학술대회] 초청강연 1, 2, 3, 4", d, { ...robot, summary: "피지컬 AI 실증과 도입 확대를 주제로 강연했다." }),
      art("[제6회 국방로봇학회 학술대회] 초청강연 5, 6, 7, 8", d, robot),
      art("여수광양항만공사, 공공혁신 최우수상 수상", d, { summary: "수상작은 '광양항 피지컬 AI 항만' 구축이다." }),
      art("해군, 피지컬 AI 무인 전투체계 실증 확대", d),
      art("특징주 로봇주 급등, 휴머노이드 양산 기대", d),
      art("美 애질리티 로보틱스, 차세대 휴머노이드 로봇 '디짓 5' 공개", d),
      art("민간에 열리는 국방물류시장, “물류기업의 새로운 성장 기회”", d, { summary: "군수 물류 위탁 계약이 늘고 있다." }),
      art("한진, 대전 허브 자동 분류 설비 증설로 처리량 확대", d, { summary: "한진은 화주 물량 증가에 대응한다고 밝혔다." }),
      art("대형 화주 물류센터 운영 입찰, 3PL 경쟁 치열", d),
    ], { now: NOW });
    const titles = b.picks.map((p) => p.title);
    expect(titles[0]).toContain("한진");
    expect(titles.join()).not.toMatch(/학회|최우수상|해군|특징주/);
    expect(titles.join()).toContain("입찰"); // 추적 기술이 없어도 사업 소식이면 듦
    expect(titles.join()).toContain("국방물류시장");
    expect(b.skipped).toEqual({ "학회·강연": 1, "수상·인증 홍보": 1, 국방: 1, 주가: 1 });
    const points = b.picks.map((p) => p.point).filter(Boolean);
    expect(new Set(points).size).toBe(points.length);
    expect(b.total).toBe(9); // 건수 집계는 그대로
  });

  it("이번 주 초점: 기사 내용에 따라 제목·첫 기사·섹션 순서가 바뀌고, 지난주와 비슷하면 다른 관점이 앞에 옴", () => {
    const d = "2026-12-22";
    const past = ["2026-12-02", "2026-12-09", "2026-12-16"].flatMap((x, i) => [art(`AMR 도입 사례 ${i}호 물류센터 구축`, x), art(`한진 허브 증설 투자 ${i}차`, x), art(`소터 출시 소식 ${i}번`, x)]);
    const peerWeek = [...past, art("한진, 대전 허브 증설 계약 수주", d), art("CJ대한통운, 화주 물류센터 3곳 신규 가동", d), art("롯데글로벌로지스, 자동화 투자 확대로 비용 절감", d)];
    const ruleWeek = [...past, art("택배 노조 파업 예고, 물류센터 운영 차질 우려", d), art("야간 노동 규제 법안 발의, 물류센터 인건비 부담", d), art("중대재해 규제 강화, 창고 안전보건 기준 개정안", d)];
    const p = computeBrief(peerWeek, { now: NOW }), r = computeBrief(ruleWeek, { now: NOW });
    expect(p.theme.key).toBe("peer");
    expect(p.picks[0].peers.length).toBeGreaterThan(0);
    expect(p.subject).toContain("· 동종사 동향: ");
    expect(p.picks.map((x) => x.title).slice(0, 2).join()).toContain("한진, 대전 허브 증설 계약 수주"); // 동종사 수주가 앞에
    expect(themeOfSubject(p.subject)).toBe("peer");
    expect(r.theme.key).toBe("rule");
    expect(p.theme).toMatchObject({ count: 3, pct: 100 });
    const order = (s: string) => [...s.matchAll(/\[(무엇이 중요|무엇이 달라|미래물류|함께)/g)].map((m) => m[1]);
    expect(order(renderBriefText(p))).not.toEqual(order(renderBriefText(r)));
    // 지난주와 지지난주에 동종사를 다뤘다면 같은 기사라도 다른 관점
    expect(computeBrief(peerWeek, { now: NOW, recentThemes: ["peer", "peer"] }).theme.key).not.toBe("peer");
    // 다시 돌려도 결과가 같다
    expect(computeBrief(peerWeek, { now: NOW }).subject).toBe(p.subject);
  });

  it("새로 떠오른 이슈: 목록에 없는 화제를 스스로 찾고, 크면 이번 주 초점이 됨", () => {
    const words = ["부산 센터 냉방 공사 마무리", "전기 화물차 충전소 늘린다", "물류 인력 채용 설명회", "수입 신선식품 창고 부족", "포장재 재활용 의무화 논의", "화물 운송료 협상 시작"];
    const past = ["2026-11-25", "2026-12-02", "2026-12-09", "2026-12-16"].flatMap((d, i) => words.map((w, k) => art(`${w} ${"가나다라"[i]}안`, d, { source: `매체${k % 3}` })));
    const now = [
      art("항만 적체 장기화, 수출 화물 발 묶였다", "2026-12-21", { source: "가" }), art("항만 적체에 납기 비상 걸린 화주", "2026-12-22", { source: "나" }),
      art("컨테이너 부족까지 겹친 항만 적체", "2026-12-23", { source: "다" }), art("정부, 항만 적체 해소 대책 내놓는다", "2026-12-24", { source: "가" }),
      ...words.slice(0, 4).map((w) => art(`${w} 마안`, "2026-12-25")),
    ];
    const b = computeBrief([...past, ...now], { now: NOW });
    expect(b.issues.map((i) => i.label)).toEqual(["항만 적체"]);
    expect(b.issues[0]).toMatchObject({ now: 4, avg: 0, outlets: 3 });
    expect(b.issues[0].articles).toHaveLength(2);
    expect(b.theme.key).toBe("issue");
    expect(themeOfSubject(b.subject)).toBe("issue");
    expect(b.picks[0].title).toContain("항만 적체");
    expect(renderBriefHtml(b)).toContain("새로 떠오른 이슈");
    // 한 매체의 연재, 비교할 과거가 없는 경우, 늘 나오던 화제는 이슈가 아님
    expect(computeBrief([...past, ...now.map((a) => ({ ...a, source: "가" }))], { now: NOW }).issues).toEqual([]);
    expect(computeBrief(now, { now: NOW }).issues).toEqual([]);
    const usual = ["2026-12-02", "2026-12-09", "2026-12-16"].flatMap((d) => now.slice(0, 4).map((a) => ({ ...a, id: `${a.id}${d}`, publishedAt: `${d}T03:00:00Z` })));
    expect(computeBrief([...usual, ...now], { now: NOW }).issues).toEqual([]);
  });

  // 2026-12-27 시험 메일: "원가" 와 "절감" 이 따로 잡혀 같은 기사가 두 번 실렸다
  it("뜻이 같은 표현은 한 이슈로 묶고, 맥락이 다르면 섞지 않으며, 같은 기사를 두 이슈에 싣지 않음", () => {
    const words = ["부산 센터 냉방 공사 마무리", "전기 화물차 충전소 늘린다", "물류 채용 설명회", "수입 신선식품 창고 부족", "포장재 재활용 의무화 논의", "화물 협상 시작"];
    const past = ["2026-11-25", "2026-12-02", "2026-12-09", "2026-12-16"].flatMap((d, i) => words.map((w, k) => art(`${w} ${"가나다라"[i]}안`, d, { source: `매체${k % 3}` })));
    const d = "2026-12-22", s = (i: number) => ({ source: ["물류신문", "로봇신문", "카고뉴스"][i % 3] });
    const cost = [
      art("니어솔루션, 주문 묶음으로 물류센터 숨은 비용 잡는다", d, { ...s(0), summary: "물류센터의 숨은 원가를 줄일 해법이다." }),
      art("창고 원가절감 해법 찾는 화주들", d, s(1)), art("배송 동선 바꿔 물류비 낮춘 유통사", d, s(2)),
      art("인건비 절감 나선 풀필먼트 업계", d, s(0)), art("공동 배송으로 비용 절감", d, s(1)),
    ];
    const other = [art("中 엔진AI, 로봇 원가 1000만원 대 진입", d, s(1)), art("전기 화물차로 탄소 절감 나선 운송사", d, s(2))];
    const b = computeBrief([...past, ...cost, ...other], { now: NOW });
    expect(b.issues.map((i) => i.label)).toEqual(["원가절감"]);
    expect(b.issues[0].now).toBe(5); // 로봇 원가·탄소 절감은 세지 않음
    expect(b.subject).toContain("새 이슈: 원가절감");
    const links = b.issues.flatMap((i) => i.articles.map((a) => a.link));
    expect(new Set(links).size).toBe(links.length);

    // 개념 목록에 없는 말도 이어 쓰는 사례가 있으면 합친다
    const auto = [
      art("요소수 품귀에 새벽 화물차 운행 비상", d, s(0)), art("지방 배송 기사들, 요소수 확보전 나선 까닭", d, s(1)), art("정부 비축분 풀어 요소수 품귀 막는다, 물류 현장 안도", d, s(2)),
      art("주유소마다 품귀, 요소수 가격 두 배로 뛰어 운송사 울상", d, s(0)), art("창고 지게차까지 멈출라… 요소수 품귀 장기화", d, s(1)),
    ];
    const a = computeBrief([...past, ...auto], { now: NOW });
    expect(a.issues.map((i) => i.label)).toEqual(["요소수 품귀"]);
  });

  it("이슈 이름: 조사는 떼고, 낱말의 일부는 떼지 않음", () => {
    const v = new Set(["환율", "적체"]);
    expect(["환율이", "적체로", "고속도로", "물류센터에서", "Amazon"].map((w) => stem(w, v))).toEqual(["환율", "적체", "고속도로", "물류센터", "Amazon"]);
  });

  it("동종사 소식이 많아도 초점이 다르면 2건까지만", () => {
    const s = (peer: boolean, score: number) => ({ score, peer, signal: "adopt" as const, tech: true, rising: false, angles: [] });
    expect(pickTheme([s(true, 9), s(false, 5)], []).key).toBe("adopt"); // 동종사 1건으로는 초점이 되지 않음
    const b = computeBrief([..."가나다라마".split("").map((c, i) => art(`${["한진", "CJ대한통운", "쿠팡", "컬리", "현대글로비스"][i]}, ${["대전 허브 증설", "신규 화주 확보", "새벽배송 확대", "냉장센터 가동", "해외 거점 구축"][i]} ${c}`, "2026-12-22")), ...["AMR 도입한 식품 창고 인건비 절감", "소터 교체로 처리량 확대, 신규 계약", "AS/RS 구축 입찰에 화주 관심", "팔레타이징 로봇 가동, 생산성 개선"].map((x) => art(x, "2026-12-23"))], { now: NOW, recentThemes: ["peer"] });
    expect(b.theme.key).not.toBe("peer");
    const peers = b.picks.filter((p) => p.peers.length).length;
    expect(peers).toBeGreaterThanOrEqual(1);
    expect(peers).toBeLessThanOrEqual(2);
  });

  it("비슷한 글자에 속지 않음: 화주가·수상운송·계약 수주", () => {
    for (const t of ["AMR 도입한 화주가 늘었다, 물류센터 계약 확대", "AS/RS 갖춘 수상운송 터미널 구축 계약"]) expect(computeBrief([art(t, "2026-12-22")], { now: NOW }).picks).toHaveLength(1);
  });

  it("요약의 기자·기고자 표기를 지우고 문장 단위로 자름", () => {
    expect(brief2("[제주=조규남 전문기자] 개막 이튿날 행사가 시작되었다.이번 대회는 이어진다.")).toBe("개막 이튿날 행사가 시작되었다. 이번 대회는 이어진다.");
    expect(brief2("국방대학교 이정환 초빙교수국군 상비병력은 감소세에 있다.")).toBe("국군 상비병력은 감소세에 있다.");
    expect(brief2("최용덕 니어솔루션 본부장이커머스 물류 현장이 압박을 받고 있다.")).toBe("이커머스 물류 현장이 압박을 받고 있다.");
    expect(brief2("홍길동 한빛물류 대표는 계획을 밝혔다.")).toBe("홍길동 한빛물류 대표는 계획을 밝혔다.");
    expect(brief2("성장률은 3.5%다. [단독] 표기는 둔다.")).toBe("성장률은 3.5%다. [단독] 표기는 둔다.");
  });

  it("최근 해설한 주제는 건너뜀", () => {
    expect(computeBrief(base(), { now: NOW }).future?.name).toBe("휴머노이드");
    expect(computeBrief(base(), { now: NOW, recentTopics: ["휴머노이드"] }).future?.name).toBe("AMR");
  });

  it("비교할 과거가 없거나 지난주 기사가 없어도 지어내지 않고 그대로 알림", () => {
    const first = computeBrief([art("AMR 도입", "2026-12-22")], { now: NOW });
    expect(first.avgTotal).toBeNull();
    expect(first.changes[0]).toContain("비교할 이전 기사가 아직 없습니다");
    const none = computeBrief([], { now: NOW });
    expect(none.changes[0]).toContain("수집된 기사가 없습니다");
    expect(renderBriefHtml(none)).not.toContain("무엇이 중요했나");
  });

  it("메일 HTML: 이름 자리만 남기고, 특수문자를 처리하며, 메일에서 깨지는 요소가 없음", () => {
    const arts = [...base(), art('AMR <script>alert(1)</script> 도입 & "확대"', "2026-12-26")];
    const b = computeBrief(arts, { now: NOW });
    const html = renderBriefHtml(b);
    expect(html).toContain("{{OWNER}}의 인텔리전트 티아 (TIA)");
    expect(html).toContain("Tech Innovation Assistant");
    expect(html + b.subject).not.toMatch(/자비스|타비스/);
    expect(html).not.toMatch(/<script|<div|<svg|class=/);
    expect(html).toContain("a=1&amp;b=2");
    expect(html).not.toContain("**");
    expect(renderBriefText(b)).not.toContain("**");
  });

  it("다이어그램: 첨부 이미지로 연결되고, 값이 계산 결과와 같으며, 근거가 모자라면 그리지 않음", () => {
    const b = computeBrief(base(), { now: NOW });
    const charts = briefCharts(b);
    const html = renderBriefHtml(b);
    for (const c of briefImages(b)) expect(html).toContain(`src="cid:${c.id}"`);
    expect(charts.find((c) => c.id === "shift")!.alt).toContain("소터 2건 → 0건");
    expect(b.daily).toHaveLength(7);
    expect(b.daily.reduce((s, n) => s + n, 0)).toBe(b.total);
    expect(b.mix.reduce((s, m) => s + m.count, 0)).toBe(b.total);
    expect(briefCharts(computeBrief([], { now: NOW }))).toEqual([]);
  });

  it("팀 전체가 받는 메일: 특정인을 부르거나 가벼운 농담을 하지 않음", () => {
    const all = [...Object.values(OPENERS).flat(), ...CLOSERS].join();
    expect(all).not.toMatch(/척|수당|반품|커피|님,/);
    const text = renderBriefText(computeBrief(base(), { now: NOW }));
    expect(text.replace("저는 {{OWNER}}의 인텔리전트 어시스턴트", "")).not.toContain("{{OWNER}}"); // 첫 호 소개에서 한 번만
  });

  it("추적 기술 전부에 해설이 있음", () => {
    expect(TRACKED_TECH.filter((t) => !FUTURE_NOTES[t.name])).toEqual([]);
  });

  it("조사와 요약 자르기", () => {
    expect(["소터", "AMR", "디지털 트윈", "AGV"].map((w) => w + josa(w, "은", "는"))).toEqual(["소터는", "AMR은", "디지털 트윈은", "AGV는"]);
    expect(brief2("짧다.")).toBe("짧다.");
    const long = `${"가".repeat(60)}했다. ${"나".repeat(200)}`;
    expect(brief2(long)).toBe(`${"가".repeat(60)}했다.`);
  });
});

/** apps-script/Jarvis.gs 를 가짜 구글 환경에서 실행 */
function runJarvis(rows: string[][], nowIso: string, team = "") {
  let now = Date.parse(nowIso);
  const triggers: { fn: string; at?: number; weekly?: string }[] = [];
  const mails: { to: string; subject: string; body: string; name?: string; replyTo?: string; htmlBody?: string; inlineImages?: Record<string, unknown> }[] = [];
  const props = new Map<string, string>();
  class FakeDate extends Date {
    constructor(v?: string | number) { super(v ?? now); }
    static now() { return now; }
  }
  const ctx = vm.createContext({
    Date: FakeDate, Logger: { log() {} },
    ScriptApp: {
      WeekDay: { MONDAY: "MONDAY" },
      getProjectTriggers: () => triggers.map((t) => ({ t, getHandlerFunction: () => t.fn })),
      deleteTrigger: (x: { t: (typeof triggers)[number] }) => triggers.splice(triggers.indexOf(x.t), 1),
      newTrigger: (fn: string) => {
        const t: (typeof triggers)[number] = { fn };
        const c = { timeBased: () => c, onWeekDay: (d: string) => ((t.weekly = d), c), atHour: () => c, inTimezone: () => c, at: (d: Date) => ((t.at = d.getTime()), c), after: (ms: number) => ((t.at = now + ms), c), create: () => triggers.push(t) };
        return c;
      },
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props.get(k) ?? null, setProperty: (k: string, v: string) => props.set(k, v) }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => "me@example.com" }) },
    Utilities: { base64Decode: (s: string) => s.length, newBlob: (n: number, type: string, name: string) => ({ n, type, name }), formatDate: (d: Date) => new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10) },
    MailApp: { getRemainingDailyQuota: () => 100, sendEmail: (m: (typeof mails)[number]) => mails.push(m) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => ({ getLastRow: () => rows.length, getMaxColumns: () => 26, getRange: (r: number, _c: number, h: number, w: number) => ({ getValues: () => rows.slice(r - 1, r - 1 + h).map((x) => Array.from({ length: w }, (_, i) => x[i] ?? "")) }) }) }) },
  });
  vm.runInContext(fs.readFileSync(path.join(process.cwd(), "apps-script/Jarvis.gs"), "utf8").replace("var OWNER_NAME = '책임'", "var OWNER_NAME = '홍길동 <책임>'").replace("var TEAM_TO = ''", `var TEAM_TO = '${team}'`), ctx);
  return {
    mails, triggers, call: (fn: string) => vm.runInContext(`${fn}()`, ctx),
    /** 다음 1회성 예약 시각으로 이동해 실행 */
    next() { const t = triggers.find((x) => x.at)!; now = t.at!; this.call(t.fn); return new Date(t.at!).toISOString(); },
  };
}

describe("첫 호 소개", () => {
  it("12월 28일 메일에만 들어가고, 숫자는 실제 집계이며, 다음 주부터는 평소 인사로 돌아감", () => {
    const b = computeBrief(base(), { now: NOW }), html = renderBriefHtml(b), text = renderBriefText(b);
    expect(b.key).toBe("2026-12-28");
    expect(b.subject).toMatch(/^\[티아\] 첫 월요일 물류 브리핑 · /);
    for (const s of [html, text]) {
      expect(s).toContain("처음 인사드립니다. 티아입니다.");
      expect(s).toContain(`매체 ${b.outlets}곳의 기사 ${b.total}건`);
      expect(s).not.toContain(b.opener);
    }
    expect(html).not.toMatch(/<div|<svg|class=|\*\*/);
    const next = computeBrief(base(), { now: new Date(NOW.getTime() + 7 * 86400_000) });
    expect(next.first).toBe(false);
    expect(renderBriefHtml(next) + renderBriefText(next) + next.subject).not.toMatch(/처음 인사|이렇게 일합니다|첫 월요일/);
  });
});

describe("티아 발송 스크립트 (apps-script/Jarvis.gs)", () => {
  const seed = async () => {
    const fake = createFakeSheets();
    process.env.GOOGLE_SHEETS_SPREADSHEET_ID = "x";
    __setClient(fake.client);
    const b = computeBrief(base(), { now: NOW });
    const row = { key: b.key, subject: b.subject, topic: b.future!.name, createdAt: "t", text: renderBriefText(b), html: renderBriefHtml(b).padEnd(60_000, " "), images: { mix: "QUJD".repeat(20_000), shift: "QQ==" } };
    await upsertBriefRow(row);
    await upsertBriefRow(row); // 다시 만들어도 한 줄
    expect(await listBriefTopics()).toEqual([{ key: "2026-12-28", subject: b.subject, topic: "휴머노이드" }]);
    __setClient(null);
    return fake.tabs.get("Weekly_Briefs")!.map((r) => r.map(String));
  };

  it("웹이 저장한 줄을 읽어 월요일 7시 30분에 한 번만, 이름을 넣어 보냄", async () => {
    const j = runJarvis(await seed(), "2026-12-27T20:20:00Z"); // 월 05:20 KST
    j.call("installJarvis");
    j.call("installJarvis"); // 두 번 설치해도 예약은 하나
    expect(j.triggers).toHaveLength(1);
    j.call("jarvisWakeUp");
    expect(j.next()).toBe("2026-12-27T22:30:00.000Z"); // 07:30 KST
    expect(j.mails).toHaveLength(1);
    expect(j.mails[0].to).toBe("me@example.com");
    expect(j.mails[0].htmlBody).toContain("홍길동 &lt;책임&gt;의 인텔리전트 티아");
    expect(j.mails[0]).toMatchObject({ name: "티아", replyTo: "me@example.com" });
    expect(j.mails[0].htmlBody).toContain("</html>");
    expect(j.mails[0].htmlBody! + j.mails[0].body).not.toContain("{{OWNER}}");
    expect(j.mails[0].inlineImages).toEqual({ mix: { n: 80_000, type: "image/png", name: "mix.png" }, shift: { n: 4, type: "image/png", name: "shift.png" } });
    j.call("jarvisDeliver");
    expect(j.mails).toHaveLength(1);
  });

  it("팀 주소를 넣으면 월요일 메일은 팀으로, 시험·장애 알림은 본인에게만", async () => {
    const j = runJarvis(await seed(), "2026-12-27T20:20:00Z", "team@example.com");
    j.call("sendJarvisTest");
    j.call("jarvisWakeUp");
    j.next();
    expect(j.mails.map((m) => m.to)).toEqual(["me@example.com", "team@example.com"]);
    const none = runJarvis([["발송일(월)"]], "2026-12-27T20:20:00Z", "team@example.com");
    none.call("jarvisWakeUp");
    for (let i = 0; i < 7; i++) none.next();
    expect(none.mails.map((m) => m.to)).toEqual(["me@example.com"]);
  });

  it("브리핑이 없으면 30분씩 기다리다가 알림 메일을 보내고 멈춤", () => {
    const j = runJarvis([["발송일(월)"]], "2026-12-27T20:20:00Z");
    j.call("jarvisWakeUp");
    for (let i = 0; i < 7; i++) j.next();
    expect(j.mails).toHaveLength(1);
    expect(j.mails[0].subject).toContain("준비하지 못했습니다");
    expect(j.triggers).toHaveLength(0);
  });
});
