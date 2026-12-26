import { CL_RELEVANCE, PEERS, TRACKED_TECH, type StageKey } from "@/config/insights";
import { CLOSERS, FUTURE_NOTES, OPENERS, type FutureNote } from "@/config/jarvis";
import { computeInsights, detectSignals, primarySignal, weekStart } from "@/lib/insights/compute";
import { tokenize } from "@/lib/mi";
import { extractKeywords, isPersonalNews } from "@/lib/mi/matcher";
import { subjectScore } from "@/lib/mi/subject";
import type { Article } from "@/lib/types";
import { josa } from "./josa";

/**
 * 월요일 아침 자비스 브리핑 계산. 수집 기사(제목·요약)만으로 코드가 계산하고 문장을 고른다 (AI 호출 없음).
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
  /** 같은 소식을 다룬 다른 기사 수 */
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
  shifts: TechShift[];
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

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const round1 = (n: number) => Math.round(n * 10) / 10;

export const SIGNAL_TEXT: Record<StageKey, string> = { adopt: "도입·확산", pilot: "실증·시범", invest: "투자", launch: "공개·개발", doubt: "리스크" };
const SIGNAL_POINT: Record<StageKey | "none", number> = { adopt: 3, doubt: 2.5, pilot: 2.5, invest: 2, launch: 1, none: 0 };

interface Item {
  a: Article;
  week: string;
  techs: string[];
  peers: string[];
  signal: StageKey | "none";
  tokens: Set<string>;
}

const techNames = new Set(TRACKED_TECH.map((t) => t.name));

function prepare(a: Article): Item {
  const text = `${a.title} ${a.titleKo ?? ""} ${a.summary}`;
  const techs = [...new Set([...a.keywords, ...extractKeywords(text)])].filter((k) => techNames.has(k));
  const peers = PEERS.filter((p) => subjectScore(a.title, a.summary, p.name).isSubject || (!!a.titleKo && subjectScore(a.titleKo, a.summary, p.name).isSubject)).map((p) => p.name);
  return { a, week: weekStart(a.publishedAt), techs, peers, signal: techs.length || peers.length ? primarySignal(detectSignals(text)) : "none", tokens: new Set(tokenize(a.titleKo || a.title)) };
}

/** 제목 단어가 절반 이상 겹치면 같은 소식으로 본다 */
function sameStory(x: Item, y: Item): boolean {
  let n = 0;
  for (const t of x.tokens) if (y.tokens.has(t)) n++;
  const small = Math.min(x.tokens.size, y.tokens.size);
  return small >= 4 && n / small >= 0.5;
}

/** 요약 앞부분을 문장 단위로 자른다 (문장이 너무 길면 말줄임) */
export function brief2(s: string, max = 150): string {
  const clean = s.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const end = Math.max(cut.lastIndexOf("다. "), cut.lastIndexOf(". "));
  return end >= 50 ? cut.slice(0, cut[end] === "다" ? end + 2 : end + 1) : `${cut.slice(0, max - 1).trimEnd()}…`;
}

export interface BriefOptions {
  now?: Date;
  /** 최근 브리핑에서 이미 해설한 기술 (같은 주제가 매주 반복되지 않게) */
  recentTopics?: string[];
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

