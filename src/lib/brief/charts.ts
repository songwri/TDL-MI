/**
 * 브리핑 메일에 넣는 다이어그램 (SVG → PNG). 대시보드(/insights)의 원그래프·성숙도 곡선과 같은 색·같은 배치 규칙을 쓴다.
 * 정지 이미지라 마우스 설명이 없으므로 필요한 이름과 값을 그림에 직접 적고, 같은 내용을 alt 에도 넣는다.
 * 브랜드 레드는 그림마다 한 가지 의미에만 쓴다(늘어난 기술 / 이번 주 해설 기술).
 */
import { COLORS as C, NEUTRALS, SIGNAL_COLORS } from "@/config/brand";
import { CHAPTERS, STORY_END, YEAR_STORY } from "@/config/brief-story";
import { THEMES } from "@/config/brief-themes";
import { CURVE_STAGES, STAGE_SIGNALS } from "@/config/insights";
import { CHART_W, T, textWidth, wrap } from "@/lib/charts/svg";
import { curveY } from "@/lib/insights/compute";
import { stackLabels } from "@/lib/insights/labels";
import type { WeeklyBrief } from "./compute";
import { titleImage } from "./title";

export type BriefChartId = "title" | "story" | "peer" | "mix" | "shift" | "curve";
export interface BriefChart {
  id: BriefChartId;
  svg: string;
  alt: string;
  height: number;
}

const GRID = "#E1E0D9";
const make = (id: BriefChartId, h: number, body: string, alt: string): BriefChart => ({ id, height: h, alt, svg: wrap(CHART_W, h, body, alt) });
const dot = (x: number, y: number, r: number, fill: string) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${fill}" stroke="#FFFFFF" stroke-width="2"/>`;

const mixLabel = (k: WeeklyBrief["mix"][number]["key"]) => (k === "none" ? "단계 신호 없음" : STAGE_SIGNALS.find((s) => s.key === k)!.label);
const mixColor = (k: WeeklyBrief["mix"][number]["key"]) => (k === "none" ? "#E7E5DE" : SIGNAL_COLORS[k]);

/** 지난주 기사 성격: 원그래프 + 이름·건수·앞 4주 비중 */
function mixChart(b: WeeklyBrief): BriefChart | null {
  const parts = b.mix.filter((m) => m.count > 0);
  if (parts.length < 2) return null; // 한 조각짜리 원그래프는 그리지 않는다
  const H = 208, cx = 100, cy = H / 2, R1 = 92, R0 = 56;
  let a = 0;
  const arcs = parts.map((m) => {
    const a0 = a, a1 = (a += (m.count / b.total) * Math.PI * 2);
    const p = (r: number, t: number) => `${(cx + r * Math.sin(t)).toFixed(2)} ${(cy - r * Math.cos(t)).toFixed(2)}`;
    const big = a1 - a0 > Math.PI ? 1 : 0;
    return `<path d="M${p(R1, a0)} A${R1} ${R1} 0 ${big} 1 ${p(R1, a1)} L${p(R0, a1)} A${R0} ${R0} 0 ${big} 0 ${p(R0, a0)} Z" fill="${mixColor(m.key)}" stroke="#FFFFFF" stroke-width="2"/>`;
  });
  const cmp = b.priorWeeks > 0;
  const shown = b.mix.filter((m) => m.count > 0 || (m.prior ?? 0) > 0);
  const x = 236, rowH = 26, top = cy - ((shown.length + 1) * rowH) / 2 + 17;
  const head = T(x + 238, top, "지난주", { size: 12, fill: C.sub, anchor: "end" }) + (cmp ? T(CHART_W, top, `앞 ${b.priorWeeks}주`, { size: 12, fill: C.sub, anchor: "end" }) : "");
  const rows = shown.map((m, i) => {
    const y = top + (i + 1) * rowH;
    return (
      `<line x1="${x}" x2="${CHART_W}" y1="${y - 18}" y2="${y - 18}" stroke="${GRID}"/><rect x="${x}" y="${y - 10}" width="11" height="11" rx="2" fill="${mixColor(m.key)}"/>` +
      T(x + 19, y, mixLabel(m.key), { size: 13 }) + T(x + 238, y, `${m.count}건 · ${m.pct}%`, { size: 13, weight: 600, anchor: "end" }) + (cmp ? T(CHART_W, y, `${m.prior}%`, { size: 13, fill: C.sub, anchor: "end" }) : "")
    );
  });
  const center = T(cx, cy + 4, String(b.total), { size: 32, weight: 700, anchor: "middle" }) + T(cx, cy + 24, "지난주 기사", { size: 12, fill: C.sub, anchor: "middle" });
  return make("mix", H, arcs.join("") + center + head + rows.join(""), `지난주 기사 성격: ${shown.map((m) => `${mixLabel(m.key)} ${m.count}건(${m.pct}%${cmp ? `, 앞 ${b.priorWeeks}주 ${m.prior}%` : ""})`).join(", ")}`);
}

