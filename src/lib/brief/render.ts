import { COLORS as C } from "@/config/brand";
import { YEAR_STORY } from "@/config/brief-story";
import { THEMES, type BodyChart, type SectionKey } from "@/config/brief-themes";
import { ASSISTANT, INTRO, OWNER } from "@/config/jarvis";
import { CHART_W } from "@/lib/charts/svg";
import { FONT, css, link, row, t, table, td, tr } from "@/lib/email/inline";
import { parseRich, stripRich } from "@/lib/report/rich";
import { briefCharts, storyChart, type BriefChartId } from "./charts";
import type { WeeklyBrief } from "./compute";
import { TITLE_H, TITLE_W, titleImage } from "./title";

/** 티아 브리핑 메일. 리포트 템플릿과 같은 규칙(table + 인라인 스타일, div·SVG 없음, 640px). 다이어그램은 PNG 로 메일에 첨부한다 */
const WIDTH = 640, PAD = 32;
const txt = (size: number, color: string = C.ink, extra: Record<string, string | number> = {}) => ({ fontSize: size, lineHeight: `${Math.round(size * 1.7)}px`, color, ...extra });
const rich = (s: string) => parseRich(s).map((p) => (p.hl ? `<span style="${css({ fontWeight: "bold", backgroundColor: "#FFEDA8", padding: "0 2px" })}">${t(p.text)}</span>` : t(p.text))).join("");
const md = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
/** 한국 시간 날짜 (ISO → M/D) */
const kst = (iso: string) => {
  const d = new Date(Date.parse(iso) + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
};

/** 섹션 제목: 굵은 윗선(왼쪽 짧은 구간만 레드, 로고의 붉은 획과 같은 요소) + 큰 제목 */
const section = (title: string, body: string) => {
  const bar = (color: string, width?: number) => td("&nbsp;", { width, bgcolor: color, style: { height: 3, lineHeight: "3px", fontSize: 1 } });
  return row(
    table(row(table(tr(bar(C.brand, 48) + bar(C.ink)))) + row(t(title), { style: { fontSize: 21, lineHeight: "30px", fontWeight: "bold", color: C.ink, padding: "12px 0 6px" } }) + row(body)),
    { style: { padding: `36px ${PAD}px 0` } },
  );
};
const lines = (items: string[], mark: (i: number) => string) =>
  table(items.map((s, i) => tr(td(t(mark(i)), { width: 22, style: { ...txt(14, C.brand, { fontWeight: "bold" }), paddingTop: 6 } }) + td(rich(s), { style: { ...txt(14), paddingTop: 6 } }))).join(""));

/** 이미지 주소: 메일은 첨부 이미지(cid:), 미리보기는 data: 주소 */
export const cidSrc = (id: BriefChartId) => `cid:${id}`;

export function renderBriefHtml(b: WeeklyBrief, src: (id: BriefChartId) => string = cidSrc): string {
  const charts = new Map(briefCharts(b).map((c) => [c.id, c]));
  const figure = (id: BriefChartId, title: string, note: string) => {
    const c = charts.get(id);
    return c
      ? table(
          row(t(title), { style: { ...txt(14, C.ink, { fontWeight: "bold" }), padding: "14px 0 6px" } }) +
            row(`<img src="${t(src(id))}" width="${CHART_W}" height="${c.height}" alt="${t(c.alt)}" style="${css({ display: "block", width: "100%", maxWidth: CHART_W, height: "auto", border: 0 })}">`) +
            row(t(note), { style: { ...txt(12, C.sub), padding: "4px 0 6px" } }),
        )
      : "";
  };
  const picks = b.picks
    .map((p, i) =>
      row(
        link(`${i + 1}. ${t(p.title)}`, p.link, { ...txt(15, C.ink, { fontWeight: "bold" }), textDecoration: "underline" }) +
          `<br><span style="${css(txt(12, C.mute))}">${t(p.source)} · ${kst(p.publishedAt)}${p.original ? ` · ${t(p.original)}` : ""}</span>` +
          (p.summary ? `<br><span style="${css(txt(14))}">${t(p.summary)}</span>` : "") +
          (p.point ? `<br><span style="${css(txt(14, C.ink))}"><span style="${css({ fontWeight: "bold", color: C.brand })}">볼 점</span> ${t(p.point)}</span>` : "") +
          `<br><span style="${css(txt(12, C.sub))}">고른 이유: ${t(p.why)}</span>`,
        { style: { padding: "12px 0", borderBottom: `1px solid ${C.line}` } },
      ),
    )
    .join("");
  const f = b.future;
  const theme = THEMES[b.theme.key];
  const FIG: Record<BodyChart, () => string> = {
    shift: () => figure("shift", "기술별 기사 수 변화", `앞 ${b.priorWeeks}주의 주 평균과 지난주를 비교했습니다. 회색 점에서 멀수록 변화가 큽니다.`),
    peer: () => figure("peer", "동종사별 기사 수 변화", `앞 ${b.priorWeeks}주의 주 평균과 지난주를 비교했습니다. 기사 수는 보도량이며 사업 실적이 아닙니다.`),
    mix: () => figure("mix", "지난주 기사의 성격", "기사마다 대표 성격 하나로 나눴습니다. 파란색이 진할수록 실제 도입에 가까운 소식입니다."),
  };
  // 초점에 따라 섹션 순서와 그림이 달라진다 (src/config/brief-themes.ts)
  const parts: Record<SectionKey, string> = {
    issues: b.issues.length
      ? section(
          "새로 떠오른 이슈",
          table(
            row(t(`평소 다루던 기술·주제 밖에서, 앞 ${b.priorWeeks}주보다 갑자기 늘어난 표현을 자동으로 찾았습니다.`), { style: { ...txt(12, C.sub), paddingBottom: 4 } }) +
              b.issues.map((i) =>
                row(
                  `<span style="${css({ fontSize: 17, lineHeight: "28px", fontWeight: "bold", color: C.brand })}">${t(i.label)}</span><br><span style="${css(txt(12, C.sub))}">지난주 ${i.now}건 · 앞 ${b.priorWeeks}주 평균 ${i.avg}건 · 매체 ${i.outlets}곳</span>` +
                    i.articles.map((a) => `<br>${link(t(a.title), a.link, { ...txt(14), textDecoration: "underline" })} <span style="${css(txt(12, C.mute))}">${t(a.source)}</span>`).join(""),
                  { style: { padding: "10px 0", borderBottom: `1px solid ${C.line}` } },
                ),
              ).join(""),
          ),
        )
      : "",
    picks: b.picks.length ? section(theme.picksTitle, table(picks)) : "",
    changes: section("무엇이 달라지고 있나", lines(b.changes, () => "·") + theme.charts.map((c) => FIG[c]()).join("")),
    future: (f
      ? section(
          `미래물류 한 토막: ${f.name}`,
          table(
            row(t(f.note.what), { style: txt(14, C.ink, { fontWeight: "bold" }) }) +
              row(t(f.note.next), { style: { ...txt(14), paddingTop: 6 } }) +
              row(t(`${f.reason}${f.stage ? ` · 최근 6개월 수집 기사 기준 위치는 '${f.stage}'` : ""}`), { style: { ...txt(12, C.sub), paddingTop: 6 } }),
          ) + figure("curve", "기술 성숙도 곡선에서 본 위치", "최근 6개월 수집 기사의 표현(공개·투자·실증·도입 등)으로 자체 판정한 위치이며, 외부 기관의 평가가 아닙니다."),
        )
      : ""),
    questions: b.questions.length ? section("함께 생각해 볼 질문", lines(b.questions, (i) => `${i + 1}.`)) : "",
  };
  // 첫 호에만 들어가는 소개. 평소 첫인사 자리를 대신한다
  const intro = () =>
    row(`<span style="${css({ fontSize: 21, lineHeight: "32px", fontWeight: "bold", color: C.ink })}">${t(INTRO.title)}</span>`, { style: { padding: `26px ${PAD}px 0` } }) +
    INTRO.hello(b.total, b.outlets).map((s) => row(rich(s), { style: { ...txt(15), padding: `10px ${PAD}px 0` } })).join("") +
    section(
      INTRO.worksTitle,
      table(INTRO.works.map(([h, d], i) => tr(
        td(String(i + 1), { width: 34, valign: "top", style: { fontSize: 22, lineHeight: "26px", fontWeight: "bold", color: C.brand, padding: "10px 0" } }) +
        td(`<span style="${css({ ...txt(15), fontWeight: "bold" })}">${t(h)}</span><br>${t(d)}`, { valign: "top", style: { ...txt(14, C.sub), padding: "10px 0" } }),
      )).join("")),
    ) +
    section(INTRO.readTitle, lines(INTRO.read, () => "·")) +
    row(t(INTRO.promise), { style: { ...txt(13, C.sub), padding: `14px ${PAD}px 0` } }) +
    row(table(row(t(INTRO.bridge), { bgcolor: C.brand, align: "center", style: { fontSize: 15, lineHeight: "24px", fontWeight: "bold", color: "#FFFFFF", padding: "13px 16px" } })), { style: { padding: `26px ${PAD}px 0` } });
  // 큰 줄기: 올해의 이야기 안에서 이번 회의 자리. 이번 주 초점은 여기서 이어진다
  const s = b.story, map = storyChart(b);
  const storyPart = () => {
    if (!s) return "";
    const small = (x: string) => `<span style="${css({ ...txt(12, C.brand), fontWeight: "bold" })}">${t(x)}</span>`;
    return (
      section(
        `올해의 이야기: ${YEAR_STORY.title}`,
        table(
          (map ? row(`<img src="${t(src("story"))}" width="${CHART_W}" height="${map.height}" alt="${t(map.alt)}" style="${css({ display: "block", width: "100%", maxWidth: CHART_W, height: "auto", border: 0 })}">`, { style: { padding: "10px 0 14px" } }) : "") +
            row(table(row(`${small(`${s.chapter.index}장 ${s.chapter.title}의 질문 · ${s.chapter.week}/${s.chapter.weeks}주차`)}<br><span style="${css({ fontSize: 17, lineHeight: "28px", fontWeight: "bold", color: C.ink })}">${t(s.chapter.question)}</span>`, { style: { padding: "2px 0 4px 14px", borderLeft: `3px solid ${C.brand}` } }))) +
            s.lines.map((x) => row(rich(x), { style: { ...txt(14), paddingTop: 10 } })).join("") +
            (s.articles.length ? row(small("함께 볼 소식") + s.articles.map((a) => `<br>${link(t(a.title), a.link, { ...txt(14), textDecoration: "underline" })} <span style="${css(txt(12, C.mute))}">${t(a.source)}</span>`).join(""), { style: { paddingTop: 12 } }) : ""),
        ),
      ) +
      (s.roadmap.length
        ? section("한 해를 이렇게 따라갑니다", table(s.roadmap.map((r, i) => tr(
            td(t(r.when), { width: 72, valign: "top", style: { ...txt(13, C.sub), padding: "5px 0" } }) +
              td(`<span style="${css({ fontWeight: "bold", color: i ? C.ink : C.brand })}">${i + 1}장 ${t(r.title)}</span> <span style="${css({ color: C.sub })}">${t(r.about)}</span>`, { valign: "top", style: { ...txt(13), padding: "5px 0" } }),
          )).join("")))
        : "") +
      (s.recap ? section(s.recap.title, lines(s.recap.lines, () => "·")) : "")
    );
  };
  const inner =
    // 이미지가 막혀도 붉은 바탕에 흰 제목이 글자로 보인다 (alt)
    row(`<img src="${t(src("title"))}" width="${TITLE_W}" height="${TITLE_H}" alt="${t(titleImage(b).alt)}" style="${css({ display: "block", width: "100%", maxWidth: TITLE_W, height: "auto", border: 0, fontSize: 24, lineHeight: "36px", fontWeight: "bold", color: "#FFFFFF" })}">`, { bgcolor: C.brand }) +
    row(`<span style="${css({ fontWeight: "bold" })}">${OWNER}의 인텔리전트 ${ASSISTANT.name} (${ASSISTANT.short})</span><br><span style="${css({ fontSize: 12, color: "#F3D3CF" })}">${t(ASSISTANT.full)}</span><br>${s ? `${s.no}회 · ` : ""}지난주 수집 기사 ${b.total}건${b.avgTotal !== null ? ` · 앞 ${b.priorWeeks}주 평균 ${b.avgTotal}건` : ""}`, { bgcolor: C.brandDeep, style: { ...txt(13, "#FFFFFF"), padding: `12px ${PAD}px` } }) +
    (b.first ? intro() : row(t(b.opener), { style: { ...txt(15), padding: `22px ${PAD}px 0` } })) +
    storyPart() +
    (b.focus
      ? row(
          table(row(`<span style="${css({ ...txt(12, C.brand), fontWeight: "bold" })}">이번 주 초점</span><br><span style="${css({ fontSize: 19, lineHeight: "30px", fontWeight: "bold", color: C.ink })}">${t(theme.label)}</span><br><span style="${css(txt(14))}">${rich(b.focus)}</span>`, { bgcolor: C.brandTint, style: { padding: "16px 20px" } })),
          { style: { padding: `${s ? 28 : 18}px ${PAD}px 0` } },
        )
      : "") +
    section("1분 보고", lines(b.headlines, () => "·")) +
    theme.order.map((k) => parts[k]).join("") +
    row(t(b.closer), { style: { ...txt(14), padding: `28px ${PAD}px 0` } }) +
    row(`— ${ASSISTANT.name} 드림`, { style: { ...txt(14, C.sub), padding: `2px ${PAD}px 0` } }) +
    row(t("수집 기사의 제목과 요약을 프로그램이 집계해 자동으로 작성했습니다. 기사 수는 수집한 매체 안에서 센 것이며 시장 전체를 뜻하지 않습니다. 주요 기사는 동종사, 도입 단계, 수주·비용·규제·투자 내용을 기준으로 고르며 학회·수상·홍보성 기사는 뺍니다. '볼 점'과 '미래물류 한 토막'은 미리 써 둔 일반 안내로 특정 기사의 내용이 아닙니다."), {
      style: { ...txt(11, C.mute), padding: `20px ${PAD}px 28px` },
    });
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t(b.subject)}</title>
<style>@media screen and (max-width:660px){table[width="${WIDTH}"]{width:100% !important}}</style></head>
<body style="${css({ margin: 0, padding: 0, backgroundColor: C.paper, fontFamily: FONT })}">${table(row(table(inner, { width: WIDTH, bgcolor: C.paper, style: { border: `1px solid ${C.line}` } }), { align: "center" }))}</body></html>`;
}

/** HTML 을 못 보는 메일 앱용 글자 버전 */
export function renderBriefText(b: WeeklyBrief): string {
  const theme = THEMES[b.theme.key];
  const parts: Record<SectionKey, string[]> = {
    issues: b.issues.length ? ["", "[새로 떠오른 이슈]", ...b.issues.flatMap((i) => [`· ${i.label}: 지난주 ${i.now}건 (앞 ${b.priorWeeks}주 평균 ${i.avg}건)`, ...i.articles.map((a) => `   ${a.title} (${a.source}) ${a.link}`)])] : [],
    picks: b.picks.length ? ["", `[${theme.picksTitle}]`, ...b.picks.flatMap((p, i) => [`${i + 1}. ${p.title} (${p.source}, ${kst(p.publishedAt)})`, ...(p.summary ? [`   ${p.summary}`] : []), ...(p.point ? [`   볼 점: ${p.point}`] : []), `   ${p.link}`])] : [],
    changes: ["", "[무엇이 달라지고 있나]", ...b.changes.map((s) => `· ${stripRich(s)}`)],
    future: b.future ? ["", `[미래물류 한 토막: ${b.future.name}]`, b.future.note.what, b.future.note.next] : [],
    questions: b.questions.length ? ["", "[함께 생각해 볼 질문]", ...b.questions.map((s, i) => `${i + 1}. ${s}`)] : [],
  };
  const out = [
    `월요일 물류 브리핑 (${md(b.from)} ~ ${md(b.to)}, 기사 ${b.total}건)`, "",
    ...(b.first ? [INTRO.title, "", ...INTRO.hello(b.total, b.outlets).map(stripRich), "", `[${INTRO.worksTitle}]`, ...INTRO.works.map(([h, d], i) => `${i + 1}. ${h}: ${d}`), "", `[${INTRO.readTitle}]`, ...INTRO.read.map((s) => `· ${stripRich(s)}`), "", INTRO.promise, "", INTRO.bridge] : [b.opener]),
    ...(b.story
      ? ["", `[올해의 이야기: ${YEAR_STORY.title}]`, `${b.story.chapter.index}장 ${b.story.chapter.title} (${b.story.chapter.week}/${b.story.chapter.weeks}주차): ${b.story.chapter.question}`, ...b.story.lines.map(stripRich),
          ...b.story.articles.map((a) => `· ${a.title} (${a.source}) ${a.link}`),
          ...(b.story.upcoming.length ? [`다가오는 일정: ${b.story.upcoming.map((u) => `${u.name} ${u.when}${u.tentative ? "(확정 전)" : ""}`).join(", ")}`] : []),
          ...(b.story.roadmap.length ? ["", "[한 해를 이렇게 따라갑니다]", ...b.story.roadmap.map((r, i) => `${i + 1}장 ${r.title} (${r.when}): ${r.about}`)] : []),
          ...(b.story.recap ? ["", `[${b.story.recap.title}]`, ...b.story.recap.lines.map((x) => `· ${stripRich(x)}`)] : [])]
      : []),
    ...(b.focus ? ["", `[이번 주 초점: ${theme.label}]`, stripRich(b.focus)] : []),
    "", "[1분 보고]", ...b.headlines.map((s) => `· ${stripRich(s)}`), ...theme.order.flatMap((k) => parts[k]),
  ];
  return [...out, "", b.closer, `— ${ASSISTANT.name} 드림`].join("\n");
}
