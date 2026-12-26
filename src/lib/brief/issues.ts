import { ISSUE, ISSUE_CONCEPTS, ISSUE_STOP } from "@/config/brief-issues";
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
  /** 제목에서 이 이슈를 직접 다룬 기사 id (대표 기사로 먼저 보여 준다) */
  titleIds: Set<string>;
  /** 뜻이 분명한 이름인지. 낱말 하나("원가")는 서로 다른 맥락이 섞일 수 있어 이번 주 초점으로는 쓰지 않는다 */
  specific: boolean;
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

/** 한 글의 표현들. 개념에 해당하면 개념 이름 하나로 바꾸고, 그 개념을 이루는 낱말은 따로 세지 않는다 */
function expressions(text: string, vocab: Set<string>): Set<string> {
  const out = terms(text, vocab);
  const hit = ISSUE_CONCEPTS.filter((c) => c.re.test(text));
  if (!hit.length) return out;
  const drop = new Set(hit.flatMap((c) => c.words));
  for (const t of [...out]) if (t.split(" ").some((w) => drop.has(w) || hit.some((c) => c.words.some((x) => x.length > 1 && w.startsWith(x))))) out.delete(t);
  for (const c of hit) out.add(c.label);
  return out;
}

const concepts = new Set(ISSUE_CONCEPTS.map((c) => c.label));
const overlap = (a: Set<number>, b: Set<number>) => [...a].filter((x) => b.has(x)).length / Math.max(1, Math.min(a.size, b.size));
const union = <T,>(a: Set<T>, b: Set<T>) => new Set([...a, ...b]);

/**
 * groups: 지난주 기사를 같은 소식끼리 묶은 것, prior: 앞 4주 기사.
 * 추적 기술·동종사 이름은 이미 따로 세므로 뺀다. 하나의 주제가 여러 이름으로 나뉘지 않게
 *  1) 뜻이 같은 표현은 개념으로 묶어 세고(ISSUE_CONCEPTS)  2) 이어 쓰는 두 낱말은 합치고  3) 기사가 1/3 이상 겹치면 하나만 남긴다.
 */
