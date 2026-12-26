import { COLORS as C } from "@/config/brand";
import { OWNER } from "@/config/jarvis";
import { FONT, css, link, row, spacer, t, table, td, tr } from "@/lib/email/inline";
import { parseRich, stripRich } from "@/lib/report/rich";
import type { TechShift, WeeklyBrief } from "./compute";

/** 자비스 브리핑 메일. 리포트 템플릿과 같은 규칙(table + 인라인 스타일, 이미지·div·SVG 없음, 640px) */
const WIDTH = 640, PAD = 32;
const txt = (size: number, color: string = C.ink, extra: Record<string, string | number> = {}) => ({ fontSize: size, lineHeight: `${Math.round(size * 1.7)}px`, color, ...extra });
const rich = (s: string) => parseRich(s).map((p) => (p.hl ? `<span style="${css({ fontWeight: "bold", backgroundColor: "#FFEDA8", padding: "0 2px" })}">${t(p.text)}</span>` : t(p.text))).join("");
const md = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
/** 한국 시간 날짜 (ISO → M/D) */
const kst = (iso: string) => {
  const d = new Date(Date.parse(iso) + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
};
const KIND: Record<TechShift["kind"], string> = { new: "새로 등장", up: "늘어남", down: "줄어듦", flat: "비슷함" };

const section = (title: string, body: string) =>
  row(table(row(t(title), { style: { ...txt(17, C.ink, { fontWeight: "bold" }), paddingBottom: 8, borderBottom: `1px solid ${C.ink}` } }) + spacer(8) + row(body)), { style: { padding: `28px ${PAD}px 0` } });
const lines = (items: string[], mark: (i: number) => string) =>
  table(items.map((s, i) => tr(td(t(mark(i)), { width: 22, style: { ...txt(14, C.brand, { fontWeight: "bold" }), paddingTop: 6 } }) + td(rich(s), { style: { ...txt(14), paddingTop: 6 } }))).join(""));

function shiftTable(b: WeeklyBrief): string {
  const cell = (s: string, right = false, extra: Record<string, string | number> = {}) => td(s, { align: right ? "right" : "left", style: { ...txt(13), padding: "6px 8px", borderBottom: `1px solid ${C.line}`, ...extra } });
  const head = ["기술", "지난주", `앞 ${b.priorWeeks}주 평균`, "변화"].map((h, i) => td(h, { bgcolor: C.head, align: i ? "right" : "left", style: { ...txt(12, C.sub, { fontWeight: "bold" }), padding: "6px 8px" } })).join("");
  return table(tr(head) + b.shifts.map((s) => tr(cell(t(s.name)) + cell(`${s.now}건`, true, { fontWeight: "bold" }) + cell(`${s.avg}건`, true, { color: C.sub }) + cell(KIND[s.kind], true, s.kind === "up" || s.kind === "new" ? { color: C.brand, fontWeight: "bold" } : { color: C.sub }))).join(""));
}

export function renderBriefHtml(b: WeeklyBrief): string {
  const picks = b.picks
    .map((p, i) =>
      row(
        link(`${i + 1}. ${t(p.title)}`, p.link, { ...txt(15, C.ink, { fontWeight: "bold" }), textDecoration: "underline" }) +
          `<br><span style="${css(txt(12, C.mute))}">${t(p.source)} · ${kst(p.publishedAt)}${p.original ? ` · ${t(p.original)}` : ""}</span>` +
          (p.summary ? `<br><span style="${css(txt(14))}">${t(p.summary)}</span>` : "") +
          `<br><span style="${css(txt(12, C.brand))}">고른 이유: ${t(p.why)}</span>`,
        { style: { padding: "12px 0", borderBottom: `1px solid ${C.line}` } },
      ),
    )
    .join("");
  const f = b.future;
  const inner =
    row(
      `<span style="${css({ fontSize: 12, lineHeight: "20px", color: "#F0D9D6" })}">${OWNER}의 인텔리전트 자비스</span><br><span style="${css({ fontSize: 24, lineHeight: "36px", fontWeight: "bold", color: "#FFFFFF" })}">월요일 물류 브리핑</span><br><span style="${css({ fontSize: 13, lineHeight: "22px", color: "#FFFFFF" })}">${md(b.from)} ~ ${md(b.to)} · 수집 기사 ${b.total}건${b.avgTotal !== null ? ` (앞 ${b.priorWeeks}주 평균 ${b.avgTotal}건)` : ""}</span>`,
      { bgcolor: C.brand, style: { padding: `22px ${PAD}px` } },
    ) +
    row(t(b.opener), { style: { ...txt(15), padding: `22px ${PAD}px 0` } }) +
    section("1분 보고", lines(b.headlines, () => "·")) +
    (b.picks.length ? section("무엇이 중요했나", table(picks)) : "") +
    section("무엇이 달라지고 있나", (b.priorWeeks && b.shifts.length ? shiftTable(b) + table(spacer(6)) : "") + lines(b.changes, () => "·")) +
    (f
      ? section(
          `미래물류 한 토막: ${f.name}`,
          table(
            row(t(f.note.what), { style: txt(14, C.ink, { fontWeight: "bold" }) }) +
              row(t(f.note.next), { style: { ...txt(14), paddingTop: 6 } }) +
              row(t(`${f.reason}${f.stage ? ` · 최근 6개월 수집 기사 기준 위치는 '${f.stage}'` : ""}`), { style: { ...txt(12, C.sub), paddingTop: 6 } }),
          ),
        )
      : "") +
    (b.questions.length ? section("이번 주에 던져 볼 질문", lines(b.questions, (i) => `${i + 1}.`)) : "") +
    row(t(b.closer), { style: { ...txt(14), padding: `28px ${PAD}px 0` } }) +
    row("— 자비스 드림", { style: { ...txt(14, C.sub), padding: `2px ${PAD}px 0` } }) +
    row(t("수집 기사의 제목과 요약을 프로그램이 집계해 자동으로 작성했습니다. 기사 수는 수집한 매체 안에서 센 것이며 시장 전체를 뜻하지 않습니다. '미래물류 한 토막'은 미리 써 둔 일반 해설로 특정 기사의 내용이 아닙니다."), {
      style: { ...txt(11, C.mute), padding: `20px ${PAD}px 28px` },
    });
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t(b.subject)}</title>
<style>@media screen and (max-width:660px){table[width="${WIDTH}"]{width:100% !important}}</style></head>
<body style="${css({ margin: 0, padding: 0, backgroundColor: C.paper, fontFamily: FONT })}">${table(row(table(inner, { width: WIDTH, bgcolor: C.paper, style: { border: `1px solid ${C.line}` } }), { align: "center" }))}</body></html>`;
}

/** HTML 을 못 보는 메일 앱용 글자 버전 */
export function renderBriefText(b: WeeklyBrief): string {
  const out = [`월요일 물류 브리핑 (${md(b.from)} ~ ${md(b.to)}, 기사 ${b.total}건)`, "", b.opener, "", "[1분 보고]", ...b.headlines.map((s) => `· ${stripRich(s)}`)];
  if (b.picks.length) out.push("", "[무엇이 중요했나]", ...b.picks.flatMap((p, i) => [`${i + 1}. ${p.title} (${p.source}, ${kst(p.publishedAt)})`, ...(p.summary ? [`   ${p.summary}`] : []), `   ${p.link}`]));
  out.push("", "[무엇이 달라지고 있나]", ...b.changes.map((s) => `· ${stripRich(s)}`));
  if (b.future) out.push("", `[미래물류 한 토막: ${b.future.name}]`, b.future.note.what, b.future.note.next);
  if (b.questions.length) out.push("", "[이번 주에 던져 볼 질문]", ...b.questions.map((s, i) => `${i + 1}. ${s}`));
  return [...out, "", b.closer, "— 자비스 드림"].join("\n");
}
