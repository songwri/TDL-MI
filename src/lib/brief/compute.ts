import { CL_RELEVANCE, PEERS, TRACKED_TECH, type StageKey } from "@/config/insights";
import { STORY_BOOST } from "@/config/brief-story";
import { PEER_CAP, THEMES, THEME_BOOST } from "@/config/brief-themes";
import { ISSUE } from "@/config/brief-issues";
import { MIN_SCORE, NOISE } from "@/config/brief-priority";
import { ASSISTANT, CLOSERS, FIRST_ISSUE, FUTURE_NOTES, OPENERS, type FutureNote } from "@/config/jarvis";
import { computeInsights, detectSignals, primarySignal, weekStart } from "@/lib/insights/compute";
import { tokenize } from "@/lib/mi";
import { extractKeywords, isPersonalNews } from "@/lib/mi/matcher";
import { subjectScore } from "@/lib/mi/subject";
import type { Article } from "@/lib/types";
import { detectIssues } from "./issues";
import { josa } from "./josa";
import { pointsFor, priority, type Priority } from "./priority";
import { chapterAt, issueNo, storyline, storyMatcher, type Storyline } from "./story";
import { MATCH, pickTheme, type Story, type ThemePick } from "./theme";

/**
 * 월요일 아침 티아 브리핑 계산. 수집 기사(제목·요약)만으로 코드가 계산하고 문장을 고른다 (AI 호출 없음).
 *
 * 비교 기준: 지난주(월~일, 한국 시간) vs 그 앞 4주의 주 평균. 기사가 하나도 없는 주(수집 전)는 평균에서 뺀다.
 */
const DAY = 86_400_000;
const PRIOR_WEEKS = 4;
const MAX_PICKS = 5;

export interface BriefPick {
  id: string;
  title: string;
  original?: string;
  link: string;
  source: string;
  publishedAt: string;
  summary: string;
  /** 고른 이유 */
  why: string;
  /** 우리 업무에서 볼 점 */
  point?: string;
  /** 같은 소식을 다룬 다른 매체 수 */
  others: number;
  signal: StageKey | "none";
  techs: string[];
  peers: string[];
}

export interface TechShift {
  name: string;
  now: number;
  /** 앞 4주의 주 평균 (소수 첫째 자리) */
  avg: number;
  kind: "new" | "up" | "down" | "flat";
}

export interface WeeklyBrief {
  /** 발송 월요일 (YYYY-MM-DD). 시트 줄의 키 */
  key: string;
  /** 첫 호: 메일 소개를 넣는다 */
  first: boolean;
  /** 지난주 기사가 나온 매체 수 */
  outlets: number;
  /** 다룬 기간 */
  from: string;
  to: string;
  subject: string;
  opener: string;
  closer: string;
  /** 1분 보고 (3줄 안팎) */
  headlines: string[];
  total: number;
  avgTotal: number | null;
  /** 비교에 쓴 앞 주 수 (0 이면 비교 불가) */
  priorWeeks: number;
  picks: BriefPick[];
  /** 주요 기사에서 뺀 이유별 건수 (실행 기록 확인용) */
  skipped: Record<string, number>;
  shifts: TechShift[];
  /** 동종사별 지난주 건수 vs 앞 4주 평균 */
  peerShifts: TechShift[];
  /** 새로 떠오른 이슈 (정해 둔 기술·초점 밖의 화제). articles 는 중요도 순 2건까지 */
  issues: { label: string; now: number; avg: number; outlets: number; articles: { title: string; link: string; source: string }[] }[];
  /** 올해의 이야기에서 이번 회의 자리 (src/config/brief-story.ts). 적어 둔 해가 끝나면 null */
  story: Storyline | null;
  /** 이번 주 초점 (src/config/brief-themes.ts) */
  theme: ThemePick;
  /** 초점 설명 한 줄. 초점이 없는 주는 빈 문자열 */
  focus: string;
  /** 요일별 기사 수 (월 → 일, 한국 시간) */
  daily: number[];
  /** 지난주 기사 성격 (원그래프). prior 는 앞 4주 비중(%), 비교할 과거가 없으면 null */
  mix: { key: StageKey | "none"; count: number; pct: number; prior: number | null }[];
  /** 성숙도 곡선 위 기술 (최근 6개월, 단계 신호 3건 이상). lastWeek = 지난주 기사에 나온 기술 */
  curve: { name: string; x: number; count: number; lastWeek: boolean }[];
  /** 달라진 점 해설 */
  changes: string[];
  future: { name: string; note: FutureNote; /** 단계 신호가 10건 이상 쌓였을 때만 말한다 */ stage?: string; reason: string } | null;
  questions: string[];
}

