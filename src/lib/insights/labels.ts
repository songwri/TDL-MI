export interface LabelDot {
  cx: number;
  cy: number;
  r: number;
  /** 이름표 폭 */
  w: number;
}
export interface PlacedLabel {
  x: number;
  y: number;
  anchor: "middle";
  /** 멀리 띄운 이름표와 원을 잇는 수직선 */
  line?: { x1: number; y1: number; x2: number; y2: number };
}

/**
 * 성숙도 곡선의 이름표 배치. dots 는 왼쪽 → 오른쪽(성숙도 순)으로 넘긴다.
 * 이름표는 원 바로 위 수직선상에 두고, 앞 이름표와 가로로 겹치면 한 칸씩 위로 올려 계단을 만든다.
 * 겹쳐도 계단 순서가 곧 성숙도 순서이고, 가는 수직선이 자기 원과 잇는다.
 */
export function stackLabels(dots: LabelDot[], width: number, gap = 15): PlacedLabel[] {
  const h = 15;
  const placed: { d: LabelDot; y: number; x0: number; x1: number }[] = [];
  for (const d of dots) {
    const x0 = Math.max(0, Math.min(width - d.w, d.cx - d.w / 2)), x1 = x0 + d.w;
    const yAt = (t: number) => d.cy - d.r - 8 - t * gap;
    const bad = (y: number) =>
      // 앞 이름표·이웃 원과 겹치면 안 되고, 바로 옆 순서(가까운 원)의 이름표보다는 반드시 위여야 순서가 보인다
      placed.some((q) => q.x0 < x1 && q.x1 > x0 && (Math.abs(q.y - y) < gap - 1 || (Math.abs(q.d.cx - d.cx) < 40 && y > q.y - gap + 1))) ||
      dots.some((o) => o !== d && o.cx + o.r > x0 && o.cx - o.r < x1 && o.cy + o.r > y - h + 3 && o.cy - o.r < y + 3);
    let t = 0;
    while (t < 20 && yAt(t) > 12 && bad(yAt(t))) t++;
    if (yAt(t) <= 12) { t = 0; while (t < 20 && bad(yAt(t))) t++; } // 위쪽이 모자라면 겹침만 피한다
    placed.push({ d, y: yAt(Math.min(t, 20)), x0, x1 });
  }
  return placed.map(({ d, y, x0, x1 }) => ({ x: (x0 + x1) / 2, y, anchor: "middle", line: y < d.cy - d.r - 14 ? { x1: d.cx, y1: d.cy - d.r, x2: d.cx, y2: y + 5 } : undefined }));
}