/** 기술별·동종사별 변화: 앞 4주 평균(회색 점) → 지난주(색 점). 원점은 0, 한 축 */
function shiftChart(b: WeeklyBrief, id: "shift" | "peer"): BriefChart | null {
  const list = id === "peer" ? b.peerShifts : b.shifts;
  if (!b.priorWeeks || list.length < (id === "peer" ? 2 : 1)) return null;
  const L = 118, R = 104, top = 40, rowH = 32, H = top + list.length * rowH + 26;
  const max = Math.max(...list.flatMap((s) => [s.now, s.avg]), 1);
  const step = [1, 2, 5, 10, 20, 50, 100].find((s) => max / s <= 6) ?? Math.ceil(max / 6);
  const end = Math.max(step, Math.ceil(max / step) * step);
  const px = (v: number) => L + (v / end) * (CHART_W - L - R);
  const ticks = Array.from({ length: Math.round(end / step) + 1 }, (_, i) => i * step);
  const grid = ticks.map((v) => `<line x1="${px(v)}" x2="${px(v)}" y1="${top - 10}" y2="${H - 24}" stroke="${GRID}"/>` + T(px(v), H - 8, String(v), { size: 11, fill: C.mute, anchor: "middle" })).join("");
  const up = (s: WeeklyBrief["shifts"][number]) => s.kind === "up" || s.kind === "new";
  const rows = list.map((s, i) => {
    const y = top + i * rowH + 8, col = up(s) ? C.brand : NEUTRALS.strong;
    const line = s.now !== s.avg ? `<line x1="${px(s.avg)}" x2="${px(s.now)}" y1="${y}" y2="${y}" stroke="${up(s) ? C.brand : NEUTRALS.mid}" stroke-width="2"/>` : "";
    return T(L - 16, y + 4, s.name, { size: 13, weight: up(s) ? 700 : 400, anchor: "end" }) + line + dot(px(s.avg), y, 5, NEUTRALS.mid) + dot(px(s.now), y, 7, col) + T(CHART_W, y + 4, `${s.avg} → ${s.now}건`, { size: 13, weight: up(s) ? 700 : 400, anchor: "end" });
  });
  let lx = L;
  const legend = [{ c: NEUTRALS.mid, t: `앞 ${b.priorWeeks}주 평균` }, { c: C.brand, t: "지난주 (늘었거나 새로 등장)" }, { c: NEUTRALS.strong, t: "지난주 (그 외)" }]
    .map((l) => { const s = dot(lx + 6, 11, 6, l.c) + T(lx + 18, 15, l.t, { size: 12, fill: C.sub }); lx += 18 + textWidth(l.t, 12) + 20; return s; })
    .join("");
  return make(id, H, legend + grid + rows.join(""), `${id === "peer" ? "동종사별" : "기술별"} 기사 수, 앞 ${b.priorWeeks}주 평균 → 지난주: ${list.map((s) => `${s.name} ${s.avg}건 → ${s.now}건`).join(", ")}`);
}

