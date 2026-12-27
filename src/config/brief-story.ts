/**
 * 브리핑의 큰 줄기. 한 해를 장(章)으로 나누고, 매주 소식을 그 장의 질문에 이어 붙인다.
 *
 *   올해의 이야기(YEAR_STORY) → 장(CHAPTERS, 몇 주씩) → 이번 주 초점(brief-themes.ts, 기사로 결정) → 기사
 *
 * - 박람회·명절(EVENTS)은 날짜에 맞춰 "곧 열림 → 이번 주 → 끝난 뒤 → 6주 뒤 되짚기" 로 저절로 바뀐다.
 * - 회차(MILESTONES)는 지난 브리핑을 돌아보는 회다. 숫자는 모두 코드가 센다.
 * - 여기 글에는 전망·수치·회사 이야기를 단정해서 쓰지 않는다 (무엇을 볼지만 적는다).
 * - 날짜는 주최 측 발표로 확인한 것만 넣고 출처를 적는다. 주최 측 발표를 못 찾았으면 tentative: true (메일에 "확정 전 일정" 표시, 열렸다고 단정하지 않음).
 * - 해마다 12월에 다음 해 장과 일정을 이어서 적는다. 비어 있으면 큰 줄기 없이 평소 형식으로 나간다.
 */
import type { ThemeKey } from "./brief-themes";

export const YEAR_STORY = {
  title: "전시장의 기술이 현장의 일이 되기까지",
  hello: "2027년 브리핑은 하나의 큰 이야기를 따라갑니다. 전시장에서 본 기술이 물류센터의 일이 되기까지, 박람회와 성수기, 계약의 흐름에 맞춰 매주 소식을 이어 붙이겠습니다.",
};

export interface Chapter {
  /** 시작 월요일. 다음 장이 시작하기 전까지 이어진다 */
  from: string;
  /** 메일 제목·그림에 쓰는 짧은 이름 */
  title: string;
  /** 첫 호 안내표에 쓰는 한 줄 */
  about: string;
  /** 이 장에서 매주 되묻는 질문 */
  question: string;
  /** 장을 여는 글 */
  story: string;
  /** 이 이야기에 속하는 기사 (물류 현장 기사일 때만) */
  re: RegExp;
  techs?: string[];
  /** 점수가 비슷하면 앞세우는 초점 */
  lean: ThemeKey[];
}

