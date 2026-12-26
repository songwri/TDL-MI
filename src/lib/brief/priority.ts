import { ANGLES, FIELD, NOISE, POINTS, SOFT, WEIGHT, type AngleKey } from "@/config/brief-priority";
import { CL_RELEVANCE, PEERS, type StageKey } from "@/config/insights";
import { FUTURE_NOTES } from "@/config/jarvis";
import type { Article } from "@/lib/types";

export interface PriorityInput {
  a: Article;
  /** 제목·요약에 나온 기술 / 본문까지 포함한 기술 */
  textTechs: string[];
  techs: string[];
  peers: string[];
  signal: StageKey | "none";
  rising: boolean;
  /** 같은 소식을 다룬 다른 매체 수 */
  outlets: number;
  /** 새로 떠오른 이슈에 속함 */
  issue?: boolean;
}

export interface Priority {
  score: number;
  /** 주요 기사에서 뺀 이유 */
  noise?: string;
  angles: { key: AngleKey; label: string }[];
  /** 추적 기술·동종사가 없어도 물류 현장의 사업 소식이면 후보가 된다 */
  eligible: boolean;
}

const isSelf = (n: string) => !!PEERS.find((p) => p.name === n)?.self;

/** 비즈니스 중요도 (원칙과 점수는 src/config/brief-priority.ts) */
export function priority(i: PriorityInput): Priority {
  const title = `${i.a.title} ${i.a.titleKo ?? ""}`, summary = i.a.summary;
  const noise = NOISE.find((n) => n.re.test(title) && !n.unless?.test(title))?.key;
  const hits = ANGLES.map((g) => ({ key: g.key, label: g.label, p: g.re.test(title) ? g.title : g.re.test(summary) ? 1 : 0 })).filter((g) => g.p > 0).sort((x, y) => y.p - x.p);
  const field = FIELD.test(title) || FIELD.test(summary);
  const angle = Math.min(WEIGHT.angleMax, hits.reduce((s, g) => s + g.p, 0));
  const tech = Math.max(0, ...i.techs.map((t) => (i.textTechs.includes(t) ? CL_RELEVANCE[t] ?? 1 : WEIGHT.bodyOnlyTech)));
  const score =
    tech + WEIGHT.signal[i.signal] + (i.peers.length ? WEIGHT.peer + (ANGLES.find((g) => g.key === "deal")!.re.test(title) ? WEIGHT.peerDeal : 0) : 0) + angle + (field ? WEIGHT.field : 0) + (i.rising ? WEIGHT.rising : 0) + (i.issue ? WEIGHT.issue : 0) +
    Math.min(WEIGHT.outletMax, i.outlets * WEIGHT.outlet) + (SOFT.test(title) ? WEIGHT.soft : 0);
  return { score, noise, angles: hits.map(({ key, label }) => ({ key, label })), eligible: !noise && (i.textTechs.length > 0 || i.peers.length > 0 || (field && (angle >= 2 || !!i.issue))) };
}

/** 이 기사에 맞는 "볼 점" 후보 (앞에서부터 아직 쓰지 않은 것을 고른다) */
export function pointsFor(peers: string[], techs: string[], signal: StageKey | "none", angles: Priority["angles"]): string[] {
  const out: (keyof typeof POINTS)[] = [];
  if (peers.some(isSelf)) out.push("self");
  if (peers.some((p) => !isSelf(p))) out.push(signal === "doubt" ? "peerRisk" : "peer");
  if (signal === "doubt") out.push("risk");
  const head = out.length;
  if (signal === "adopt" || signal === "pilot") out.push(signal);
  // 규제 기사는 비용 이야기가 섞여도 규제 관점으로 본다
  out.push(...[...angles].sort((x, y) => Number(y.key === "rule") - Number(x.key === "rule")).map((g) => g.key));
  if (signal === "launch") out.push("launch");
  const text = out.map((k) => POINTS[k]);
  return [...text.slice(0, head), ...techs.map((t) => FUTURE_NOTES[t]?.ask).filter(Boolean), ...text.slice(head)];
}