/** 기술 성숙도 곡선: 대시보드와 같은 위치. 이름은 지난주 기사에 나온 기술만 붙인다 */
function curveChart(b: WeeklyBrief): BriefChart | null {
  if (b.curve.length < 3) return null; // 근거가 쌓인 기술이 너무 적으면 곡선을 싣지 않는다
  const L = 8, PW = CHART_W - L * 2, PH = 200;
  const pts = [...b.curve].sort((p, q) => p.x - q.x || q.count - p.count).map((p) => ({ p, r: p.lastWeek ? 7 : 4.5, named: p.lastWeek || p.name === b.future?.name }));
  const named = pts.filter((d) => d.named);
  const px = (x: number) => L + x * PW;
  // 이름표 계단이 몇 칸 쌓이는지 먼저 재서 위쪽 여백을 정한다 (범례와 겹치지 않게)
  const place = (top: number) => stackLabels(named.map((d) => ({ cx: px(d.p.x), cy: top + (1 - curveY(d.p.x)) * PH, r: d.r, w: textWidth(d.p.name, 13) + 8 })), CHART_W, 16);
  const FAR = 600;
  const top = 46 + Math.max(0, FAR - Math.min(FAR, ...place(FAR).map((l) => l.y)));
  const labels = place(top);
  const H = top + PH + 42;
  const py = (y: number) => top + (1 - y) * PH;
  const path = Array.from({ length: 101 }, (_, i) => `${i ? "L" : "M"}${px(i / 100).toFixed(1)} ${py(curveY(i / 100)).toFixed(1)}`).join(" ");
  const bands = CURVE_STAGES.map((s, i) => (i % 2 ? `<rect x="${px(s.from)}" y="${top}" width="${px(s.to) - px(s.from)}" height="${PH}" fill="#F7F6F3"/>` : "") + T(px((s.from + s.to) / 2), H - 22, s.label, { size: 12, weight: 600, fill: C.sub, anchor: "middle" })).join("");
  const isTopic = (n: string) => n === b.future?.name;
  const leads = labels.map((l) => (l.line ? `<line x1="${l.line.x1}" x2="${l.line.x2}" y1="${l.line.y1}" y2="${l.line.y2}" stroke="${NEUTRALS.mid}"/>` : "")).join("");
  const texts = labels.map((l, i) => `<g stroke="#FFFFFF" stroke-width="4" stroke-linejoin="round">${T(l.x, l.y, named[i].p.name, { size: 13, anchor: "middle" })}</g>` + T(l.x, l.y, named[i].p.name, { size: 13, weight: isTopic(named[i].p.name) ? 700 : 400, anchor: "middle" })).join("");
  const dots = [...pts].sort((p, q) => Number(isTopic(p.p.name)) - Number(isTopic(q.p.name)) || Number(p.named) - Number(q.named)).map((d) => dot(px(d.p.x), py(curveY(d.p.x)), d.r, isTopic(d.p.name) ? C.brand : d.p.lastWeek ? NEUTRALS.strong : NEUTRALS.light)).join("");
  let lx = L;
  const topicOn = pts.some((d) => isTopic(d.p.name));
  const legend = [...(topicOn ? [{ c: C.brand, t: "이번 주 해설 기술" }] : []), { c: NEUTRALS.strong, t: "지난주 기사에 나온 기술" }, { c: NEUTRALS.light, t: "그 밖의 기술" }]
    .map((l) => { const s = dot(lx + 6, 11, 6, l.c) + T(lx + 18, 15, l.t, { size: 12, fill: C.sub }); lx += 18 + textWidth(l.t, 12) + 20; return s; })
    .join("");
  const stage = (x: number) => (CURVE_STAGES.find((s) => x >= s.from && x < s.to) ?? CURVE_STAGES[CURVE_STAGES.length - 1]).label;
  return make("curve", H, bands + `<line x1="${L}" x2="${L + PW}" y1="${top + PH}" y2="${top + PH}" stroke="#C9C7C0"/>` + `<path d="${path}" fill="none" stroke="${C.ink}" stroke-width="2" stroke-linejoin="round"/>` + leads + texts + dots + legend + T(L + PW, H - 4, "성숙도 →", { size: 11, fill: C.mute, anchor: "end" }), `기술 성숙도 곡선: ${named.map((d) => `${d.p.name} ${stage(d.p.x)}`).join(", ")}`);
}

/**
 * 올해의 이야기 지도: 한 해를 장 번호가 적힌 막대로 놓고 지금 장만 레드로 칠한다. 아래에는 다가오는 일정 3건.
 * 일정 이름은 가까운 것을 아래 줄에 두어 세로선이 글자를 지나가지 않게 한다 (오른쪽 끝에서는 반대로).
 */