export const CHAPTERS: Chapter[] = [
  {
    from: "2026-12-28", title: "새해의 신호", about: "CES에서 시작하는 한 해", question: "올해 전시장에 나온 기술 가운데 물류센터까지 올 것은 무엇일까요?",
    story: "1월의 CES는 그해 기술 화제가 처음 모이는 자리입니다. 여기서 주목받은 기술이 봄 물류 박람회를 거쳐 현장까지 오는지, 한 해 동안 이어서 살펴보겠습니다.",
    re: /\bCES\b|humanoid|physical\s+ai/i, techs: ["휴머노이드", "피지컬 AI"], lean: ["tech", "adopt"],
  },
  {
    from: "2027-01-25", title: "설 물량", about: "물량이 몰릴 때의 현장", question: "물량이 몰릴 때 사람과 설비 가운데 무엇이 먼저 한계에 닿을까요?",
    story: "전시장에서 현장으로 시선을 옮깁니다. 설 전후는 센터의 준비 상태가 그대로 드러나는 시기입니다. 새 기술보다 물량, 인력, 납기 이야기를 앞에 두겠습니다.",
    re: /설\s*(?:연휴|명절|특수|선물|성수기|대목)|명절|성수기|물동량|택배\s*물량|인력난|배송\s*(?:지연|차질)|peak\s+season/i, techs: ["콜드체인", "라스트마일"], lean: ["risk", "deal"],
  },
  {
    from: "2027-02-22", title: "유럽 창고의 답", about: "LogiMAT, 보관·분류", question: "설비를 더 놓는 것과 있는 설비를 잘 쓰는 것, 어느 쪽이 먼저일까요?",
    story: "3월에는 유럽의 창고 자동화 박람회 LogiMAT이 열립니다. 화제성 기술보다 보관, 분류, 운영 소프트웨어처럼 센터에서 매일 쓰는 설비를 중심으로 보겠습니다.",
    re: /LogiMAT|intralogistic|인트라로지스틱스|자동창고|warehouse\s+automation/i, techs: ["AS/RS", "셔틀 시스템", "소터", "WMS/WES", "Goods-to-Person"], lean: ["adopt", "tech"],
  },
  {
    from: "2027-03-29", title: "봄 박람회 시즌", about: "ProMat·KOREA MAT", question: "공급사들이 말하는 성과 가운데 우리 센터에서도 통할 것은 무엇일까요?",
    story: "4월에는 하노버, 시카고, 고양, 뮌헨에서 산업·물류 박람회가 잇따라 열립니다. 1월에 CES에서 본 기술이 물류 설비로 어떻게 나오는지 견주어 볼 차례입니다.",
    re: /ProMat|KOREA\s*MAT|국제물류산업대전|Hannover\s+Messe|하노버\s*(?:메세|산업)|transport\s+logistic|물류\s*(?:박람회|전시회)|material\s+handling/i, techs: ["AMR", "자율주행 지게차", "피스피킹", "팔레타이징", "휴머노이드"], lean: ["tech", "adopt", "peer"],
  },
  {
    from: "2027-05-10", title: "실증의 계절", about: "본 것을 시험해 보는 시기", question: "시범 운영을 본 도입으로 바꾸는 기준은 무엇일까요?",
    story: "봄 박람회에서 본 것을 시험할 차례입니다. 공개 소식보다 시범 운영과 본 도입 소식을 앞에 두고, 무엇이 도입을 결정하게 했는지 살펴보겠습니다.",
    re: /시범\s*(?:운영|도입|사업)|실증|파일럿|상용화|\bpilot\b|디지털\s*유통\s*[·・]?\s*물류대전|로보테크쇼|automatica/i, techs: ["RaaS", "디지털 트윈"], lean: ["adopt", "risk"],
  },
  {
    from: "2027-07-05", title: "비용과 사람", about: "최저임금, 하반기 계약", question: "오르는 비용을 계약과 운영 가운데 어디에서 풀 수 있을까요?",
    story: "여름은 비용과 사람의 계절입니다. 최저임금 결정과 더위 속 작업 환경처럼 센터 운영비와 계약 조건에 닿는 소식을 앞에 두겠습니다.",
    re: /최저임금|인건비|폭염|온열|노조|노동|운임|영업이익|상반기\s*실적|2분기|재계약|labor\s+cost/i, techs: ["AGV", "AMR"], lean: ["rule", "deal"],
  },
  {
    from: "2027-08-30", title: "추석 물량", about: "설에 본 문제 재확인", question: "설에 드러난 한계가 추석에는 달라졌을까요?",
    story: "두 번째 성수기입니다. 설 물량 때와 같은 눈으로 현장을 다시 보면서, 그 사이 도입된 기술이 실제로 도움이 되는지 확인해 보겠습니다.",
    re: /추석|명절|성수기|물동량|택배\s*물량|인력난|배송\s*(?:지연|차질)|peak\s+season/i, techs: ["콜드체인", "라스트마일"], lean: ["risk", "adopt"],
  },
  {
    from: "2027-10-04", title: "아시아의 속도", about: "CeMAT ASIA·로보월드", question: "아시아 공급사를 어디까지 검토 대상에 올릴 수 있을까요?",
    story: "가을에는 상하이와 고양에서 물류·로봇 전시가 이어집니다. 가격과 납기, 국내 유지보수까지 함께 놓고 아시아 공급사를 살펴보겠습니다.",
    re: /CeMAT|로보월드|ROBOTWORLD|중국\s*(?:로봇|물류)|chinese\s+robot|Geek\+|긱플러스|Hikrobot|하이크로봇|Quicktron/i, techs: ["AMR", "피스피킹", "휴머노이드"], lean: ["tech", "deal"],
  },
  {
    from: "2027-11-15", title: "연말 물량과 계약", about: "내년 계약 준비", question: "내년 계약에는 무엇을 담아야 할까요?",
    story: "연말 물량과 내년 계약 준비가 겹치는 시기입니다. 한 해 동안 본 기술과 비용 이야기를 제안과 계약의 언어로 옮겨 보겠습니다.",
    re: /블랙\s*프라이데이|연말|광군제|재계약|입찰|수주|계약|black\s+friday|peak\s+season|holiday\s+season/i, lean: ["deal", "peer"],
  },
  {
    from: "2027-12-13", title: "한 해 결산", about: "현장에 남은 것", question: "올해 전시장에서 본 것 가운데 무엇이 현장에 남았을까요?",
    story: "1월에 던진 질문으로 돌아왔습니다. CES에서 시작한 이야기가 한 해를 지나 어디까지 왔는지 정리하고, 내년에 이어서 볼 것을 골라 보겠습니다.",
    re: /결산|내년|전망|2028|outlook|year\s+in\s+review/i, techs: ["휴머노이드", "피지컬 AI"], lean: ["adopt", "deal"],
  },
];
/** 마지막 장이 끝난 다음 월요일 */
export const STORY_END = "2027-12-27";

