import { BRIDGE, CHAPTERS, EVENTS, EVENT_LEAD_DAYS, FOLLOW_WEEKS, MILESTONES, STORY_END, YEAR_STORY, type StoryEvent } from "@/config/brief-story";
import { FIELD } from "@/config/brief-priority";
import { THEMES, type ThemeKey } from "@/config/brief-themes";
import { PEERS, type StageKey } from "@/config/insights";
import { FIRST_ISSUE } from "@/config/jarvis";
import { weekStart } from "@/lib/insights/compute";
import type { Article } from "@/lib/types";
import { josa } from "./josa";

/** 브리핑의 큰 줄기: 올해의 이야기 → 장 → 이번 주 (설정은 src/config/brief-story.ts) */
const DAY = 86_400_000;
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const add = (d: string, n: number) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);

export interface StoryItem {
  a: Article;
  week: string;
  textTechs: string[];
  techs: string[];
  peers: string[];
  signal: StageKey | "none";
}

export type Phase = "before" | "now" | "after";
export interface Storyline {
  /** 몇 번째 브리핑인지 (첫 호 = 1) */
  no: number;
  chapter: { index: number; total: number; title: string; question: string; week: number; weeks: number };
  /** 메일 제목에 넣는 이번 회의 자리. 예: "CES 주간", "설 물량" */
  hook: string;
  /** 이번 회의 이야기 (문장 단위) */
  lines: string[];
  /** 이 이야기에 속하지만 주요 기사·새 이슈에는 없는 소식 */
  articles: { title: string; link: string; source: string }[];
  recap: { title: string; lines: string[] } | null;
  /** 앞으로의 일정 (이번 주 포함, 가까운 순 3건) */
  upcoming: { name: string; when: string; start: string; tentative: boolean }[];
  /** 첫 호에만: 한 해 안내표 */
  roadmap: { when: string; title: string; about: string }[];
}

/** 발송 월요일 → 회차. 첫 호보다 앞이면 0 이하 */
export const issueNo = (key: string) => Math.floor(days(FIRST_ISSUE, key) / 7) + 1;

export function chapterAt(key: string) {
  if (key >= STORY_END) return null;
  const index = CHAPTERS.findLastIndex((c) => c.from <= key);
  if (index < 0) return null;
  const c = CHAPTERS[index], next = CHAPTERS[index + 1]?.from ?? STORY_END;
  return { c, index, week: days(c.from, key) / 7 + 1, weeks: days(c.from, next) / 7, next: CHAPTERS[index + 1] };
}

export function phaseOf(e: StoryEvent, key: string): Phase | null {
  const first = weekStart(`${e.start}T03:00:00Z`), last = weekStart(`${e.end}T03:00:00Z`);
  if (key >= first && key <= last) return "now";
  if (key === add(last, 7)) return "after";
  return key < first && days(key, e.start) <= EVENT_LEAD_DAYS ? "before" : null;
}

/** "1월 6~9일", "8월 5일", "10월 30일~11월 2일" */
export function when(start: string, end: string): string {
  const [, m1, d1] = start.split("-").map(Number), [, m2, d2] = end.split("-").map(Number);
  return start === end ? `${m1}월 ${d1}일` : m1 === m2 ? `${m1}월 ${d1}~${d2}일` : `${m1}월 ${d1}일~${m2}월 ${d2}일`;
}
const about = (e: StoryEvent) => `${when(e.start, e.end)}${e.place ? `, ${e.place}` : ""}${e.tentative ? ", 확정 전 일정" : ""}`;

const textOf = (i: StoryItem) => `${i.a.title} ${i.a.titleKo ?? ""} ${i.a.summary}`;
/** 지금 이야기하는 행사: 이번 주·지난주 행사가 있으면 그것, 없으면 가장 가까운 다음 행사 하나 */
export function activeEvents(key: string): { e: StoryEvent; phase: Phase }[] {
  const all = EVENTS.flatMap((e) => { const phase = phaseOf(e, key); return phase ? [{ e, phase }] : []; });
  const live = all.filter((x) => x.phase !== "before");
  return live.length ? [...live.filter((x) => x.phase === "after"), ...live.filter((x) => x.phase === "now")] : all.slice(0, 1);
}

/** 이 주의 이야기에 속하는 기사인지. 행사 기사는 그대로, 장의 주제는 물류 현장 기사일 때만 */
export function storyMatcher(key: string): (i: StoryItem) => boolean {
  const ch = chapterAt(key);
  if (!ch || issueNo(key) < 1) return () => false;
  const events = activeEvents(key);
  return (i) => {
    const s = textOf(i);
    return events.some(({ e }) => e.re?.test(s)) || (FIELD.test(s) && (ch.c.re.test(s) || i.textTechs.some((t) => ch.c.techs?.includes(t))));
  };
}