export function storyChart(b: WeeklyBrief): BriefChart | null {
  const s = b.story;
  if (!s) return null;
  const t0 = Date.parse(CHAPTERS[0].from), t1 = Date.parse(STORY_END);
  const px = (d: string) => ((Date.parse(d) - t0) / (t1 - t0)) * CHART_W;
  const barY = 32, barH = 24, monthY = barY + barH + 17, rowH = 25;
  const title = `${s.chapter.index}장 ${s.chapter.title}`, tw = textWidth(title, 16);
  const c0 = px(CHAPTERS[s.chapter.index - 1].from), c1 = px(CHAPTERS[s.chapter.index]?.from ?? STORY_END);
  const tx = Math.max(0, Math.min(CHART_W - tw - 4, (c0 + c1) / 2 - tw / 2));
  const bars = CHAPTERS.map((c, i) => {
    const x = px(c.from), w = px(CHAPTERS[i + 1]?.from ?? STORY_END) - x - 2, now = i === s.chapter.index - 1, done = i < s.chapter.index - 1;
    return `<rect x="${x.toFixed(1)}" y="${barY}" width="${w.toFixed(1)}" height="${barH}" rx="4" fill="${now ? C.brand : done ? NEUTRALS.mid : "#ECEAE4"}"/>` + T(x + w / 2, barY + 17, String(i + 1), { size: 13, weight: now ? 700 : 600, fill: now ? "#FFFFFF" : done ? C.ink : C.sub, anchor: "middle" });
  }).join("");
  const year = CHAPTERS[1].from.slice(0, 4);
  const months = Array.from({ length: 12 }, (_, m) => T(px(`${year}-${String(m + 1).padStart(2, "0")}-15`), monthY, `${m + 1}월`, { size: 12, fill: C.mute, anchor: "middle" })).join("");
  const label = (u: (typeof s.upcoming)[number]) => `${u.name} · ${u.when}${u.tentative ? " (확정 전)" : ""}`;
  const n = s.upcoming.length, top = monthY + 26;
  const flip = s.upcoming.some((u) => px(u.start) + 12 + textWidth(label(u), 13) > CHART_W);
  // 날짜가 붙어 있는 일정은 세로선이 겹치지 않게 조금 벌린다 (정확한 날짜는 글자로 적는다)
  const xs = s.upcoming.reduce<number[]>((a, u) => [...a, Math.max(4, px(u.start), (a.at(-1) ?? -Infinity) + 10)], []);
  const rows = s.upcoming.map((u, i) => {
    const x = xs[i], y = top + (flip ? i : n - 1 - i) * rowH;
    return `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${monthY + 6}" y2="${y - 5}" stroke="${NEUTRALS.mid}"/><circle cx="${x.toFixed(1)}" cy="${y - 5}" r="4" fill="${NEUTRALS.strong}"/>` + T(flip ? x - 11 : x + 11, y, label(u), { size: 13, weight: i ? 400 : 600, anchor: flip ? "end" : "start" });
  }).join("");
  const H = n ? top + (n - 1) * rowH + 10 : monthY + 8;
  return make("story", H, T(tx, 18, title, { size: 16, weight: 700, fill: C.brand }) + bars + months + rows, `${YEAR_STORY.title}: 전체 ${s.chapter.total}장 가운데 ${title}, ${s.chapter.week}/${s.chapter.weeks}주차.${n ? ` 다가오는 일정: ${s.upcoming.map(label).join(", ")}` : ""}`);
}

export const briefCharts = (b: WeeklyBrief): BriefChart[] => [...THEMES[b.theme.key].charts.map((id) => (id === "mix" ? mixChart(b) : shiftChart(b, id))), curveChart(b)].filter((c): c is BriefChart => c !== null);
/** 메일에 첨부하는 이미지 전부 (타이틀 + 다이어그램) */
export const briefImages = (b: WeeklyBrief): BriefChart[] => [titleImage(b), storyChart(b), ...briefCharts(b)].filter((c): c is BriefChart => c !== null);