export function detectIssues(groups: Article[][], prior: Article[], priorWeeks: number): Issue[] {
  if (priorWeeks < ISSUE.minPriorWeeks || !groups.length) return [];
  const all = [...groups.flat(), ...prior];
  const vocab = new Set(all.flatMap((a) => raw(textOf(a))));
  const before = new Map<string, Set<number>>();
  prior.forEach((a, i) => {
    for (const t of expressions(textOf(a), vocab)) {
      const k = t.toLowerCase();
      (before.get(k) ?? before.set(k, new Set()).get(k)!).add(i);
    }
  });

  interface Hit { label: string; stories: Set<number>; titles: Set<number>; fields: Set<number>; outlets: Set<string>; ids: Set<string>; before: Set<number> }
  const hits = new Map<string, Hit>();
  groups.forEach((g, gi) => {
    for (const a of g) {
      const title = a.titleKo || a.title;
      const inTitle = expressions(title, vocab);
      const field = FIELD.test(textOf(a));
      for (const t of expressions(textOf(a), vocab)) {
        const k = t.toLowerCase();
        const h = hits.get(k) ?? { label: t, stories: new Set(), titles: new Set(), fields: new Set(), outlets: new Set(), ids: new Set(), before: before.get(k) ?? new Set() };
        h.stories.add(gi);
        if (field) h.fields.add(gi);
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

  /** 기준을 넘으면 점수, 아니면 null */
  const rate = (h: Hit): number | null => {
    const concept = concepts.has(h.label), pair = !concept && h.label.includes(" ");
    const now = h.stories.size;
    if (now < (pair || concept ? ISSUE.minStories : ISSUE.minStoriesSingle) || h.titles.size < ISSUE.minTitles || h.outlets.size < ISSUE.minOutlets) return null;
    if (h.fields.size * 2 < now) return null; // 물류와 무관한 화제
    if (extractKeywords(h.label).some((n) => known.has(n))) return null;
    if (now / Math.max((h.before.size / priorWeeks) * Math.max(1, scale), 0.5) < ISSUE.minRatio) return null;
    // 앞 4주 빈도로 본 기대 건수. 두 낱말 묶음은 각 낱말이 원래 흔해서 우연히 붙은 경우도 따진다
    const [w1, w2] = h.label.split(" ");
    const usual = ((h.before.size + 0.5) / priorWeeks) * Math.max(1, scale);
    const byLuck = pair ? (storiesOf(w1) * storiesOf(w2)) / groups.length / 3 : 0;
    const p = chance(now, Math.max(usual, byLuck)) * tested;
    return p > ISSUE.maxChance ? null : -Math.log10(Math.max(p, 1e-300)) * (pair || concept ? 1.4 : 1);
  };
  const found = [...hits.values()]
    .flatMap((h) => { const score = rate(h); return score === null ? [] : [{ h, score }]; })
    .sort((x, y) => y.score - x.score || y.h.label.length - x.h.label.length || x.h.label.localeCompare(y.h.label));

  /** "원가" + "절감" 이 다른 기사에서 "원가 절감"·"원가절감" 으로 이어 쓰이면 한 낱말로 본다 */
  const joined = (a: string, b: string): string | null => {
    if (a.includes(" ") || b.includes(" ") || concepts.has(a) || concepts.has(b)) return null;
    for (const [x, y] of [[a, b], [b, a]]) {
      const solid = all.filter((r) => textOf(r).includes(x + y)).length, apart = all.filter((r) => textOf(r).includes(`${x} ${y}`)).length;
      if (solid + apart >= 2) return solid > apart ? x + y : `${x} ${y}`;
    }
    return null;
  };

  const merged = new Set<string>();
  const out: Hit[] = [];
  for (const { h } of found) {
    const mate = out.find((o) => joined(o.label, h.label));
    if (mate) {
      const label = joined(mate.label, h.label)!;
      merged.add(label);
      Object.assign(mate, { label, stories: union(mate.stories, h.stories), titles: union(mate.titles, h.titles), fields: union(mate.fields, h.fields), outlets: union(mate.outlets, h.outlets), ids: union(mate.ids, h.ids), before: union(mate.before, h.before) });
      continue;
    }
    if (out.length >= ISSUE.max || out.some((o) => overlap(o.stories, h.stories) >= ISSUE.sameTopic)) continue;
    // 낱말 하나보다 뜻이 분명한 두 낱말 묶음이 거의 같은 소식을 가리키면 그 이름을 쓴다
    const wide = h.label.includes(" ") || concepts.has(h.label) ? undefined : [...hits.values()]
      .filter((x) => x.label.split(" ").length === 2 && x.label.split(" ").includes(h.label) && x.titles.size >= ISSUE.minTitles && x.outlets.size >= ISSUE.minOutlets && x.stories.size >= h.stories.size * 0.75)
      .sort((x, y) => y.stories.size - x.stories.size)[0];
    out.push({ ...(wide ?? h) });
  }
  // 합치면서 겹침이 커졌을 수 있어 한 번 더 확인하고, 한 기사는 앞선 이슈에만 둔다
  const taken = new Set<string>();
  return out.filter((h, i) => !out.slice(0, i).some((o) => overlap(o.stories, h.stories) >= ISSUE.sameTopic)).map((h) => {
    const ids = new Set([...h.ids].filter((id) => !taken.has(id)));
    ids.forEach((id) => taken.add(id));
    return { label: h.label, now: h.stories.size, avg: Math.round((h.before.size / priorWeeks) * 10) / 10, outlets: h.outlets.size, ids, titleIds: new Set([...h.titles].flatMap((gi) => groups[gi].map((a) => a.id)).filter((id) => ids.has(id))), specific: h.label.includes(" ") || concepts.has(h.label) || merged.has(h.label) };
  });
}
