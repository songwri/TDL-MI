import { STORY_LEAN } from "@/config/brief-story";
import { REPEAT_WEIGHT, THEMES, THEME_MIN, THEME_WEIGHT, type ThemeKey } from "@/config/brief-themes";
import type { StageKey } from "@/config/insights";
import type { Priority } from "./priority";

export interface Story {
  score: number;
  /** 동종사(우리 회사 제외)가 주인공 */
  peer: boolean;
  signal: StageKey | "none";
  /** 제목·요약에 추적 기술이 있음 */
  tech: boolean;
  rising: boolean;
  /** 이번 주 가장 큰 새 이슈에 속함 */
  issue?: boolean;
  angles: Priority["angles"];
}

export const MATCH: Record<Exclude<ThemeKey, "general">, (s: Story) => boolean> = {
  peer: (s) => s.peer,
  risk: (s) => s.signal === "doubt",
  adopt: (s) => s.tech && (s.signal === "adopt" || s.signal === "pilot"),
  deal: (s) => s.angles.some((a) => a.key === "deal" || a.key === "cost"),
  rule: (s) => s.angles.some((a) => a.key === "rule"),
  tech: (s) => s.rising,
  issue: (s) => !!s.issue,
};

export interface ThemePick {
  key: ThemeKey;
  /** 지난주 해당 기사 수와 비중(%), 앞 4주 비중(%) */
  count: number;
  pct: number;
  prior: number | null;
}

/** 메일 제목에서 그 주의 초점을 되찾는다 */
export const themeOfSubject = (subject: string): ThemeKey | undefined => (Object.keys(THEMES) as ThemeKey[]).find((k) => subject.includes(`· ${THEMES[k].label}`));

/** recent: 최근 초점 (마지막이 지난주). lean: 올해의 이야기에서 지금 장과 어울리는 초점 */
export function pickTheme(week: Story[], prior: Story[], recent: (ThemeKey | undefined)[] = [], lean: ThemeKey[] = []): ThemePick {
  const pct = (xs: Story[], f: (s: Story) => boolean) => (xs.length ? (xs.filter(f).length / xs.length) * 100 : 0);
  const rated = (Object.keys(MATCH) as (keyof typeof MATCH)[]).flatMap((key) => {
    const hit = week.filter(MATCH[key]);
    if (hit.length < THEME_MIN) return [];
    const now = pct(week, MATCH[key]);
    // '떠오른 기술'·'새 이슈' 는 이미 앞 4주와 비교한 값이라 비중을 다시 비교하지 않는다
    const was = prior.length && key !== "tech" && key !== "issue" ? pct(prior, MATCH[key]) : null;
    const lift = was === null ? 1 : Math.min(1.4, Math.max(0.8, was === 0 ? 1.4 : now / was));
    const top = hit.map((s) => s.score).sort((a, b) => b - a).slice(0, 3);
    const rest = key === recent.at(-1) ? REPEAT_WEIGHT[0] : key === recent.at(-2) ? REPEAT_WEIGHT[1] : 1;
    return [{ key, count: hit.length, pct: Math.round(now), prior: was === null ? null : Math.round(was), strength: (top.reduce((s, n) => s + n, 0) / 3) * lift * rest * (THEME_WEIGHT[key] ?? 1) * (lean.includes(key) ? STORY_LEAN : 1) }];
  });
  const best = rated.sort((a, b) => b.strength - a.strength)[0];
  return best ? { key: best.key, count: best.count, pct: best.pct, prior: best.prior } : { key: "general", count: 0, pct: 0, prior: null };
}