export interface StoryEvent {
  name: string;
  /** 메일 제목용 */
  short: string;
  kind: "fair" | "season";
  start: string;
  end: string;
  place?: string;
  /** 주최 측 발표를 찾지 못한 날짜 */
  tentative?: boolean;
  source: string;
  /** 무엇을 볼지. 이 행사를 처음 이야기하는 회에 한 번 나온다 */
  look: string;
  /** 끝난 뒤 무엇을 확인할지 */
  after: string;
  /** 이 행사를 직접 다룬 기사 */
  re?: RegExp;
  /** 6주 뒤 실증·도입 기사가 늘었는지 되짚을 기술 */
  techs?: string[];
}

/** 시작일 순서 */
export const EVENTS: StoryEvent[] = [
  { name: "CES 2027", short: "CES", kind: "fair", start: "2027-01-06", end: "2027-01-09", place: "라스베이거스", source: "https://www.ces.tech/about-ces/about-ces/", re: /\bCES\b/, techs: ["휴머노이드", "피지컬 AI"],
    look: "시연 영상보다 작업 조건과 도입 고객이 함께 공개되는지를 눈여겨보겠습니다.", after: "발표 가운데 물류 현장 적용 계획이 붙은 것을 골라 볼 때입니다." },
  { name: "설 연휴", short: "설 연휴", kind: "season", start: "2027-02-06", end: "2027-02-09", source: "음력 1월 1일(2027-02-07) 계산, 관공서 공휴일 규정", re: /설\s*(?:연휴|명절|특수|선물|대목)/,
    look: "늘어나는 물량에 사람과 설비를 어떻게 준비하는지 보겠습니다.", after: "연휴 전후의 지연과 반품 소식을 이어서 보겠습니다." },
  { name: "Manifest Vegas 2027", short: "Manifest", kind: "fair", start: "2027-02-08", end: "2027-02-10", place: "라스베이거스", source: "https://manife.st", re: /\bManifest\b(?=.*(?:Vegas|supply|logistics|2027))/i,
    look: "공급망 기술에 어떤 투자자와 화주가 모이는지 보겠습니다.", after: "투자 발표가 실제 화주 계약으로 이어지는지 지켜보겠습니다." },
  { name: "LogiMAT 2027", short: "LogiMAT", kind: "fair", start: "2027-03-16", end: "2027-03-18", place: "슈투트가르트", source: "https://www.logimat-messe.de/en", re: /LogiMAT/i, techs: ["AS/RS", "셔틀 시스템", "WMS/WES"],
    look: "보관·분류 설비와 운영 소프트웨어가 얼마나 가까워졌는지 보겠습니다.", after: "신제품보다 납품 사례가 있는 설비를 먼저 추려 볼 때입니다." },
  { name: "Hannover Messe 2027", short: "Hannover Messe", kind: "fair", start: "2027-04-05", end: "2027-04-08", place: "하노버", source: "https://www.hannovermesse.de/en/for-visitors/opening-hours/", re: /Hannover\s+Messe|하노버\s*(?:메세|산업박람회)/i,
    look: "공장용 AI와 로봇이 창고로 넘어올 만한 지점을 보겠습니다.", after: "제조 현장의 적용 사례 중 센터 작업과 닮은 것을 찾아보겠습니다." },
  { name: "ProMat 2027", short: "ProMat", kind: "fair", start: "2027-04-19", end: "2027-04-21", place: "시카고", source: "https://www.mhisolutionsmag.com/index.php/2025/09/18/dates-set-for-promat-2027/", re: /ProMat/i, techs: ["AMR", "피스피킹", "팔레타이징", "휴머노이드"],
    look: "CES에서 본 기술이 물류 설비로 나왔는지 견주어 보겠습니다.", after: "처리량과 투자 회수 기간을 밝힌 발표를 먼저 추려 볼 때입니다." },
  { name: "KOREA MAT 2027", short: "KOREA MAT", kind: "fair", start: "2027-04-20", end: "2027-04-23", place: "고양 킨텍스", source: "https://koreamat.org/kor/mat/koreamat_outline.asp", re: /KOREA\s*MAT|국제물류산업대전/i, techs: ["AMR", "자율주행 지게차", "AS/RS"],
    look: "국내에서 바로 상담할 수 있는 공급사를 직접 비교해 볼 기회입니다.", after: "상담한 공급사 가운데 국내 유지보수 조직이 있는 곳부터 정리해 볼 때입니다." },
  { name: "transport logistic 2027", short: "transport logistic", kind: "fair", start: "2027-04-26", end: "2027-04-29", place: "뮌헨", source: "https://messe-muenchen.de/en/events/transport-logistic-2027.html", re: /transport\s+logistic\b/i,
    look: "운송과 포워딩 쪽 흐름을 함께 보면서 창고 안팎을 이어 보겠습니다.", after: "봄 박람회에서 본 것 가운데 시험해 볼 것을 추려 볼 때입니다." },
  { name: "디지털 유통·물류대전·로보테크쇼", short: "디지털 유통·물류대전", kind: "fair", start: "2027-06-02", end: "2027-06-04", place: "서울 코엑스", source: "https://www.coex.co.kr/en/exhibitions/stk-2027_retaillogis-tech-show_robot-tech-show/", re: /디지털\s*유통\s*[·・]?\s*물류\s*대전|로보테크쇼|스마트테크\s*코리아/, techs: ["피지컬 AI", "휴머노이드", "WMS/WES"],
    look: "유통사와 화주가 어떤 기술을 찾는지 보겠습니다.", after: "국내 고객사가 관심을 보인 기술을 제안 주제로 정리해 볼 때입니다." },
  { name: "automatica 2027", short: "automatica", kind: "fair", start: "2027-06-22", end: "2027-06-25", place: "뮌헨", source: "https://messe-muenchen.de/en/events/automatica-2027.html", re: /\bautomatica\b/i, techs: ["피스피킹", "팔레타이징", "휴머노이드"],
    look: "로봇 팔과 집기 기술이 비정형 상품을 얼마나 다루는지 보겠습니다.", after: "취급 상품과 성공률을 함께 밝힌 사례를 추려 보겠습니다." },
  { name: "내년도 최저임금 고시 시한", short: "최저임금 고시", kind: "season", start: "2027-08-05", end: "2027-08-05", source: "최저임금법 제8조(매년 8월 5일까지 결정)", re: /최저임금/,
    look: "인상 폭이 도급 단가와 계약 조건에 어떻게 반영되는지 미리 볼 때입니다.", after: "확정된 금액을 기준으로 내년 운영비를 다시 계산해 볼 때입니다." },
  { name: "세계로봇대회(WRC) 2027", short: "WRC", kind: "fair", start: "2027-08-18", end: "2027-08-22", place: "베이징", tentative: true, source: "https://eu.36kr.com/en/p/3952887367646337", re: /World\s+Robot\s+Conference|세계\s*로봇\s*(?:대회|콘퍼런스|컨퍼런스)|\bWRC\b/i, techs: ["휴머노이드", "피지컬 AI"],
    look: "중국 로봇 기업의 가격과 양산 계획을 보겠습니다.", after: "가을 CeMAT ASIA에서 다시 확인할 공급사를 골라 두겠습니다." },
  { name: "추석 연휴", short: "추석 연휴", kind: "season", start: "2027-09-14", end: "2027-09-16", source: "음력 8월 15일(2027-09-15) 계산, 관공서 공휴일 규정", re: /추석/,
    look: "설 물량 때 드러난 문제가 되풀이되는지 보겠습니다.", after: "설과 추석을 나란히 놓고 달라진 점을 정리해 볼 때입니다." },
  { name: "CeMAT ASIA 2027", short: "CeMAT ASIA", kind: "fair", start: "2027-10-27", end: "2027-10-30", place: "상하이", tentative: true, source: "https://www.sohu.com/a/1118798708_668243 (모집 공고). 공식 사이트 cemat-asia.com 에서 재확인 필요", re: /CeMAT/i, techs: ["AMR", "AS/RS", "셔틀 시스템", "소터"],
    look: "가격뿐 아니라 해외 납품 실적과 유지보수 방식을 함께 보겠습니다.", after: "국내에 지사나 협력사가 있는 공급사부터 추려 볼 때입니다." },
  { name: "2027 로보월드", short: "로보월드", kind: "fair", start: "2027-11-03", end: "2027-11-06", place: "고양 킨텍스", source: "https://robotworld.or.kr/exhibition/introduction.php", re: /로보월드|ROBOTWORLD/i, techs: ["휴머노이드", "AMR"],
    look: "국내 로봇 기업이 물류 현장에서 쌓은 실적을 보겠습니다.", after: "올해 봄에 본 기술과 견주어 달라진 점을 정리해 볼 때입니다." },
  { name: "블랙프라이데이", short: "블랙프라이데이", kind: "season", start: "2027-11-26", end: "2027-11-26", source: "11월 넷째 목요일 다음 날 계산", re: /블랙\s*프라이데이|black\s+friday/i,
    look: "해외 이커머스 물량이 센터와 항공 운임에 미치는 영향을 보겠습니다.", after: "늘어난 물량을 사람과 설비 가운데 무엇으로 감당했는지 보겠습니다." },
  { name: "iREX 2027", short: "iREX", kind: "fair", start: "2027-12-01", end: "2027-12-04", place: "도쿄", source: "https://ifr.org/event/irex-2027", re: /\biREX\b|국제로봇전/i, techs: ["피스피킹", "팔레타이징", "휴머노이드"],
    look: "일본 로봇 기업의 물류 작업 적용 범위를 보겠습니다.", after: "올해 마지막 전시에서 본 것을 내년 검토 목록에 옮겨 둘 때입니다." },
];