/** 메일 제목용으로 낱말 단위로 줄인다 */
const short = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max).replace(/\s+\S*$/, "").replace(/[,.…·]+$/, "")}…`);
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const round1 = (n: number) => Math.round(n * 10) / 10;

export const SIGNAL_TEXT: Record<StageKey, string> = { adopt: "도입·확산", pilot: "실증·시범", invest: "투자", launch: "공개·개발", doubt: "리스크" };

interface Item {
  a: Article;
  week: string;
  /** 제목·요약에 나온 기술 */
  textTechs: string[];
  /** 본문 키워드까지 포함 (건수 집계용) */
  techs: string[];
  peers: string[];
  signal: StageKey | "none";
  tokens: Set<string>;
}

const techNames = new Set(TRACKED_TECH.map((t) => t.name));

function prepare(a: Article): Item {
  const text = `${a.title} ${a.titleKo ?? ""} ${a.summary}`;
  const textTechs = extractKeywords(text).filter((k) => techNames.has(k));
  const techs = [...new Set([...a.keywords, ...textTechs])].filter((k) => techNames.has(k));
  const peers = PEERS.filter((p) => subjectScore(a.title, a.summary, p.name).isSubject || (!!a.titleKo && subjectScore(a.titleKo, a.summary, p.name).isSubject)).map((p) => p.name);
  return { a, week: weekStart(a.publishedAt), textTechs, techs, peers, signal: techs.length || peers.length ? primarySignal(detectSignals(text)) : "none", tokens: new Set(tokenize(a.titleKo || a.title)) };
}

/** 제목 단어가 절반 이상 겹치면 같은 소식으로 본다 */
function sameStory(x: Item, y: Item): boolean {
  let n = 0;
  for (const t of x.tokens) if (y.tokens.has(t)) n++;
  const small = Math.min(x.tokens.size, y.tokens.size);
  return small >= 4 && n / small >= 0.5;
}

/** 요약 맨 앞의 기자·기고자 표기. 예: "[제주=홍길동 전문기자] ", "국방대학교 홍길동 초빙교수국군 …" */
const AUTHOR = /^\s*[가-힣]{2,4}\s+[가-힣A-Za-z0-9()]{2,15}\s+(?:대표이사|대표|본부장|부문장|센터장|연구소장|이사|상무|전무|부사장|팀장)(?=[가-힣]{2,})(?![은는이가의와과도]\s|님)/;
const BYLINE = /^\s*(?:[[(【][^\])】]{0,30}(?:기자|특파원|편집장|=)[^\])】]{0,30}[\])】]\s*|[가-힣]{2,12}(?:대학교|대학|연구원|연구소|협회)\s+[가-힣]{2,4}\s+(?:초빙|겸임|명예|석좌|부|조)?(?:교수|박사|연구위원|소장)\s*(?![은는이가의와과도]\s))/;

/** 요약 앞부분을 문장 단위로 자른다 (문장이 너무 길면 말줄임) */
export function brief2(s: string, max = 170): string {
  const clean = s.replace(BYLINE, "").replace(AUTHOR, "").replace(/([가-힣][.?!])(?=[가-힣A-Z“"‘'(])/g, "$1 ").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const end = Math.max(cut.lastIndexOf("다. "), cut.lastIndexOf(". "));
  return end >= 40 ? cut.slice(0, cut[end] === "다" ? end + 2 : end + 1) : `${cut.slice(0, max - 1).trimEnd()}…`;
}

export interface BriefOptions {
  now?: Date;
  /** 최근 브리핑에서 이미 해설한 기술 (같은 주제가 매주 반복되지 않게) */
  recentTopics?: string[];
  /** 최근 브리핑의 초점 (마지막이 지난주) */
  recentThemes?: (ThemePick["key"] | undefined)[];
  /** 첫 호부터 지난주까지 보낸 브리핑 (지난 이야기 잇기, 회차 돌아보기) */
  history?: { key: string; theme?: ThemePick["key"] }[];
}

export function computeBrief(articles: Article[], opts: BriefOptions = {}): WeeklyBrief {
  const now = opts.now ?? new Date();
  const key = weekStart(now.toISOString());
  const from = addDays(key, -7), to = addDays(key, -1);
  const items = articles.filter((a) => !Number.isNaN(Date.parse(a.publishedAt)) && !isPersonalNews(a.title)).map(prepare);
  const week = items.filter((i) => i.week === from);
  const priorKeys = Array.from({ length: PRIOR_WEEKS }, (_, k) => addDays(from, -7 * (k + 1)));
  const priorByWeek = priorKeys.map((k) => items.filter((i) => i.week === k)).filter((w) => w.length > 0);
  const priorWeeks = priorByWeek.length;
  const prior = priorByWeek.flat();
  const avgTotal = priorWeeks ? round1(prior.length / priorWeeks) : null;
  const seed = Math.floor(Date.parse(`${key}T00:00:00Z`) / (7 * DAY));

  /* 달라진 것: 기술별 지난주 건수 vs 앞 4주 평균 */
  const countOf = (xs: Item[], n: string) => xs.filter((i) => i.techs.includes(n)).length;
  const allShifts: TechShift[] = TRACKED_TECH.map(({ name }) => {
    const n = countOf(week, name), avg = priorWeeks ? round1(countOf(prior, name) / priorWeeks) : 0;
    const kind: TechShift["kind"] = !priorWeeks ? "flat" : avg === 0 && n > 0 && priorWeeks >= 2 ? "new" : n >= 2 && n - avg >= 1 ? "up" : avg >= 1.5 && n <= avg / 2 ? "down" : "flat";
    return { name, now: n, avg, kind };
  }).filter((s) => s.now > 0 || s.avg > 0);
  const gain = (s: TechShift) => (priorWeeks ? s.now - s.avg : s.now);
  const rising = allShifts.filter((s) => s.kind === "up" || (s.kind === "new" && s.now >= 2)).sort((a, b) => gain(b) - gain(a) || b.now - a.now);
  const fresh = allShifts.filter((s) => s.kind === "new" && s.now < 2);
  const falling = allShifts.filter((s) => s.kind === "down").sort((a, b) => gain(a) - gain(b));
  const byNow = [...allShifts].sort((a, b) => b.now - a.now || gain(b) - gain(a)).filter((s) => s.now > 0);
  const star = rising[0] ?? byNow[0];

  /* 미래물류 해설 주제: 지난주 늘어난 기술 → 많이 나온 기술 순, 최근 다룬 주제는 건너뜀 */
  const recent = new Set(opts.recentTopics ?? []);
  const order = [...new Set([...rising.map((s) => s.name), ...byNow.map((s) => s.name)])].filter((n) => FUTURE_NOTES[n]);
  const pool = TRACKED_TECH.map((t) => t.name).filter((n) => FUTURE_NOTES[n] && !recent.has(n));
  const topic = order.find((n) => !recent.has(n)) ?? pool[seed % Math.max(1, pool.length)] ?? order[0];
  const allHype = computeInsights(articles, { now }).hype;
  const hype = allHype.find((h) => h.name === topic);
  const curve = allHype.filter((h) => h.confident).map((h) => ({ name: h.name, x: h.x, count: h.count, lastWeek: countOf(week, h.name) > 0 }));
  const topicNow = allShifts.find((s) => s.name === topic)?.now ?? 0;
  const future = topic
    ? { name: topic, note: FUTURE_NOTES[topic], stage: hype && hype.signalTotal >= 10 ? hype.stage : undefined, reason: topicNow ? `지난주 기사 ${topicNow}건에 등장` : "지난주 기사에는 없었지만 알아 둘 주제" }
    : null;

  /* 주요 기사: 비즈니스 중요도 순 (원칙은 src/config/brief-priority.ts) */
  const groups: Item[][] = [];
  for (const i of [...week].sort((x, y) => x.a.publishedAt.localeCompare(y.a.publishedAt))) {
    const g = groups.find((g) => sameStory(g[0], i));
    if (g) g.push(i);
    else groups.push([i]);
  }
  // 학회·수상 같은 기사가 이슈를 만들지 않게 먼저 뺀다
  const isNoise = (a: Article) => NOISE.some((n) => n.re.test(`${a.title} ${a.titleKo ?? ""}`) && !n.unless?.test(`${a.title} ${a.titleKo ?? ""}`));
  const clean = (xs: Item[]) => xs.map((i) => i.a).filter((a) => !isNoise(a));
  const found = detectIssues(groups.map(clean).filter((g) => g.length), clean(prior), priorWeeks);
  const inIssue = (i: Item) => found.some((f) => f.ids.has(i.a.id));
  const big = found.find((f) => f.specific && f.now >= ISSUE.focusStories);
  const risingNames = new Set(rising.map((r) => r.name));
  const all = groups.map((g) => {
    const outlets = new Set(g.map((i) => i.a.source)).size - 1;
    const rated = g.map((i) => ({ lead: i, others: outlets, ...priority({ ...i, rising: i.textTechs.some((t) => risingNames.has(t)), outlets, issue: inIssue(i) }) }));
    return rated.sort((x, y) => Number(y.eligible) - Number(x.eligible) || y.score - x.score || y.lead.a.summary.length - x.lead.a.summary.length)[0];
  });
  const isPeer = (i: Item) => i.peers.some((n) => !PEERS.find((p) => p.name === n)?.self);
  const story = (g: { lead: Item; score: number; angles: Priority["angles"] }): Story => ({
    score: g.score, peer: isPeer(g.lead), signal: g.lead.signal, tech: g.lead.textTechs.length > 0, rising: g.lead.textTechs.some((t) => risingNames.has(t)), issue: !!big?.ids.has(g.lead.a.id), angles: g.angles,
  });
  const good = all.filter((g) => g.eligible && g.score >= MIN_SCORE);
  // 앞 4주도 같은 원칙으로 거른 기사끼리 비중을 비교한다
  const plain = (xs: Item[]) => xs.map((i) => ({ lead: i, ...priority({ ...i, rising: false, outlets: 0 }) })).filter((g) => g.eligible && g.score >= MIN_SCORE).map(story);
  const theme = pickTheme(good.map(story), plain(prior), opts.recentThemes, issueNo(key) >= 1 ? chapterAt(key)?.c.lean : []);
  const onStory = storyMatcher(key);
  const onTheme = (g: (typeof good)[number]) => theme.key !== "general" && MATCH[theme.key](story(g));
  const rank = (g: (typeof good)[number]) => g.score + (onTheme(g) ? THEME_BOOST : 0) + (onStory(g.lead) ? STORY_BOOST : 0);
  const scored = [...good].sort((x, y) => rank(y) - rank(x) || y.lead.a.publishedAt.localeCompare(x.lead.a.publishedAt));
  const chosen: typeof scored = [];
  const used = new Map<string, number>();
  const peerCap = theme.key === "peer" ? PEER_CAP.focus : PEER_CAP.normal;
  const add = (g: (typeof scored)[number], cap: number) => {
    const topic = g.lead.peers[0] ?? g.lead.textTechs[0] ?? g.angles[0]?.key ?? "";
    if (chosen.length >= MAX_PICKS || chosen.includes(g) || (used.get(topic) ?? 0) >= cap) return;
    if (isPeer(g.lead) && chosen.filter((c) => isPeer(c.lead)).length >= peerCap) return;
    chosen.push(g);
    used.set(topic, (used.get(topic) ?? 0) + 1);
  };
  // 첫 기사는 초점에 맞는 기사. 한 주제·한 회사는 먼저 2건까지만
  const first = scored.find(onTheme);
  if (first) add(first, 2);
  for (const cap of [2, Infinity]) for (const g of scored) add(g, cap);
  // 동종사 소식이 기준을 넘었는데 한 건도 못 들었으면 마지막 자리를 내준다
  const peerBest = scored.find((g) => isPeer(g.lead));
  if (peerBest && !chosen.some((g) => isPeer(g.lead))) chosen[chosen.length - 1] = peerBest;
  const issues = found.map(({ label, now, avg, outlets, ids, titleIds }) => ({
    label, now, avg, outlets,
    articles: [...all].filter((g) => ids.has(g.lead.a.id) && !g.noise).sort((x, y) => Number(titleIds.has(y.lead.a.id)) - Number(titleIds.has(x.lead.a.id)) || y.score - x.score).slice(0, 2).map(({ lead: { a } }) => ({ title: a.titleKo || a.title, link: a.link, source: a.source })),
  }));
  // 지난 회 초점의 소식이 이번에 늘었는지. 기술·새 이슈·한 주 정리는 주마다 내용이 달라 건수를 비교하지 않는다
  const history = opts.history ?? [];
  const lastTheme = history.find((h) => h.key === from)?.theme;
  const comparable = lastTheme && !["tech", "issue", "general"].includes(lastTheme) ? MATCH[lastTheme as keyof typeof MATCH] : null;
  const shown = new Set([...chosen.map((g) => g.lead.a.link), ...issues.flatMap((i) => i.articles.map((a) => a.link))]);
  const tale = storyline({
    key, week, items, theme: theme.key, history,
    carried: comparable ? [plain(items.filter((i) => i.week === addDays(from, -7))).filter(comparable).length, plain(week).filter(comparable).length] : null,
    linked: chosen.flatMap((g, i) => (onStory(g.lead) ? [i + 1] : [])),
    rest: [...all].filter((g) => !g.noise && onStory(g.lead) && !shown.has(g.lead.a.link)).sort((x, y) => y.score - x.score).map((g) => g.lead),
  });
  const usedPoints = new Set<string>(future ? [future.note.ask] : []); // 해설 주제의 질문은 맨 아래 질문란에 나온다
  const picks: BriefPick[] = chosen.map(({ lead: { a, textTechs, techs, peers, signal }, others, angles }) => {
    const why = [
      peers.length ? (peers.every((n) => PEERS.find((p) => p.name === n)?.self) ? "우리 회사 소식" : `동종사 ${peers.slice(0, 2).join("·")}`) : "",
      signal !== "none" ? SIGNAL_TEXT[signal] : "",
      ...angles.slice(0, 2).map((g) => g.label),
      others ? `다른 매체 ${others}곳도 보도` : "",
      textTechs.some((t) => CL_RELEVANCE[t] === 3) ? "계약물류와 가까운 기술" : "",
    ].filter(Boolean);
    const point = pointsFor(peers, textTechs, signal, angles).find((k) => !usedPoints.has(k));
    if (point) usedPoints.add(point);
    return {
      id: a.id, title: a.titleKo || a.title, original: a.titleKo && a.titleKo !== a.title ? a.title : undefined, link: a.link, source: a.source, publishedAt: a.publishedAt,
      summary: brief2(a.summary), why: why.join(" · ") || "추적 기술 관련", point, others, signal, techs, peers,
    };
  });
  const skipped: Record<string, number> = {};
  for (const g of all) if (g.noise) skipped[g.noise] = (skipped[g.noise] ?? 0) + 1;

  /* 단계 신호 비중 변화 (기술·동종사 기사 기준) */
  const share = (xs: Item[], k: StageKey) => {
    const s = xs.filter((i) => i.signal !== "none");
    return { n: s.filter((i) => i.signal === k).length, base: s.length, pct: s.length ? Math.round((s.filter((i) => i.signal === k).length / s.length) * 100) : 0 };
  };
  const risk = share(week, "doubt");
  const pctOf = (xs: Item[], k: StageKey | "none") => (xs.length ? Math.round((xs.filter((i) => i.signal === k).length / xs.length) * 100) : 0);
  const mix = (["launch", "invest", "pilot", "adopt", "doubt", "none"] as const).map((k) => ({ key: k, count: week.filter((i) => i.signal === k).length, pct: pctOf(week, k), prior: priorWeeks ? pctOf(prior, k) : null }));

  const changes: string[] = [];
  if (!week.length) changes.push("지난주에 수집된 기사가 없습니다. 수집 작업이 멈췄는지 먼저 확인해 주세요.");
  else if (!priorWeeks) changes.push("비교할 이전 기사가 아직 없습니다. 다음 주부터 변화를 계산합니다.");
  else {
    for (const s of rising.slice(0, 2)) {
      changes.push(s.avg === 0 ? `**${s.name}**${josa(s.name, "이", "가")} 앞 ${priorWeeks}주 동안 없다가 지난주 ${s.now}건 나왔습니다.` : `**${s.name}** 기사가 주 평균 ${s.avg}건에서 ${s.now}건으로 늘었습니다.`);
    }
    if (falling[0]) changes.push(`**${falling[0].name}**${josa(falling[0].name, "은", "는")} 주 평균 ${falling[0].avg}건에서 ${falling[0].now}건으로 줄었습니다. 관심이 식은 것인지 한 주의 공백인지는 다음 주에 다시 보겠습니다.`);
    if (fresh.length) changes.push(`${fresh.slice(0, 3).map((s) => s.name).join(", ")}${josa(fresh.slice(0, 3).at(-1)!.name, "이", "가")} 앞 ${priorWeeks}주 동안 없다가 지난주 ${fresh.length > 1 ? "1건씩" : "1건"} 나왔습니다.`);
    // 원그래프와 같은 값(전체 기사 기준 비중)을 쓴다
    const move = week.length >= 5 && prior.length >= 10
      ? mix.filter((m) => m.key !== "none" && Math.abs(m.pct - m.prior!) >= 10).sort((a, b) => Math.abs(b.pct - b.prior!) - Math.abs(a.pct - a.prior!))[0]
      : undefined;
    if (move) changes.push(`기사 성격에서는 **${SIGNAL_TEXT[move.key as StageKey]}** 소식의 비중이 ${move.prior}%에서 ${move.pct}%로 ${move.pct > move.prior! ? "커졌습니다" : "작아졌습니다"}(지난주 ${week.length}건 중 ${move.count}건).`);
    if (!changes.length) changes.push("기술별 기사 수와 기사 성격 모두 앞 4주와 큰 차이가 없습니다. 흐름이 이어진 한 주입니다.");
  }

  const T = THEMES[theme.key];
  const focus = theme.key === "general" ? "" : theme.key === "issue" && big
    ? `**${big.label}** 소식이 지난주 ${big.now}건 나왔습니다(앞 ${priorWeeks}주 평균 ${big.avg}건, 매체 ${big.outlets}곳). ${T.lens}`
    : theme.key === "tech"
    ? `지난주에는 ${rising.slice(0, 3).map((r) => `**${r.name}**`).join(", ")} 기사가 평소보다 늘었습니다. ${T.lens}`
    : `비즈니스 소식 ${good.length}건 가운데 ${theme.count}건(${theme.pct}%)이 이 주제였습니다${theme.prior === null ? "" : `(앞 ${priorWeeks}주 ${theme.prior}%)`}. ${T.lens}`;

  /* 1분 보고 */
  const headlines: string[] = [];
  if (week.length) {
    if (picks[0]) headlines.push(`가장 먼저 보실 기사: **${picks[0].title}**`);
    const peerCounts = PEERS.filter((p) => !p.self).map((p) => ({ n: p.name, c: week.filter((i) => i.peers.includes(p.name)).length })).filter((p) => p.c).sort((a, b) => b.c - a.c);
    if (issues.length) headlines.push(`새로 떠오른 이슈: ${issues.map((i) => `**${i.label}** ${i.now}건`).join(", ")}`);
    if (peerCounts.length) headlines.push(`동종사 소식: ${peerCounts.slice(0, 3).map((p) => `**${p.n}** ${p.c}건`).join(", ")}`);
    if (risk.n) {
      const top = scored.find((g) => g.lead.signal === "doubt")?.lead.a;
      headlines.push(`중단·지연·갈등 같은 리스크 기사가 ${risk.n}건 있었습니다.${top && top.id !== picks[0]?.id ? ` 대표 기사: "${top.titleKo || top.title}"` : ""}`);
    }
    headlines.push(
      star
        ? `지난주 가장 주목받은 기술은 **${star.name}**입니다. 관련 기사가 ${star.now}건 나왔습니다${priorWeeks ? `(앞 ${priorWeeks}주 평균 ${star.avg}건)` : ""}.`
        : `지난주 수집 기사 ${week.length}건 가운데 추적 기술을 다룬 기사는 없었습니다.`,
    );
  } else headlines.push(changes[0]);

  /* 이번 주에 던져 볼 질문 */
  const questions: string[] = [];
  if (T.question) questions.push(T.question);
  if (future) questions.push(future.note.ask);
  const riskPick = picks.find((p) => p.signal === "doubt");
  if (riskPick) questions.push(`"${riskPick.title}" 소식과 비슷한 상황이 우리 센터나 고객사에서 생긴다면 어떤 준비가 필요할까요?`);
  const peerPick = picks.find((p) => p !== riskPick && p.peers.some((n) => !PEERS.find((x) => x.name === n)?.self));
  if (peerPick) {
    const n = peerPick.peers.find((x) => !PEERS.find((p) => p.name === x)?.self)!;
    if (theme.key !== "peer") questions.push(`${n}의 이번 소식을 고객사가 문의한다면 우리는 어떤 답을 드릴 수 있을까요?`);
  }

  const mood = !week.length ? "quiet" : risk.base >= 5 && risk.pct >= 30 ? "risk" : avgTotal && week.length >= avgTotal * 1.3 ? "busy" : avgTotal && week.length <= avgTotal * 0.7 ? "quiet" : "normal";
  return {
    key, from, to,
    first: key === FIRST_ISSUE, outlets: new Set(week.map((i) => i.a.source)).size,
    subject: `[${ASSISTANT.name}] ${tale && tale.no > 1 ? `${tale.no}회 · ${tale.hook}` : `${key === FIRST_ISSUE ? "첫 " : ""}월요일 물류 브리핑`} · ${T.label}${theme.key === "issue" && big ? `: ${big.label}` : picks[0] ? `: ${short(picks[0].title, 34)}` : ""}`,
    opener: `안녕하세요. ${OPENERS[mood][seed % OPENERS[mood].length]}`,
    closer: CLOSERS[seed % CLOSERS.length],
    headlines, total: week.length, avgTotal, priorWeeks, picks, skipped, story: tale, theme, focus, issues,
    peerShifts: PEERS.filter((p) => !p.self).map((p) => {
      const now = week.filter((i) => i.peers.includes(p.name)).length, avg = priorWeeks ? round1(prior.filter((i) => i.peers.includes(p.name)).length / priorWeeks) : 0;
      return { name: p.name, now, avg, kind: now > avg ? "up" as const : now < avg ? "down" as const : "flat" as const };
    }).filter((p) => p.now > 0 || p.avg > 0).sort((a, b) => b.now - a.now || b.avg - a.avg),
    mix, curve,
    daily: Array.from({ length: 7 }, (_, d) => week.filter((i) => (new Date(Date.parse(i.a.publishedAt) + 9 * 3600_000).getUTCDay() + 6) % 7 === d).length),
    shifts: [...new Set([...rising, ...fresh, ...falling, ...byNow])].slice(0, 7).sort((a, b) => b.now - a.now || b.avg - a.avg),
    changes, future, questions: questions.slice(0, 3),
  };
}