export interface StoryContext {
  key: string;
  /** 지난주 기사, 전체 기사 */
  week: StoryItem[];
  items: StoryItem[];
  theme: ThemeKey;
  /** 첫 호부터 지난주까지 보낸 브리핑의 초점 */
  history: { key: string; theme?: ThemeKey }[];
  /** 지난 회 초점에 맞는 소식 수: [그 회가 다룬 주, 지난주]. 비교할 수 없는 초점이면 null */
  carried: [number, number] | null;
  /** 주요 기사 가운데 이 이야기에 속하는 순번 (1부터) */
  linked: number[];
  /** 이 이야기에 속하는 나머지 기사 (중요도 순) */
  rest: { a: Article }[];
}

const EVENT_TEXT: Record<StoryEvent["kind"], Record<Phase, (e: StoryEvent, key: string) => string>> = {
  fair: {
    before: (e, key) => `**${e.name}** 개막 ${days(key, e.start)}일 전입니다(${about(e)}).`,
    now: (e) => `이번 주는 **${e.name}** 주간입니다(${about(e)}).`,
    after: (e) => (e.tentative ? `지난주는 **${e.name}** 예정 주간이었습니다(${about(e)}).` : `지난주 **${e.name}** 일정이 끝났습니다(${about(e)}).`) + ` ${e.after}`,
  },
  season: {
    before: (e, key) => `**${e.name}** ${days(key, e.start)}일 전입니다(${about(e)}).`,
    now: (e) => `이번 주에 **${e.name}**${josa(e.name, "이", "가")} 있습니다(${about(e)}).`,
    after: (e) => `**${e.name}**${josa(e.name, "이", "가")} 지났습니다(${about(e)}). ${e.after}`,
  },
};

/** 행사 한 줄. 무엇을 볼지는 그 행사를 처음 이야기하는 회에만 적는다 (같은 문장이 매주 반복되지 않게) */
function eventLine(e: StoryEvent, phase: Phase, key: string): string {
  const told = [1, 2, 3].some((k) => { const past = add(key, -7 * k); return issueNo(past) >= 1 && activeEvents(past).some((x) => x.e === e); });
  const tail = phase === "after" ? "" : !told ? ` ${e.look}` : phase === "now" ? (e.kind === "fair" ? " 현장 소식은 다음 회에 모아 정리하겠습니다." : " 현장의 움직임은 다음 회에 이어서 전해 드리겠습니다.") : "";
  return EVENT_TEXT[e.kind][phase](e, key) + tail;
}

/** 행사 전 6주와 이후 6주의 실증·도입 기사 수. 행사 전 기사가 모자라면 이후만 말한다 */
function followUp(key: string, items: StoryItem[]): string[] {
  return EVENTS.filter((e) => e.techs?.length && key === add(weekStart(`${e.end}T03:00:00Z`), 7 * FOLLOW_WEEKS)).map((e) => {
    const mid = weekStart(`${e.start}T03:00:00Z`);
    const used = items.filter((i) => (i.signal === "adopt" || i.signal === "pilot") && i.textTechs.some((t) => e.techs!.includes(t)));
    const span = (from: string, to: string) => used.filter((i) => i.week >= from && i.week < to).length;
    const pre = add(mid, -7 * FOLLOW_WEEKS), weeks = new Set(items.filter((i) => i.week >= pre && i.week < mid).map((i) => i.week)).size;
    const b = span(mid, key), names = e.techs!.join("·");
    return weeks >= FOLLOW_WEEKS
      ? `**${e.name}** 이후 ${FOLLOW_WEEKS}주를 되짚어 봅니다. ${names}의 실증·도입 기사는 행사 전 ${FOLLOW_WEEKS}주 ${span(pre, mid)}건, 이후 ${FOLLOW_WEEKS}주 ${b}건입니다.`
      : `**${e.name}** 이후 ${FOLLOW_WEEKS}주 동안 ${names}의 실증·도입 기사는 ${b}건 나왔습니다.`;
  });
}

