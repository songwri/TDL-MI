import { ISSUE, ISSUE_STOP } from "@/config/brief-issues";
import { FIELD } from "@/config/brief-priority";
import { PEERS, TRACKED_TECH } from "@/config/insights";
import { extractKeywords } from "@/lib/mi/matcher";
import type { Article } from "@/lib/types";

export interface Issue {
  label: string;
  /** 지난주 소식 수 (같은 소식은 1건) */
  now: number;
  /** 앞 4주의 주 평균 */
  avg: number;
  outlets: number;
  /** 이 표현이 나온 기사 id */
  ids: Set<string>;
}

const SURE = /(?:에서는|에서|으로서|으로써|으로|에게|까지|부터|이라는|라는|은|는|을|를)$/;
const MAYBE = /(?:에는|이|가|의|에|와|과|도|로)$/;
/** 풀이말 꼬리: 이슈 이름이 되기 어렵다 */
const VERB = /(?:다|하는|되는|하고|하며|하기|했던|된|한|할|될|해|돼|서|며|면|려|던|게|고|들)$/;

const raw = (s: string) => s.replace(/\s+/g, " ").match(/[A-Za-z][A-Za-z0-9+-]*|[가-힣]+|[.!?…,"“”'‘’()[\]|]/g) ?? [];

/** 조사 떼기: '이·가·도·로' 처럼 낱말 일부일 수 있는 꼬리는, 뗀 형태가 다른 기사에 단독으로 나올 때만 뗀다 ("고속도로"는 그대로) */
export function stem(w: string, vocab: Set<string>): string {
  if (!/^[가-힣]+$/.test(w)) return w;
  const a = w.replace(SURE, "");
  if (a !== w && a.length >= 2) return a;
  const b = w.replace(MAYBE, "");
  return b !== w && b.length >= 2 && vocab.has(b) ? b : w;
}

/** 낱말 하나와 붙어 있는 두 낱말 (문장부호를 건너뛰어 묶지 않는다) */
export function terms(text: string, vocab: Set<string>): Set<string> {
  const out = new Set<string>();
  let prev = "";
  for (const r of raw(text)) {
    if (!/[가-힣A-Za-z]/.test(r)) { prev = ""; continue; }
    const w = /^[A-Za-z]/.test(r) ? r : stem(r, vocab);
    const ok = w.length >= 2 && !(/[가-힣]$/.test(w) && w.length > 2 && VERB.test(w));
    const stop = ISSUE_STOP.has(w.toLowerCase());
    if (ok && !stop) out.add(w);
    if (ok && prev && !(stop && ISSUE_STOP.has(prev.toLowerCase()))) out.add(`${prev} ${w}`);
    prev = ok ? w : "";
  }
  return out;
}

/** 평균 lambda 번 나오는 일이 n 번 이상 일어날 확률 (포아송) */
export function chance(n: number, lambda: number): number {
  let term = Math.exp(-lambda) * lambda ** n;
  for (let i = 2; i <= n; i++) term /= i;
  let sum = 0;
  for (let i = n + 1; i < n + 60; i++) { sum += term; term *= lambda / i; }
  return Math.min(1, sum);
}

const textOf = (a: Article) => `${a.titleKo || a.title} . ${a.summary.slice(0, 300)}`;
const known = new Set([...TRACKED_TECH.map((t) => t.name), ...PEERS.map((p) => p.name)]);

/**
 * groups: 지난주 기사를 같은 소식끼리 묶은 것, prior: 앞 4주 기사.
 * 추적 기술·동종사 이름은 이미 따로 세므로 뺀다. 거의 같은 기사들을 가리키는 표현은 하나로 합친다.
 */
export function detectIssues(groups: Article[][], prior: Article[], priorWeeks: number): Issue[] {
  if (priorWeeks < ISSUE.minPriorWeeks || !groups.length) return [];
  const all = [...groups.flat(), ...prior];
  const vocab = new Set(all.flatMap((a) => raw(textOf(a))));
  const before = new Map<string, number>();
  for (const a of prior) for (const t of terms(textOf(a), vocab)) before.set(t.toLowerCase(), (before.get(t.toLowerCase()) ?? 0) + 1);

  interface Hit { label: string; stories: Set<number>; titles: Set<number>; outlets: Set<string>; ids: Set<string>; field: number }
  const hits = new Map<string, Hit>();
  groups.forEach((g, gi) => {
    for (const a of g) {
      const inTitle = terms(a.titleKo || a.title, vocab);
      const field = FIELD.test(textOf(a));
      for (const t of terms(textOf(a), vocab)) {
        const k = t.toLowerCase();
        const h = hits.get(k) ?? { label: t, stories: new Set(), titles: new Set(), outlets: new Set(), ids: new Set(), field: 0 };
        if (!h.stories.has(gi) && field) h.field++;
        h.stories.add(gi);
        if (inTitle.has(t)) h.titles.add(gi);
        h.outlets.add(a.source);
        h.ids.add(a.id);
        hits.set(k, h);
      }
    }
  });

  const scale = groups.flat().length / Math.max(1, prior.length / priorWeeks); // 기사가 많은 주에 모든 낱말이 늘어 보이지 않게
  const tested = [...hits.values()].filter((h) => h.stories.size >= 2).length;
  // 낱말마다 나온 소식 수 ("물류"처럼 이름이 될 수 없는 흔한 낱말도 우연 계산에는 넣는다)
  const words = new Map<string, number>();
  for (const g of groups) for (const w of new Set(g.flatMap((a) => raw(textOf(a)).map((r) => stem(r, vocab).toLowerCase())))) words.set(w, (words.get(w) ?? 0) + 1);
  const storiesOf = (w: string) => words.get(w.toLowerCase()) ?? 0;
  const found = [...hits].flatMap(([k, h]) => {
    const pair = h.label.includes(" ");
    const now = h.stories.size;
    if (now < (pair ? ISSUE.minStories : ISSUE.minStoriesSingle) || h.titles.size < ISSUE.minTitles || h.outlets.size < ISSUE.minOutlets) return [];
    if (h.field * 2 < now) return []; // 물류와 무관한 화제
    if (extractKeywords(h.label).some((n) => known.has(n))) return [];
    const avg = (before.get(k) ?? 0) / priorWeeks;
    const ratio = now / Math.max(avg * Math.max(1, scale), 0.5);
    if (ratio < ISSUE.minRatio) return [];
    // 앞 4주 빈도로 본 기대 건수. 두 낱말 묶음은 각 낱말이 원래 흔해서 우연히 붙은 경우도 따진다
    const [w1, w2] = h.label.split(" ");
    const usual = ((before.get(k) ?? 0) + 0.5) / priorWeeks * Math.max(1, scale);
    const byLuck = pair ? (storiesOf(w1) * storiesOf(w2)) / groups.length / 3 : 0;
    const p = chance(now, Math.max(usual, byLuck)) * tested;
    if (p > ISSUE.maxChance) return [];
    return [{ label: h.label, now, avg: Math.round(avg * 10) / 10, outlets: h.outlets.size, ids: h.ids, stories: h.stories, score: -Math.log10(Math.max(p, 1e-300)) * (pair ? 1.4 : 1) }];
  }).sort((x, y) => y.score - x.score || y.label.length - x.label.length || x.label.localeCompare(y.label));

  const out: typeof found = [];
  for (const f of found) {
    if (out.length >= ISSUE.max) break;
    const same = out.some((o) => [...f.stories].filter((s) => o.stories.has(s)).length * 2 >= Math.min(f.stories.size, o.stories.size));
    if (same) continue;
    // 낱말 하나보다 뜻이 분명한 두 낱말 묶음이 거의 같은 소식을 가리키면 그 이름을 쓴다 ("적체" → "항만 적체")
    const wide = f.label.includes(" ") ? undefined : [...hits.values()]
      .filter((h) => h.label.split(" ").length === 2 && h.label.split(" ").includes(f.label) && h.titles.size >= ISSUE.minTitles && h.outlets.size >= ISSUE.minOutlets && h.stories.size >= f.now * 0.75)
      .sort((x, y) => y.stories.size - x.stories.size)[0];
    out.push(wide ? { ...f, label: wide.label, now: wide.stories.size, avg: Math.round(((before.get(wide.label.toLowerCase()) ?? 0) / priorWeeks) * 10) / 10, outlets: wide.outlets.size, ids: wide.ids } : f);
  }
  return out.map(({ label, now, avg, outlets, ids }) => ({ label, now, avg, outlets, ids }));
}