/** 행사 시작 며칠 전부터 이야기할지 */
export const EVENT_LEAD_DAYS = 21;
/** 행사가 끝난 지 몇 주 뒤에 되짚을지 */
export const FOLLOW_WEEKS = 6;

/** 지난 회차를 돌아보는 회. label 은 메일 제목에도 들어간다 */
export const MILESTONES: Record<number, { label: string; lead: string }> = {
  5: { label: "한 달 돌아보기", lead: "다섯 번째 브리핑입니다. 지난 네 번을 묶어 돌아봅니다." },
  10: { label: "열 번째 브리핑", lead: "열 번째 브리핑입니다. 그동안의 이야기를 한 번 정리합니다." },
  26: { label: "반년 돌아보기", lead: "스물여섯 번째 브리핑, 반년이 지났습니다." },
  52: { label: "한 해 돌아보기", lead: "쉰두 번째 브리핑입니다. 한 해 동안 모은 소식을 돌아봅니다." },
};

/** 장의 질문을 이번 주 초점으로 잇는 말 */
export const BRIDGE: Record<ThemeKey, string> = {
  peer: "**동종사의 움직임**", risk: "**멈추거나 늦어진 사례**", adopt: "**실제 도입 사례**", deal: "**수주와 비용 소식**", rule: "**규제와 노무 소식**", tech: "**관심이 옮겨 간 기술**", issue: "**새로 떠오른 이슈**", general: "한 주의 주요 소식",
};

/** 장·행사에 맞는 기사에 더하는 점수, 초점이 비슷할 때 장에 맞는 쪽에 주는 배율 */
export const STORY_BOOST = 1;
export const STORY_LEAN = 1.15;
