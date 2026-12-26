/**
 * 월요일 브리핑 "주요 기사" 선정 원칙. 계약물류 회사의 비즈니스 판단에 쓸모 있는 순서로 고른다.
 *
 *  1) 뺀다: 학회·강연, 수상, 사회공헌, 주가, 물류와 무관한 국방 기사 (NOISE)
 *  2) 점수를 더한다 (WEIGHT·ANGLES): 동종사, 실제 도입 단계, 수주·비용·규제·투자 같은 사업 내용, 우리 업무와 가까운 기술
 *  3) 서로 다른 매체가 함께 다룬 소식만 "많이 보도됨"으로 친다 (한 매체의 연재는 치지 않음)
 *  4) 기준 점수(MIN_SCORE)에 못 미치면 5건을 억지로 채우지 않는다
 *
 * 여기 값만 고치면 다음 브리핑부터 바뀐다. 기사 건수·다이어그램 집계에는 영향을 주지 않는다.
 */

/** 제목이 이 표현이면 주요 기사에서 뺀다 */
export const NOISE: { key: string; re: RegExp; unless?: RegExp }[] = [
  { key: "학회·강연", re: /학회|학술|초청\s*강연|기조\s*강연|심포지[엄움]|논문|경진대회|공모전|해커톤|symposium|webinar/i },
  { key: "수상·인증 홍보", re: /수상(?!한|운송|교통|물류|택시|태양|레저)|우수상|표창|시상식|어워[드즈]|wins?\s+.*\baward\b|award\s+winner/i },
  { key: "사회공헌", re: /기부|봉사|후원|성금|장학금|사회공헌|이웃\s*돕기|연탄|김장/ },
  { key: "주가", re: /(?<![가-힣])주가|특징주|테마주|상한가|목표가|급등주/ },
  // 군수·국방 "물류" 시장은 물류회사의 사업 기회일 수 있어 남긴다
  { key: "국방", re: /국방|방산|(?<![가-힣])(?:해군|육군|공군|군용)|전투|무기|\bmilitary\b|\bwarfare\b|\bdefen[cs]e\b/i, unless: /물류|군수|logistics|supply\s*chain/i },
];

/** 뺄 정도는 아니지만 뒤로 미룬다 */
export const SOFT = /세미나|포럼|컨퍼런스|콘퍼런스|간담회|박람회|업무\s*협약|\bMOU\b|기고|칼럼|기자수첩|인터뷰|관전\s*포인트|프리뷰|총정리/i;

export type AngleKey = "deal" | "cost" | "rule" | "invest";
/** 사업 내용: 제목에 있으면 title 점, 요약에만 있으면 1점. 공급사 투자 소식은 수주·비용보다 낮게 본다 */
export const ANGLES: { key: AngleKey; label: string; title: number; re: RegExp }[] = [
  { key: "deal", label: "수주·고객", title: 2, re: /수주|계약|입찰|화주|고객사|위탁|\b3pl\b|contract|tender|customer/i },
  { key: "cost", label: "비용·생산성", title: 2, re: /비용|절감|인건비|생산성|처리량|효율|운임|수익성|영업이익|원가|\bcosts?\b|savings|productivity|throughput|freight\s+rate/i },
  { key: "rule", label: "규제·노무", title: 2, re: /규제|법안|개정안|시행령|안전보건|중대재해|관세|최저임금|노조|노동자|파업|regulat|tariff|\bunion\b|\bstrike\b/i },
  { key: "invest", label: "투자·시장", title: 1, re: /투자|(?<![가-힣])인수|합병|매각|증설|시장\s*(?:규모|전망|성장)|성장률|성장\s*기회|acqui|invest|raises|funding|market\s+(?:size|growth)/i },
];

/** 물류 현장 이야기인지 */
export const FIELD = /물류|창고|풀필먼트|택배|배송|화물|항만|해운|항공화물|컨테이너|터미널|상하차|출고|입고|피킹|화주|warehous|fulfil|distribution\s+cent|logistics|supply\s*chain|\b3pl\b|freight|shipping|\bports?\b/i;

export const WEIGHT = {
  /** 동종사가 기사의 주인공 */
  peer: 4,
  /** 동종사의 수주·고객 소식(제목 기준): 우리 고객과 바로 겹칠 수 있어 가장 앞에 둔다 */
  peerDeal: 3,
  /** 단계: 실제 돈과 현장이 움직인 소식일수록 높다 */
  signal: { adopt: 3, doubt: 2.5, pilot: 2, invest: 2, launch: 0.5, none: 0 },
  /** 본문에만 스친 기술 (제목·요약에 있으면 CL_RELEVANCE 1~3점) */
  bodyOnlyTech: 0.5,
  /** 사업 내용 합계 상한 */
  angleMax: 5,
  field: 1,
  rising: 0.5,
  /** 새로 떠오른 이슈에 속한 기사 */
  issue: 2,
  /** 다른 매체 1곳당, 최대 2점 */
  outlet: 1,
  outletMax: 2,
  soft: -2.5,
} as const;

export const MIN_SCORE = 3;

/** 기사별 "볼 점": 우리 업무에서 확인할 것. 한 메일에서 같은 문장을 두 번 쓰지 않는다. 추적 기술 기사는 기술별 질문(jarvis.ts 의 ask)을 먼저 쓴다 */
export const POINTS: Record<"self" | "peerRisk" | "peer" | "risk" | "adopt" | AngleKey | "pilot" | "launch", string> = {
  self: "우리 회사 관련 보도입니다. 고객사가 물어볼 수 있으니 내용을 함께 알아 두면 좋겠습니다.",
  peerRisk: "같은 문제가 우리 센터에도 생길 수 있는지, 고객사가 대안을 찾고 있는지 살펴볼 소식입니다.",
  peer: "고객사가 우리와 비교할 수 있는 소식입니다. 대상 고객과 적용 범위를 확인해 볼 만합니다.",
  risk: "원인이 기술인지 운영인지 구분해 보면 우리 도입 검토에 참고가 됩니다.",
  adopt: "어떤 작업에 어느 규모로 적용했는지 우리 센터 조건과 비교해 볼 사례입니다.",
  deal: "제안서나 고객사 대화에 연결할 수 있는 내용인지 확인해 볼 만합니다.",
  cost: "효과를 잰 기준과 전제 조건이 우리 운영과 같은지 먼저 확인할 내용입니다.",
  rule: "센터 운영 기준과 계약 조건에 영향이 있는지 확인할 내용입니다.",
  invest: "자금이 몰리는 분야는 공급사 선택지와 가격 조건이 바뀔 수 있어 지켜볼 만합니다.",
  pilot: "시범 운영의 성공 기준과 본 도입 여부를 이어서 확인할 소식입니다.",
  launch: "공개 단계의 소식입니다. 현장 가동 실적이 나온 뒤에 검토해도 늦지 않습니다.",
};
