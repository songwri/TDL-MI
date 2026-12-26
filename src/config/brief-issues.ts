/**
 * "새로 떠오른 이슈" 자동 감지 기준 (src/lib/brief/issues.ts). 정해 둔 초점·기술 목록에 없는 화제를 찾는다.
 * 제목·요약의 낱말과 두 낱말 묶음이 앞 4주보다 갑자기 늘었는지 센다. 뜻을 해석하지는 않는다.
 */
export const ISSUE = {
  /** 서로 다른 소식이 최소 몇 건이어야 하나 (낱말 하나짜리는 더 엄격하게) */
  minStories: 3,
  minStoriesSingle: 4,
  /** 제목에 직접 나온 소식 수 */
  minTitles: 2,
  /** 매체 수: 한 매체의 연재·기획은 이슈로 보지 않는다 */
  minOutlets: 2,
  /** 앞 4주 주 평균 대비 배수 (그 주 전체 기사 수 차이를 보정) */
  minRatio: 3,
  /**
   * 우연히 이만큼 나올 가능성의 상한. 그 주에 살펴본 표현 전체에서 헛이슈가 평균 몇 개까지 나와도 되는지를 뜻한다
   * (0.05 = 특별한 일이 없는 주 20번에 1번꼴). 올리면 작은 이슈도 잡지만 헛이슈가 늘어난다
   */
  maxChance: 0.05,
  /** 비교할 앞 주가 이만큼은 있어야 한다 */
  minPriorWeeks: 2,
  max: 3,
  /** 이 정도로 크면 '이번 주 초점' 후보가 된다 */
  focusStories: 4,
} as const;

/** 이슈 이름이 될 수 없는 흔한 낱말 (기사 문투·시기·일반 명사) */
export const ISSUE_STOP = new Set(
  `기자 뉴스 단독 종합 속보 사진 영상 인터뷰 기고 칼럼 특집 기획 전문 대표 회장 사장 부사장 전무 상무 이사 본부장 교수 박사 위원장 장관 관계자 업계 회사 기업 국내 해외 글로벌 세계 한국 전국 지역
  올해 내년 작년 지난해 지난달 이달 다음달 최근 현재 당시 이번 오늘 내일 어제 오전 오후 연말 연초 연내 새해 신년 신년사 상반기 하반기 분기 월요일 화요일 수요일 목요일 금요일 토요일 일요일 성탄절 크리스마스
  위해 통해 따라 따르면 대한 대해 관련 관한 대비 이상 이하 이후 이전 가운데 함께 모든 다양한 새로운 주요 핵심 본격 본격화 추진 강화 확대 개최 진행 참가 참여 선정 발표 공개 출시 도입 구축 운영 제공 지원 개발 적용 활용 기반 분야 부문 사업 시장 산업 서비스 솔루션 시스템 기술 제품 고객 협력 체결 업무협약 전략 계획 목표 성장 혁신 미래 스마트 디지털 자동화 로봇 로보틱스 물류 물류센터 창고 택배 배송 유통 제조 인공지능 예시 기사 내용
  있다 없다 했다 한다 된다 됐다 밝혔다 전했다 말했다 나선다 나섰다 이다 것으로 것이다
  company companies says said year week month today news report logistics robot robots robotics warehouse automation supply chain technology system systems industry global market based using first top how why what when who the and for with from into its their will can more new announces announced launches launch`
    .split(/\s+/),
);