  /* 주요 기사: 연관도 + 단계 신호 + 동종사 + 여러 매체 보도 + 뜨는 기술 */
  const groups: Item[][] = [];
  for (const i of [...week].sort((x, y) => x.a.publishedAt.localeCompare(y.a.publishedAt))) {
    const g = groups.find((g) => sameStory(g[0], i));
    if (g) g.push(i);
    else groups.push([i]);
  }
  const risingNames = new Set(rising.map((r) => r.name));
  const scored = groups
    .map((g) => {
      const score = (i: Item) => Math.max(0, ...i.techs.map((t) => CL_RELEVANCE[t] ?? 1)) + SIGNAL_POINT[i.signal] + (i.peers.length ? 2 : 0) + (i.techs.some((t) => risingNames.has(t)) ? 1 : 0);
      const lead = [...g].sort((x, y) => score(y) - score(x) || y.a.summary.length - x.a.summary.length)[0];
      return { lead, others: g.length - 1, score: score(lead) + Math.min(4, (g.length - 1) * 2) };
    })
    .filter((g) => g.lead.techs.length || g.lead.peers.length)
    .sort((x, y) => y.score - x.score || y.lead.a.publishedAt.localeCompare(x.lead.a.publishedAt));
  const chosen: typeof scored = [];
  const used = new Map<string, number>();
  for (const pass of [2, Infinity]) {
    for (const g of scored) {
      if (chosen.length >= MAX_PICKS) break;
      const topic = g.lead.techs[0] ?? g.lead.peers[0];
      if (chosen.includes(g) || (used.get(topic) ?? 0) >= pass) continue; // 한 주제가 목록을 독차지하지 않게 먼저 2건까지만
      chosen.push(g);
      used.set(topic, (used.get(topic) ?? 0) + 1);
    }
  }
  const picks: BriefPick[] = chosen.map(({ lead: { a, techs, peers, signal }, others }) => {
    const why = [
      others ? `다른 기사 ${others}건도 같은 소식` : "",
      peers.length ? `동종사 ${peers.slice(0, 2).join("·")}` : "",
      signal !== "none" ? `${SIGNAL_TEXT[signal]} 신호` : "",
      techs.some((t) => risingNames.has(t)) ? "지난주 관심이 늘어난 기술" : techs.some((t) => CL_RELEVANCE[t] === 3) ? "계약물류 연관도 높음" : "",
    ].filter(Boolean);
    return {
      id: a.id, title: a.titleKo || a.title, original: a.titleKo && a.titleKo !== a.title ? a.title : undefined, link: a.link, source: a.source, publishedAt: a.publishedAt,
      summary: brief2(a.summary), why: why.join(" · ") || "추적 기술 관련", others, signal, techs, peers,
    };
  });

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

  /* 1분 보고 */
  const headlines: string[] = [];
  if (week.length) {
    headlines.push(
      star
        ? `지난주 가장 주목받은 기술은 **${star.name}**입니다. 관련 기사가 ${star.now}건 나왔습니다${priorWeeks ? `(앞 ${priorWeeks}주 평균 ${star.avg}건)` : ""}.`
        : `지난주 수집 기사 ${week.length}건 가운데 추적 기술을 다룬 기사는 없었습니다.`,
    );
    if (picks[0]) headlines.push(`가장 먼저 보실 기사: **${picks[0].title}**`);
    const peerCounts = PEERS.filter((p) => !p.self).map((p) => ({ n: p.name, c: week.filter((i) => i.peers.includes(p.name)).length })).filter((p) => p.c).sort((a, b) => b.c - a.c);
    if (risk.n) headlines.push(`중단·지연·갈등 같은 리스크 신호 기사가 ${risk.n}건 있었습니다.`);
    if (peerCounts.length) headlines.push(`동종사 소식: ${peerCounts.slice(0, 3).map((p) => `**${p.n}** ${p.c}건`).join(", ")}`);
  } else headlines.push(changes[0]);

  /* 이번 주에 던져 볼 질문 */
  const questions: string[] = [];
  if (future) questions.push(future.note.ask);
  const riskPick = picks.find((p) => p.signal === "doubt");
  if (riskPick) questions.push(`"${riskPick.title}" 소식과 비슷한 상황이 우리 센터나 고객사에서 생긴다면 어떤 준비가 필요할까요?`);
  const peerPick = picks.find((p) => p !== riskPick && p.peers.some((n) => !PEERS.find((x) => x.name === n)?.self));
  if (peerPick) {
    const n = peerPick.peers.find((x) => !PEERS.find((p) => p.name === x)?.self)!;
    questions.push(`${n}의 이번 소식을 고객사가 문의한다면 우리는 어떤 답을 드릴 수 있을까요?`);
  }

  const mood = !week.length ? "quiet" : risk.base >= 5 && risk.pct >= 30 ? "risk" : avgTotal && week.length >= avgTotal * 1.3 ? "busy" : avgTotal && week.length <= avgTotal * 0.7 ? "quiet" : "normal";
  return {
    key, from, to,
    subject: `[자비스] 월요일 물류 브리핑 · ${week.length && star ? `지난주 가장 주목받은 기술은 ${star.name}` : "지난주 정리"}`,
    opener: `안녕하세요. ${OPENERS[mood][seed % OPENERS[mood].length]}`,
    closer: CLOSERS[seed % CLOSERS.length],
    headlines, total: week.length, avgTotal, priorWeeks, picks,
    mix, curve,
    daily: Array.from({ length: 7 }, (_, d) => week.filter((i) => (new Date(Date.parse(i.a.publishedAt) + 9 * 3600_000).getUTCDay() + 6) % 7 === d).length),
    shifts: [...new Set([...rising, ...fresh, ...falling, ...byNow])].slice(0, 7).sort((a, b) => b.now - a.now || b.avg - a.avg),
    changes, future, questions,
  };
}