function recapOf(no: number, c: StoryContext): Storyline["recap"] {
  const m = MILESTONES[no];
  if (!m) return null;
  const first = add(FIRST_ISSUE, -7), last = add(c.key, -7);
  const past = c.items.filter((i) => i.week >= first && i.week < last);
  if (!past.length) return null;
  const top = (names: string[]) => [...names.reduce((mp, n) => mp.set(n, (mp.get(n) ?? 0) + 1), new Map<string, number>())].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
  const self = new Set(PEERS.filter((p) => p.self).map((p) => p.name));
  const themes = top(c.history.flatMap((h) => (h.theme ? [THEMES[h.theme].label] : [])));
  const techs = top(past.flatMap((i) => i.techs)).slice(0, 3), peers = top(past.flatMap((i) => i.peers.filter((n) => !self.has(n)))).slice(0, 3);
  return {
    title: m.label,
    lines: [
      `${m.lead} 그동안 살펴본 기사는 모두 **${past.length.toLocaleString("ko-KR")}건**입니다.`,
      ...(themes.length ? [`초점은 ${themes.map(([n, k]) => `${n} ${k}번`).join(", ")}이었습니다.`] : []),
      ...(techs.length ? [`가장 자주 나온 기술은 ${techs.map(([n, k]) => `**${n}** ${k}건`).join(", ")}입니다.`] : []),
      ...(peers.length ? [`동종사 소식은 ${peers.map(([n, k]) => `**${n}** ${k}건`).join(", ")} 순으로 많았습니다.`] : []),
    ],
  };
}

export function storyline(c: StoryContext): Storyline | null {
  const no = issueNo(c.key), ch = chapterAt(c.key);
  if (no < 1 || !ch) return null;
  const events = activeEvents(c.key);
  const recap = recapOf(no, c);
  const lines: string[] = [];
  if (no === 1) lines.push(YEAR_STORY.hello);
  if (no === 2) lines.push("두 번째 브리핑입니다. 이제부터는 지난 회에 짚은 이야기가 어떻게 이어졌는지도 함께 전해 드리겠습니다.");
  if (ch.week === 1) lines.push(ch.c.story);
  for (const { e, phase } of events) {
    const n = e.kind === "fair" && e.re ? c.week.filter((i) => e.re!.test(textOf(i))).length : 0;
    lines.push(eventLine(e, phase, c.key) + (n ? ` 지난주 수집 기사 중 ${n}건이 이 행사를 다뤘습니다.` : ""));
  }
  lines.push(...followUp(c.key, c.items));
  const last = c.history.find((h) => h.key === add(c.key, -7))?.theme;
  if (last) {
    const [was, now] = c.carried ?? [0, 0];
    const change = !c.carried ? "" : was === now ? ` 관련 소식은 이번에도 ${now}건입니다.` : ` 관련 소식은 그때 ${was}건에서 이번에 ${now}건으로 ${now > was ? "늘었습니다" : "줄었습니다"}.`;
    lines.push(`지난 회에는 '${THEMES[last].label}'${josa(THEMES[last].label, "을", "를")} 앞에 두었습니다.${change}`);
  }
  const link = c.linked.length ? ` 아래 주요 기사 ${c.linked.join("·")}번이 이 이야기와 바로 이어집니다.` : c.rest.length ? "" : " 이 이야기와 바로 이어지는 기사는 지난주에 없었습니다.";
  if (c.week.length) lines.push(`이번 장의 질문을 두고, 이번 주에는 ${BRIDGE[c.theme]}부터 살펴봅니다.${link}`);
  if (ch.week === ch.weeks && ch.next) lines.push(`이번 주로 '${ch.c.title}' 장을 마칩니다. 다음 주부터는 '${ch.next.title}' 이야기를 시작합니다.`);

  const named = (p: Phase) => events.filter((x) => x.phase === p).map((x) => x.e.short);
  const near = events.find((x) => x.phase === "before");
  const hook = recap ? recap.title
    : named("after").length ? `${named("after").join("·")} 이후`
    : named("now").length ? `${named("now").join("·")} 주간`
    : near && days(c.key, near.e.start) <= 14 ? `${near.e.short} D-${days(c.key, near.e.start)}`
    : ch.c.title;
  const upcoming = EVENTS.filter((e) => e.end >= c.key).slice(0, 3).map((e) => ({ name: e.name, when: when(e.start, e.end), start: e.start, tentative: !!e.tentative }));
  const month = (d: string) => Number(d.slice(5, 7));
  const roadmap = no === 1
    ? CHAPTERS.map((x, i) => {
        const a = i ? month(add(x.from, 3)) : 1, z = month(add(CHAPTERS[i + 1]?.from ?? STORY_END, -7));
        return { when: a === z ? `${a}월` : `${a}~${z}월`, title: x.title, about: x.about };
      })
    : [];
  return {
    no, hook, lines, recap, upcoming, roadmap,
    chapter: { index: ch.index + 1, total: CHAPTERS.length, title: ch.c.title, question: ch.c.question, week: ch.week, weeks: ch.weeks },
    articles: c.rest.slice(0, 2).map(({ a }) => ({ title: a.titleKo || a.title, link: a.link, source: a.source })),
  };
}
