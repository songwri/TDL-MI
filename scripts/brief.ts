/**
 * 월요일 티아 브리핑 만들기:  npm run brief
 * 지난주(월~일) 기사로 브리핑을 써서 시트 Weekly_Briefs 탭에 저장한다. 메일은 apps-script/Jarvis.gs 가 월요일 7시 30분에 보낸다.
 * 시트를 쓰지 않는 내 PC 모드에서는 data/brief/<날짜>.html 로만 저장한다 (미리보기용).
 * GitHub Actions 로그는 공개되므로 기사 내용은 출력하지 않는다.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { FIRST_ISSUE } from "@/config/jarvis";
import { chapterAt } from "@/lib/brief/story";
import { computeBrief, brief2 } from "@/lib/brief/compute";
import { renderBriefHtml, renderBriefText } from "@/lib/brief/render";
import { themeOfSubject } from "@/lib/brief/theme";
import { briefImages } from "@/lib/brief/charts";
import { svgToPng } from "@/lib/charts/png";
import { config, sheetsEnabled, storeMode } from "@/lib/config";
import { getAllArticles } from "@/lib/store";
import * as sheets from "@/lib/store/sheets";
import { translateTitles } from "@/lib/translate";
import { weekStart } from "@/lib/insights/compute";

async function main() {
  const online = storeMode() === "sheets" && sheetsEnabled();
  if (storeMode() === "sheets" && !online) throw new Error("시트 연결 설정(SHEETS_WEBAPP_URL, SHEETS_WEBAPP_TOKEN)이 없습니다.");
  // BRIEF_NEXT=1: 다음 월요일 메일을 미리 만들어 본다. 월요일 새벽 정기 실행이 완성된 한 주로 같은 줄을 고쳐 쓴다
  const now = new Date(Date.now() + (process.env.BRIEF_NEXT === "1" ? 7 * 86400_000 : 0));
  const thisKey = weekStart(now.toISOString());
  // 최근 5주에 해설한 주제는 건너뛴다. 같은 주를 다시 만들 때는 그 주의 주제를 빼고 본다 (다시 돌려도 결과가 같게)
  // 첫 호 이전 줄은 시험용이라 이어 붙이지 않는다
  const past = online ? (await sheets.listBriefTopics()).filter((t) => t.key >= FIRST_ISSUE && t.key < thisKey).sort((x, y) => x.key.localeCompare(y.key)) : [];
  const recentTopics = past.slice(-5).map((t) => t.topic);
  const recentThemes = past.slice(-2).map((t) => themeOfSubject(t.subject));
  const b = computeBrief(await getAllArticles(), { now, recentTopics, recentThemes, history: past.map((t) => ({ key: t.key, theme: themeOfSubject(t.subject) })) });

  // 해외 기사 요약은 시트 스크립트의 구글 번역으로 옮긴다. 실패하면 원문 그대로
  const en = b.picks.filter((p) => p.summary && !/[가-힣]/.test(p.summary));
  if (online && en.length) {
    try {
      const ko = await translateTitles(en.map((p) => p.summary));
      en.forEach((p, i) => { if (ko[i]) p.summary = brief2(ko[i]!); });
    } catch (e) {
      console.warn(`요약 번역 실패(원문으로 보냄): ${(e as Error).message}`);
    }
  }
  const images = Object.fromEntries(briefImages(b).map((c) => [c.id, svgToPng(c.svg).toString("base64")]));
  // 메일은 첨부 이미지(cid:), 내 PC 미리보기는 이미지를 파일 안에 넣는다
  const html = renderBriefHtml(b, online ? undefined : (id) => `data:image/png;base64,${images[id]}`), text = renderBriefText(b);
  if (online) await sheets.upsertBriefRow({ key: b.key, subject: b.subject, topic: b.future?.name ?? "", createdAt: new Date().toISOString(), text, html, images });
  else {
    const dir = path.join(config.dataDir, "brief");
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, `${b.key}.html`), html, "utf8");
  }
  console.log(`브리핑 저장: ${b.key} ${b.first ? " · 첫 호 소개 포함" : ""}${b.story ? ` · ${b.story.no}회 ${b.story.chapter.index}장(${b.story.chapter.week}/${b.story.chapter.weeks}주차)` : ""} · 초점 ${b.theme.key} · 지난주 기사 ${b.total}건 · 주요 기사 ${b.picks.length}건 · 다이어그램 ${Object.keys(images).length}개 · 새 이슈 ${b.issues.length}개 · 동종사 ${b.picks.filter((p) => p.peers.length).length}건 · 주요 기사에서 뺀 기사 ${JSON.stringify(b.skipped)}`);
  // 큰 줄기가 끝나 가면 미리 알린다 (src/config/brief-story.ts 에 다음 해 장과 일정을 이어 적는다)
  if (!chapterAt(new Date(Date.parse(b.key) + 42 * 86400_000).toISOString().slice(0, 10))) console.warn("::warning::올해의 이야기가 6주 안에 끝납니다. src/config/brief-story.ts 에 다음 해 장과 일정을 추가해 주세요.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
