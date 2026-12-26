/**
 * 브리핑 메일 타이틀 이미지. 장식이 아니라 지난주 기사를 요일별로 쌓은 상자 그림이다(월 → 일, 앞에서 뒤로).
 * 그래서 매주 모양이 바뀐다. 이름은 공개 저장소에 둘 수 없으므로 그림이 아니라 바로 아래 글자 줄에 넣는다.
 */
import { COLORS as C } from "@/config/brand";
import { markLetters } from "@/lib/brand/mark";
import { T, wrap } from "@/lib/charts/svg";
import type { BriefChart } from "./charts";
import type { WeeklyBrief } from "./compute";

export const TITLE_W = 640;
export const TITLE_H = 288;
const DAYS = ["월", "화", "수", "목", "금", "토", "일"];
const SOFT = "#F3D3CF";
const MAX_BOXES = 6;

/** 상자 1개가 뜻하는 기사 수 (가장 많은 날이 6칸을 넘지 않게) */
export const boxUnit = (daily: number[]) => {
  const max = Math.max(...daily, 1);
  return [1, 2, 3, 5, 10, 20, 50, 100].find((u) => max / u <= MAX_BOXES) ?? Math.ceil(max / MAX_BOXES);
};

export function titleImage(b: WeeklyBrief): BriefChart {
  const unit = boxUnit(b.daily);
  const hw = 21, hh = 10.5, h = 21; // 상자 반너비·반높이(윗면), 높이
  const x0 = 352, y0 = 246, dx = 40, dy = 16;
  const pt = (x: number, y: number) => `${x.toFixed(1)},${y.toFixed(1)}`;
  const poly = (ps: [number, number][], fill: string) => `<polygon points="${ps.map(([x, y]) => pt(x, y)).join(" ")}" fill="${fill}" stroke="${C.brand}" stroke-width="1.2" stroke-linejoin="round"/>`;
  const box = (x: number, y: number) =>
    poly([[x - hw, y - h], [x, y + hh - h], [x, y + hh], [x - hw, y]], "#E2ABA5") +
    poly([[x + hw, y - h], [x, y + hh - h], [x, y + hh], [x + hw, y]], "#C97770") +
    poly([[x, y - hh - h], [x + hw, y - h], [x, y + hh - h], [x - hw, y - h]], "#FFFFFF") +
    // 윗면의 포장 테이프
    `<polygon points="${pt(x - hw / 2 + 0.9 - 2.6, y - h - hh / 2 + 0.45 + 1.3)} ${pt(x - hw / 2 + 0.9 + 2.6, y - h - hh / 2 + 0.45 - 1.3)} ${pt(x + hw / 2 - 0.9 + 2.6, y - h + hh / 2 - 0.45 - 1.3)} ${pt(x + hw / 2 - 0.9 - 2.6, y - h + hh / 2 - 0.45 + 1.3)}" fill="${SOFT}"/>`;
  const columns = b.daily
    .map((n, i) => {
      const x = x0 + i * dx, y = y0 - i * dy;
      const pad = `<polygon points="${pt(x, y - hh - 4)} ${pt(x + hw + 8, y)} ${pt(x, y + hh + 4)} ${pt(x - hw - 8, y)}" fill="${C.brandDeep}"/>`;
      const boxes = Array.from({ length: Math.ceil(n / unit) }, (_, k) => box(x, y - k * h)).join("");
      return pad + boxes + T(x + 6, y + hh + 21, DAYS[i], { size: 15, weight: 600, fill: "#FFFFFF", anchor: "middle" });
    })
    .reverse() // 뒤(일요일)부터 그려 앞 상자가 위에 오게
    .join("");
  const d = (s: string) => `${Number(s.slice(5, 7))}.${Number(s.slice(8, 10))}`;
  const body =
    `<rect width="${TITLE_W}" height="${TITLE_H}" fill="${C.brand}"/>` +
    `<g transform="translate(32 32) scale(0.36)" fill="#FFFFFF">${markLetters()}</g>` +
    T(32, 142, "월요일", { size: 52, weight: 900, fill: "#FFFFFF" }) + T(32, 200, "물류 브리핑", { size: 52, weight: 900, fill: "#FFFFFF" }) +
    T(33, 250, `${b.from.slice(0, 4)}. ${d(b.from)} – ${d(b.to)}`, { size: 19, weight: 600, fill: "#FFFFFF" }) +
    columns +
    (b.total ? T(TITLE_W - 32, 268, `상자 1개 = 기사 ${unit === 1 ? "1건" : `최대 ${unit}건`}`, { size: 13, fill: SOFT, anchor: "end" }) : "");
  const alt = `월요일 물류 브리핑 ${d(b.from)} – ${d(b.to)}`;
  return { id: "title", height: TITLE_H, alt, svg: wrap(TITLE_W, TITLE_H, body, alt) };
}
