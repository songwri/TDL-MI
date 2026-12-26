/**
 * 브리핑의 "이번 주 초점". 매주 기사 내용을 보고 코드가 하나를 골라 제목·첫 기사·섹션 순서·그림·질문을 바꾼다.
 * 타이틀과 기본 틀은 그대로 둔다 (받는 사람이 매주 알아보기 쉽게).
 *
 * 고르는 방법 (src/lib/brief/theme.ts): 초점별 상위 기사 3건의 비즈니스 점수 × 앞 4주보다 비중이 늘어난 정도.
 * 지난주·지지난주에 쓴 초점은 점수를 깎아, 비슷한 한 주라면 다른 관점이 앞에 온다. 정말 큰 소식이 이어지면 같은 초점이 다시 나온다.
 */
export type ThemeKey = "peer" | "risk" | "adopt" | "deal" | "rule" | "tech" | "issue" | "general";
export type SectionKey = "issues" | "picks" | "changes" | "future" | "questions";
export type BodyChart = "peer" | "shift" | "mix";

export interface BriefTheme {
  /** 메일 제목에 들어간다. 지난 초점을 이 이름으로 알아보므로 서로 달라야 한다 */
  label: string;
  /** 왜 이 관점으로 보는지 (수치는 코드가 앞에 붙인다) */
  lens: string;
  picksTitle: string;
  order: SectionKey[];
  /** '무엇이 달라지고 있나' 에 싣는 그림 순서 */
  charts: BodyChart[];
  question?: string;
}

export const THEMES: Record<ThemeKey, BriefTheme> = {
  peer: {
    label: "동종사 동향", lens: "고객사가 우리와 나란히 놓고 비교할 소식부터 정리했습니다.", picksTitle: "무엇이 중요했나: 동종사 움직임부터",
    order: ["picks", "issues", "changes", "questions", "future"], charts: ["peer", "mix"], question: "동종사가 먼저 움직인 영역 가운데 우리가 따라갈 것과 다르게 갈 것은 무엇일까요?",
  },
  risk: {
    label: "리스크 점검", lens: "우리 센터와 고객사에 미칠 영향을 먼저 점검할 수 있게 정리했습니다.", picksTitle: "무엇이 중요했나: 리스크부터",
    order: ["picks", "issues", "questions", "changes", "future"], charts: ["mix", "shift"], question: "비슷한 문제가 생겼을 때 고객사에 먼저 알리는 절차가 정해져 있을까요?",
  },
  adopt: {
    label: "도입 사례", lens: "실제 현장에서 쓰이기 시작한 기술을 우리 센터 조건과 비교해 볼 수 있게 정리했습니다.", picksTitle: "무엇이 중요했나: 현장 도입부터",
    order: ["picks", "issues", "future", "changes", "questions"], charts: ["shift", "mix"], question: "지난주 도입 사례 중 우리 센터에서 작게 시험해 볼 수 있는 것은 무엇일까요?",
  },
  deal: {
    label: "수주와 비용", lens: "고객, 계약, 비용에 직접 닿는 소식을 앞에 두었습니다.", picksTitle: "무엇이 중요했나: 고객과 비용부터",
    order: ["picks", "issues", "questions", "changes", "future"], charts: ["peer", "shift"], question: "지금 준비 중인 제안이나 재계약에 바로 쓸 수 있는 내용이 있을까요?",
  },
  rule: {
    label: "규제와 노무", lens: "센터 운영 기준과 계약 조건에 영향을 줄 수 있는 소식을 앞에 두었습니다.", picksTitle: "무엇이 중요했나: 규제와 노무부터",
    order: ["picks", "issues", "questions", "changes", "future"], charts: ["mix", "peer"], question: "제도가 바뀌면 늘어나는 비용은 계약상 누가 부담하게 될까요?",
  },
  tech: {
    label: "기술 흐름", lens: "관심이 옮겨 간 기술을 먼저 보고, 관련 기사를 이어서 정리했습니다.", picksTitle: "무엇이 중요했나",
    order: ["changes", "issues", "picks", "future", "questions"], charts: ["shift", "mix"],
  },
  issue: {
    label: "새 이슈", lens: "평소 다루던 주제 밖에서 갑자기 늘어난 소식이라 앞에 두었습니다.", picksTitle: "무엇이 중요했나: 새 이슈부터",
    order: ["issues", "picks", "questions", "changes", "future"], charts: ["mix", "shift"], question: "이 이슈가 길어진다면 우리 고객사의 물량, 납기, 비용 중 무엇이 먼저 흔들릴까요?",
  },
  general: {
    label: "한 주 정리", lens: "", picksTitle: "무엇이 중요했나",
    order: ["picks", "issues", "changes", "future", "questions"], charts: ["shift", "mix"],
  },
};

/** 최근에 쓴 초점의 점수 배율: [지난주, 지지난주] */
export const REPEAT_WEIGHT = [0.7, 0.85] as const;
/** 규제·노무 기사는 기술·동종사 점수를 받지 못하고, 새 이슈는 정해 둔 항목 밖이라 낮게 나오므로 초점을 고를 때 보정한다 */
export const THEME_WEIGHT: Partial<Record<ThemeKey, number>> = { rule: 1.4, issue: 1.3 };
/** 초점이 되려면 해당 기사가 최소 이만큼 있어야 한다 */
export const THEME_MIN = 2;
/** 초점에 맞는 기사에 더하는 점수 */
export const THEME_BOOST = 2;
/** 주요 기사 5건 중 동종사 소식 상한 (초점이 동종사일 때 / 아닐 때) */
export const PEER_CAP = { focus: 3, normal: 2 } as const;
