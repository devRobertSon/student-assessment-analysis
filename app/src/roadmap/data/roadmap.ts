// src/data/roadmap.ts
export type Grade = '초5' | '초6' | '중1' | '중2' | '중3';
export type Track = '영재학교' | '과학고' | '국제고' | '외고' | '전사고';
export type Subject = '수학' | '과학' | '면접';
export type CourseType =
  | '영재학교입시'
  | '과학고입시'
  | '외고입시'
  | '국제고입시'
  | '고등내신'
  | '과학고내신'
  | '중등선행'
  | '고등선행';
export const COURSE_TYPES: CourseType[] = [
  '영재학교입시',
  '과학고입시',
  '외고입시',
  '국제고입시',
  '고등내신',
  '과학고내신',
  '중등선행',
  '고등선행',
];
export type Weekday = '월' | '화' | '수' | '목' | '금' | '토' | '일';
export type Season = '봄' | '여름' | '가을' | '겨울';

export const GRADES: Grade[] = ['초5', '초6', '중1', '중2', '중3'];
export const TRACKS: Track[] = ['영재학교', '과학고', '국제고', '외고', '전사고'];
export const ACADEMIC_MONTHS: number[] = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2]; // 학사연도 월 순서

export const COLORS = {
  수학: { fill: '#8CC4F2', text: '#0B3D7A' }, // 특화 수학
  과학: { fill: '#F7B267', text: '#5A2E00' }, // 특화 과학
  면접: { fill: '#B4ACF0', text: '#2B2470' },
  교과: { fill: '#CFD9E8', text: '#1F2F4D' }, // (예비) 교과 공통
  교과수학: { fill: '#BFC9F6', text: '#1E2B70' }, // 교과 수학(연보라)
  교과수학기본심화: { fill: '#A9DDD6', text: '#0E4F4A' }, // 수학 기본심화(청록)
  교과수학심화: { fill: '#F2E09E', text: '#5C4A00' }, // 수학 심화(연노랑)
  교과과학: { fill: '#F5B7B1', text: '#7B1E1E' }, // 교과 과학(연한 붉은색)
};

/**
 * 과정이 속한 트랙:
 *  - 목표 학교 하나(영재학교·과학고·…): 그 학교를 고른 학생에게만 보임
 *  - '공통': 교과 과정(수학/과학 레인)
 *  - '전체': 학교와 무관한 특화 과정(심화 수학, 특강 등). 어느 학교를 골라도 '추가 과목'에 나와 끌어다 쓸 수 있음
 */
export type CourseTrack = Track | '공통' | '전체';
/** 이 과정이 목표 학교 track 의 로드맵·시간표에 들어갈 수 있는가(교과 '공통'은 제외) */
export const forTrack = (c: { track: CourseTrack }, track: Track) => c.track === track || c.track === '전체';

/** 과정의 표시 색: 교과(공통) 수학은 레인별 색, 교과 과학은 교과 과학 색, 그 외는 과목 색 */
export function courseColor(c: { track: CourseTrack; subject: Subject; lane?: MathLane }) {
  if (c.track === '공통') {
    if (c.subject === '수학') {
      const lane = c.lane ?? '교과';
      return lane === '기본심화' ? COLORS.교과수학기본심화 : lane === '심화' ? COLORS.교과수학심화 : COLORS.교과수학;
    }
    return c.subject === '과학' ? COLORS.교과과학 : COLORS.교과;
  }
  return COLORS[c.subject];
}

export function academicMonthIndex(month: number): number {
  return (month + 9) % 12;
} // 3월=0…2월=11
export function gmIndex(grade: Grade, month: number): number {
  // 0..59
  return GRADES.indexOf(grade) * 12 + academicMonthIndex(month);
}
export function monthToSeason(month: number): Season {
  if (month >= 3 && month <= 5) return '봄';
  if (month >= 6 && month <= 8) return '여름';
  if (month >= 9 && month <= 11) return '가을';
  return '겨울';
}

// 월 인덱스(0..59) → 학년/월/라벨
export function gradeOfIndex(idx: number): Grade {
  return GRADES[Math.max(0, Math.min(GRADES.length - 1, Math.floor(idx / 12)))];
}
export function monthOfIndex(idx: number): number {
  return ACADEMIC_MONTHS[((idx % 12) + 12) % 12];
}
export function ymLabel(idx: number): string {
  return `${gradeOfIndex(idx)} ${monthOfIndex(idx)}월`;
}

// ── 0.5월 단위 위치 ──────────────────────────────────────
/** 시작 위치(월 인덱스, 0.5 단위). half=true면 그 달 중순부터 */
export function startPos(ym: YM): number {
  return gmIndex(ym.grade, ym.month) + (ym.half ? 0.5 : 0);
}
/** 종료 위치(배타적, 0.5 단위). half=true면 그 달 중순까지, 아니면 그 달 말까지 */
export function endPos(ym: YM): number {
  return gmIndex(ym.grade, ym.month) + (ym.half ? 0.5 : 1);
}
/** 시작 위치 → YM */
export function posToStartYM(pos: number): YM {
  const i = Math.max(0, Math.min(59, Math.floor(pos)));
  return { grade: gradeOfIndex(i), month: monthOfIndex(i), half: pos - Math.floor(pos) >= 0.5 };
}
/** 종료 위치(배타적) → YM(포함) */
export function posToEndYM(pos: number): YM {
  const frac = pos - Math.floor(pos);
  const i = Math.max(0, Math.min(59, frac >= 0.5 ? Math.floor(pos) : Math.floor(pos) - 1));
  return { grade: gradeOfIndex(i), month: monthOfIndex(i), half: frac >= 0.5 };
}

/** 'YM' 표기: '중2 3월', '중3 10월 중순' */
export const fmtYM = (ym: YM) => `${ym.grade} ${ym.month}월${ym.half ? ' 중순' : ''}`;

/** 과정의 기간(시작~종료) */
export interface CourseRange {
  start: YM;
  end: YM;
}

export interface TimeSlot {
  day: Weekday;
  start: string;
  end: string;
} // 'HH:MM'
export interface YM {
  grade: Grade;
  month: number;
  /** true면 시작은 '그 달 중순부터', 종료는 '그 달 중순까지' (0.5월 단위) */
  half?: boolean;
}

/** 교과 수학 레인: 로드맵 교과 구역의 수학 3줄(교과 / 기본심화 / 심화) */
export type MathLane = '교과' | '기본심화' | '심화';
export const MATH_LANES: MathLane[] = ['교과', '기본심화', '심화'];
export const MATH_LANE_LABELS: Record<MathLane, string> = { 교과: '수학 교과', 기본심화: '수학 기본심화', 심화: '수학 심화' };

export interface Course {
  id: string;
  name: string;
  /** 블록이 좁아 이름이 다 안 들어갈 때 쓰는 줄임말(예: '물화특강'). 없으면 마지막 단어 */
  short?: string;
  track: CourseTrack; // 목표 학교 | '공통'(교과) | '전체'(모든 학교의 특화)
  subject: Subject;
  type: CourseType;
  start: YM;
  end: YM; // 포함 구간(월)
  schedule: TimeSlot[]; // 수업 요일/시각
  teacher?: string; // 담당 선생님
  /** 공통(교과) 수학 과정이 놓이는 레인. 없으면 '교과' */
  lane?: MathLane;
  /** true면 기본 로드맵에는 넣지 않고 '추가 과목'에 접어 둔다 */
  folded?: boolean;
  /**
   * track '전체' 과정용: 이 학교들을 고르면 기본 로드맵에 바로 표시되고, 다른 학교에서는 '추가 과목'(특화)에서 넣는다.
   * 예: 탐구력 수학·중등심화과학(중3 7~8월)은 과학고 기본, 그 외 학교는 추가 과목
   */
  defaultTracks?: Track[];
}

/**
 * 이 과정이 목표 학교 track 의 로드맵·시간표에 "기본으로" 들어가는가.
 * '전체' 과정 중 defaultTracks 가 있는 것은 그 학교에서만 기본이고, 다른 학교에서는 학생이 추가(forced)했을 때만 들어간다.
 */
export function visibleForTrack(c: Course, track: Track, forced: string[] = []): boolean {
  if (!forTrack(c, track)) return false;
  if (c.track === '전체' && c.defaultTracks && !c.defaultTracks.includes(track)) return forced.includes(c.id);
  return true;
}
export const mathLaneOf = (c: { lane?: MathLane }): MathLane => c.lane ?? '교과';

/** 트랙별 특화/면접/통합과학 과정 (월 단위, 일정 고정) */
export const TRACK_COURSES: Course[] = [
  // 영재학교 · 수학 (창의력 수학 1단계 중1 7월~중2 6월, KMO 중2 7~12월, 파이널 수학 중3 1~6월[=중2 1월~중3 6월])
  { id: 'yj_chang1', name: '창의력 수학 1단계', track: '영재학교', subject: '수학', type: '영재학교입시',
    start: { grade: '중1', month: 7 }, end: { grade: '중2', month: 6 }, schedule: [{ day: '월', start: '18:00', end: '20:00' }] },
  // KMO는 대수·기하·정수·조합 4과목으로 구성
  { id: 'yj_kmo_algebra', name: 'KMO 대수', track: '영재학교', subject: '수학', type: '영재학교입시',
    start: { grade: '중2', month: 7 }, end: { grade: '중2', month: 12 }, schedule: [{ day: '화', start: '18:00', end: '20:00' }] },
  { id: 'yj_kmo_geometry', name: 'KMO 기하', track: '영재학교', subject: '수학', type: '영재학교입시',
    start: { grade: '중2', month: 7 }, end: { grade: '중2', month: 12 }, schedule: [{ day: '화', start: '20:00', end: '22:00' }] },
  { id: 'yj_kmo_number', name: 'KMO 정수', track: '영재학교', subject: '수학', type: '영재학교입시',
    start: { grade: '중2', month: 7 }, end: { grade: '중2', month: 12 }, schedule: [{ day: '토', start: '10:00', end: '12:00' }] },
  { id: 'yj_kmo_combi', name: 'KMO 조합', track: '영재학교', subject: '수학', type: '영재학교입시',
    start: { grade: '중2', month: 7 }, end: { grade: '중2', month: 12 }, schedule: [{ day: '토', start: '13:00', end: '15:00' }] },
  { id: 'yj_final_math', name: '영재학교 파이널 수학', track: '영재학교', subject: '수학', type: '영재학교입시',
    start: { grade: '중2', month: 1 }, end: { grade: '중3', month: 6 }, schedule: [{ day: '목', start: '18:00', end: '21:00' }] },
  { id: 'yj_hs_math_review', name: '고등수학 총정리', track: '영재학교', subject: '수학', type: '고등선행',
    start: { grade: '중3', month: 9 }, end: { grade: '중3', month: 11 }, schedule: [{ day: '토', start: '10:00', end: '13:00' }] },
  // 영재학교 · 과학 (중등심화과학은 중3 1~2월[=중2 1~2월] 2달)
  { id: 'yj_mid_adv_sci', name: '중등심화과학', track: '영재학교', subject: '과학', type: '영재학교입시',
    start: { grade: '중2', month: 1 }, end: { grade: '중2', month: 2 }, schedule: [{ day: '금', start: '18:00', end: '20:00' }] },
  { id: 'yj_final_sci', name: '영재학교 파이널 과학', track: '영재학교', subject: '과학', type: '영재학교입시',
    start: { grade: '중3', month: 3 }, end: { grade: '중3', month: 6 }, schedule: [{ day: '토', start: '14:00', end: '17:00' }] },
  // 영재학교 · 특강 (물리화학 사고력 중2 7월~8월 중순, 천체 중2 8월 중순~9월, 유전 중2 10월 중순~11월) — 기본 로드맵에 표시
  { id: 'yj_physchem_sp', name: '물리화학 사고력 특강', short: '물화특강', track: '영재학교', subject: '과학', type: '영재학교입시',
    start: { grade: '중2', month: 7 }, end: { grade: '중2', month: 8, half: true }, schedule: [{ day: '일', start: '10:00', end: '13:00' }] },
  { id: 'yj_astro_sp', name: '천체 특강', track: '영재학교', subject: '과학', type: '영재학교입시',
    start: { grade: '중2', month: 8, half: true }, end: { grade: '중2', month: 9 }, schedule: [{ day: '수', start: '18:00', end: '20:00' }] },
  { id: 'yj_genetics_sp', name: '유전 특강', track: '영재학교', subject: '과학', type: '영재학교입시',
    start: { grade: '중2', month: 10, half: true }, end: { grade: '중2', month: 11 }, schedule: [{ day: '수', start: '18:00', end: '20:00' }] },
  // 영재학교 · 면접 (중3 7월, 특화 면접 레인)
  { id: 'yj_final_interview', name: '영재학교 파이널 면접', track: '영재학교', subject: '면접', type: '영재학교입시',
    start: { grade: '중3', month: 7 }, end: { grade: '중3', month: 7 }, schedule: [{ day: '월', start: '18:00', end: '20:00' }, { day: '목', start: '18:00', end: '20:00' }] },

  // ── 모든 학교 공통 특화('전체'): 기본 로드맵에는 없고 '추가 과목'(특화 수학/특화 과학)에서 끌어다 넣는다 ──
  // 특화 수학 (창의력 수학 2단계 중2 7월~중3 6월 — 영재학교는 기본 로드맵, 그 외는 추가 과목. 탐구력 수학 중3 3~8월 — 과학고는 기본 로드맵, 그 외는 추가 과목)
  { id: 'all_chang2', name: '창의력 수학 2단계', track: '전체', subject: '수학', type: '영재학교입시', defaultTracks: ['영재학교'],
    start: { grade: '중2', month: 7 }, end: { grade: '중3', month: 6 }, schedule: defaultScheduleFor('수학', '월수', '18:00') },
  { id: 'all_inquiry_math', name: '탐구력 수학', track: '전체', subject: '수학', type: '과학고입시', defaultTracks: ['과학고'],
    start: { grade: '중3', month: 3 }, end: { grade: '중3', month: 8 }, schedule: defaultScheduleFor('수학', '화목', '18:00') },
  { id: 'all_adv_math1', name: '심화 수학 1', track: '전체', subject: '수학', type: '영재학교입시',
    start: { grade: '중2', month: 3 }, end: { grade: '중2', month: 6 }, schedule: defaultScheduleFor('수학', '월수', '19:30') },
  { id: 'all_adv_math2', name: '심화 수학 2', track: '전체', subject: '수학', type: '영재학교입시',
    start: { grade: '중2', month: 7 }, end: { grade: '중2', month: 10 }, schedule: defaultScheduleFor('수학', '월수', '19:30') },
  { id: 'all_adv_math3', name: '심화 수학 3', track: '전체', subject: '수학', type: '영재학교입시',
    start: { grade: '중2', month: 11 }, end: { grade: '중2', month: 2 }, schedule: defaultScheduleFor('수학', '월수', '19:30') },
  // 학습 트레이닝 1·2·3 (중1, 4달씩)
  { id: 'all_train1', name: '학습 트레이닝 1', track: '전체', subject: '수학', type: '중등선행',
    start: { grade: '중1', month: 3 }, end: { grade: '중1', month: 6 }, schedule: defaultScheduleFor('수학', '화목', '18:00') },
  { id: 'all_train2', name: '학습 트레이닝 2', track: '전체', subject: '수학', type: '중등선행',
    start: { grade: '중1', month: 7 }, end: { grade: '중1', month: 10 }, schedule: defaultScheduleFor('수학', '화목', '18:00') },
  { id: 'all_train3', name: '학습 트레이닝 3', track: '전체', subject: '수학', type: '중등선행',
    start: { grade: '중1', month: 11 }, end: { grade: '중1', month: 2 }, schedule: defaultScheduleFor('수학', '화목', '18:00') },
  // 특화 과학 (천체·유전·물리화학 사고력 특강 모두 기본 2달)
  { id: 'yj_astro', name: '천체 특강', track: '전체', subject: '과학', type: '영재학교입시',
    start: { grade: '중2', month: 7 }, end: { grade: '중2', month: 8 }, schedule: [{ day: '수', start: '18:00', end: '20:00' }] },
  { id: 'yj_genetics', name: '유전 특강', track: '전체', subject: '과학', type: '영재학교입시',
    start: { grade: '중2', month: 10 }, end: { grade: '중2', month: 11 }, schedule: [{ day: '수', start: '18:00', end: '20:00' }] },
  { id: 'yj_phys_chem_review', name: '물리화학 사고력 특강', short: '물화특강', track: '전체', subject: '과학', type: '영재학교입시',
    start: { grade: '중3', month: 9 }, end: { grade: '중3', month: 10 }, schedule: [{ day: '일', start: '10:00', end: '13:00' }] },
  // 과학고 · 수학 (창의력 수학 1단계 중2 7월~중3 2월. 2단계는 중2 7월~중3 6월이지만 기본 로드맵에는 없고 접어 둔다(추가 과목).
  //   탐구력 수학은 위 '전체' 과정이 과학고 기본)
  { id: 'sg_chang1', name: '창의력 수학 1단계', track: '과학고', subject: '수학', type: '과학고입시',
    start: { grade: '중2', month: 7 }, end: { grade: '중2', month: 2 }, schedule: [{ day: '월', start: '17:00', end: '19:00' }] },
  { id: 'sg_chang2', name: '창의력 수학 2단계', track: '과학고', subject: '수학', type: '과학고입시', folded: true,
    start: { grade: '중2', month: 7 }, end: { grade: '중3', month: 6 }, schedule: [{ day: '목', start: '17:00', end: '20:00' }] },
  { id: 'sg_hs_math_info_review', name: '고등수학 및 정보 총정리', track: '과학고', subject: '수학', type: '과학고내신',
    start: { grade: '중3', month: 12 }, end: { grade: '중3', month: 2 }, schedule: [{ day: '토', start: '15:00', end: '18:00' }] },
  // 과학고 · 과학 (중3 7~8월 중등심화과학: 과학고는 기본 로드맵, 그 외 학교는 추가 과목의 특화 과학에서 넣음)
  { id: 'sg_mid_adv_sci', name: '중등심화과학 (중3 7~8월)', track: '전체', subject: '과학', type: '과학고입시', defaultTracks: ['과학고'],
    start: { grade: '중3', month: 7 }, end: { grade: '중3', month: 8 }, schedule: [{ day: '수', start: '17:00', end: '19:00' }] },
  // 과학고 · 특강 (물리화학 사고력 중3 1월~2월 중순[=중2 1월~2월 중순], 천체 중3 2월 중순~3월, 유전 중3 4월 중순~5월) — 기본 로드맵에 표시
  { id: 'sg_physchem_sp', name: '물리화학 사고력 특강', short: '물화특강', track: '과학고', subject: '과학', type: '과학고입시',
    start: { grade: '중2', month: 1 }, end: { grade: '중2', month: 2, half: true }, schedule: [{ day: '일', start: '10:00', end: '13:00' }] },
  { id: 'sg_astro_sp', name: '천체 특강', track: '과학고', subject: '과학', type: '과학고입시',
    start: { grade: '중2', month: 2, half: true }, end: { grade: '중3', month: 3 }, schedule: [{ day: '수', start: '18:00', end: '20:00' }] },
  { id: 'sg_genetics_sp', name: '유전 특강', track: '과학고', subject: '과학', type: '과학고입시',
    start: { grade: '중3', month: 4, half: true }, end: { grade: '중3', month: 5 }, schedule: [{ day: '수', start: '18:00', end: '20:00' }] },
  { id: 'sg_hs_sci_review', name: '고등과학 총정리', track: '과학고', subject: '과학', type: '과학고내신',
    start: { grade: '중3', month: 12 }, end: { grade: '중3', month: 2 }, schedule: [{ day: '일', start: '13:00', end: '16:00' }] },
  // 과학고 · 면접 (특화 면접 레인) — 파이널 면담 9월~10월 중순, 파이널 면접 10월 중순~11월 중순
  { id: 'sg_final_talk', name: '과학고 파이널 면담', track: '과학고', subject: '면접', type: '과학고입시',
    start: { grade: '중3', month: 9 }, end: { grade: '중3', month: 10, half: true }, schedule: [{ day: '토', start: '13:00', end: '15:00' }] },
  { id: 'sg_final_interview', name: '과학고 파이널 면접', track: '과학고', subject: '면접', type: '과학고입시',
    start: { grade: '중3', month: 10, half: true }, end: { grade: '중3', month: 11, half: true }, schedule: [{ day: '토', start: '13:00', end: '15:00' }, { day: '일', start: '13:00', end: '15:00' }] },
  // 국제고
  { id: 'ig_interview', name: '면접 대비', track: '국제고', subject: '면접', type: '국제고입시',
    start: { grade: '중3', month: 9 }, end: { grade: '중3', month: 11 }, schedule: [{ day: '금', start: '19:00', end: '21:00' }] },
  { id: 'ig_int_sci1', name: '통합과학1', track: '국제고', subject: '과학', type: '고등선행',
    start: { grade: '중3', month: 9 }, end: { grade: '중3', month: 2 }, schedule: [{ day: '화', start: '17:00', end: '19:00' }] },
  // 외고
  { id: 'fl_interview', name: '면접 대비', track: '외고', subject: '면접', type: '외고입시',
    start: { grade: '중3', month: 9 }, end: { grade: '중3', month: 11 }, schedule: [{ day: '금', start: '19:00', end: '21:00' }] },
  { id: 'fl_int_sci1', name: '통합과학1', track: '외고', subject: '과학', type: '고등선행',
    start: { grade: '중3', month: 9 }, end: { grade: '중3', month: 2 }, schedule: [{ day: '화', start: '17:00', end: '19:00' }] },
  // 전사고
  { id: 'js_int_sci1', name: '통합과학1', track: '전사고', subject: '과학', type: '고등선행',
    start: { grade: '중3', month: 9 }, end: { grade: '중3', month: 2 }, schedule: [{ day: '목', start: '17:00', end: '19:00' }] },
  // 교과(공통) 블록은 아래 GYO_COURSES 에서 생성(트랙 '공통', 과정 표에서 관리)
];

/** 교과(공통) — 교육과정 "순서" 배열. 학생 진도 = 인덱스. 앱에서 현재 월에 투영. */
export const MATH_GYO_SEQUENCE = ['중1-1학기', '중1-2학기', '중2-1학기', '중2-2학기', '중3-1학기', '중3-2학기', '공통수학1', '공통수학2', '대수', '미적분Ⅰ', '확률과 통계', '미적분Ⅱ', '기하'];
export const SCI_GYO_MID_SEQUENCE = ['중1-1학기', '중1-2학기', '중2-1학기', '중2-2학기', '중3-1학기', '중3-2학기'];
/** 고등 과학 교과 블록 순서: 물리 → 화학 → 통합과학 → 생명과학 → 지구과학 */
export const SCI_GYO_ADVANCED = ['물리', '화학', '통합과학', '생명과학', '지구과학'];
/** 과학 진도(완료 단계) 선택 목록: 중등 학기 → 물리 → 화학 → 통합과학 → 생명과학 → 지구과학 */
export const SCI_GYO_SEQUENCE = [...SCI_GYO_MID_SEQUENCE, ...SCI_GYO_ADVANCED];

/** 고등 교과: 각각 개별 블록으로 로드맵에서 따로 드래그·겹침 가능 */
export const MATH_GYO_ADV_START = 6; // MATH_GYO_SEQUENCE에서 '공통수학1' 인덱스
export const MATH_GYO_MID = MATH_GYO_SEQUENCE.slice(0, MATH_GYO_ADV_START); // 중등 수학(순차)
export const MATH_GYO_ADVANCED = MATH_GYO_SEQUENCE.slice(MATH_GYO_ADV_START); // 공통수학1~기하
export const MATH_BLOCK_MONTHS = 5; // 고등 수학 교과 블록 길이(개월)
export const SCI_BLOCK_MONTHS = 6; // 고등 과학 교과 블록 길이(개월)
/** @deprecated 과목별 MATH_BLOCK_MONTHS / SCI_BLOCK_MONTHS 사용 */
export const GYO_BLOCK_MONTHS = SCI_BLOCK_MONTHS;

export const GYO_PACE = { mathMonthsPerItem: 3, sciMonthsPerItem: 3 }; // 교과 진도 투영 속도(월/항목)

/** 수학 교과는 기본적으로 이 과목까지만 로드맵에 보이고, 그 다음(대수~기하)은 '추가 과목'에 접어 둔다 */
export const MATH_GYO_DEFAULT_LAST = '공통수학2';
/** 과학 교과는 기본적으로 이 과목까지만 보이고, 그 다음(생명과학·지구과학)은 '추가 과목'에 접어 둔다 */
export const SCI_GYO_DEFAULT_LAST = '통합과학';
/** 처음 상담 화면에서 로드맵에 넣지 않고 접어 둘 과정 id 목록 */
export function defaultHiddenIds(courses: Course[]): string[] {
  const last = MATH_GYO_SEQUENCE.indexOf(MATH_GYO_DEFAULT_LAST);
  const sciLast = SCI_GYO_SEQUENCE.indexOf(SCI_GYO_DEFAULT_LAST);
  return courses
    .filter((c) => {
      if (c.folded) return true; // 과정 데이터에서 '접어 둠'으로 표시한 것
      if (c.track === '전체' && c.defaultTracks) return false; // 학교에 따라 기본/추가가 갈리는 것은 visibleForTrack 이 판단
      if (c.track === '전체') return true; // 모든 학교 공통 특화(심화 수학·특강)는 처음엔 접어 둠 → 추가 과목에서 끌어다 넣음
      if (c.track !== '공통') return false;
      if (c.subject === '과학') return SCI_GYO_SEQUENCE.indexOf(c.name) > sciLast;
      if (c.subject !== '수학') return false;
      const lane = c.lane ?? '교과';
      if (lane !== '교과') return true; // 기본심화·심화 벌은 전부 접어 둠(+로 레인을 열고 끌어다 넣음)
      return MATH_GYO_SEQUENCE.indexOf(c.name) > last;
    })
    .map((c) => c.id);
}

/** 과학 교과 전체 순서(중등 학기 + 고등) */
export const SCI_GYO_ALL = [...SCI_GYO_MID_SEQUENCE, ...SCI_GYO_ADVANCED];

function ymOf(idx: number): YM {
  return { grade: gradeOfIndex(idx), month: monthOfIndex(idx) };
}

/**
 * 교과(공통) 블록을 일반 과정으로 생성 — 과정 표에서 시작/종료(=개월수)·세션·담당쌤을 편집.
 * 시작/종료는 블록 길이(개월)로만 쓰이고, 실제 위치는 학생 진도 기준 오늘부터 순서대로 배치된다.
 */
/**
 * 과목별 기본 수업 시간:
 *  - 수학: 1시간 30분, 주 2회(월·수 또는 화·목)
 *  - 과학: 2시간 30분, 주 1회(토)
 *  - 면접: 2시간, 주 1회(금)
 */
export function defaultScheduleFor(subject: Subject, pair: '월수' | '화목' = '월수', startHHMM = '17:00'): TimeSlot[] {
  const addMin = (hhmm: string, min: number) => {
    const [h, m] = hhmm.split(':').map(Number);
    const t = h * 60 + m + min;
    return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  };
  if (subject === '수학') {
    const days: Weekday[] = pair === '월수' ? ['월', '수'] : ['화', '목'];
    return days.map((day) => ({ day, start: startHHMM, end: addMin(startHHMM, 90) }));
  }
  if (subject === '과학') return [{ day: '토', start: startHHMM, end: addMin(startHHMM, 150) }];
  return [{ day: '금', start: startHHMM, end: addMin(startHHMM, 120) }];
}

function makeGyoCourses(
  prefix: string,
  subject: Subject,
  names: string[],
  durs: number[],
  types: CourseType[],
  sessions: TimeSlot[],
  teacher: string,
  lane?: MathLane
): Course[] {
  let acc = 0;
  return names.map((name, i) => {
    const start = Math.min(59, acc);
    const end = Math.min(59, acc + durs[i] - 1);
    acc += durs[i];
    return {
      id: `${prefix}_${i}`,
      name,
      track: '공통',
      subject,
      type: types[i],
      start: ymOf(start),
      end: ymOf(end),
      schedule: sessions.map((s) => ({ ...s })),
      teacher: teacher || undefined,
      ...(lane ? { lane } : {}),
    };
  });
}

const MATH_DURS = MATH_GYO_SEQUENCE.map((_, i) => (i < MATH_GYO_ADV_START ? GYO_PACE.mathMonthsPerItem : MATH_BLOCK_MONTHS));
const MATH_TYPES: CourseType[] = MATH_GYO_SEQUENCE.map((_, i) => (i < MATH_GYO_ADV_START ? '중등선행' : '고등선행'));

/**
 * 교과(공통) 과정. 수학은 레인(교과 / 기본심화 / 심화)마다 중1-1학기 ~ 기하 전체가 한 벌씩 있어
 * 같은 과목을 여러 레인에 동시에 둘 수 있다(예: 공통수학1 교과 + 공통수학1 심화).
 * 기본심화·심화 벌은 처음에 접혀 있고(추가 과목), + 버튼으로 레인을 열어 끌어다 넣는다.
 */
export const GYO_COURSES: Course[] = [
  // 기본 시각은 특화 과정(월 18시 창의력 수학, 화 18시 KMO, 토 오후 특강)과 겹치지 않게 배치
  ...makeGyoCourses('gyo_math', '수학', MATH_GYO_SEQUENCE, MATH_DURS, MATH_TYPES, defaultScheduleFor('수학', '월수', '16:00'), '', '교과'),
  ...makeGyoCourses('gyo_math_b', '수학', MATH_GYO_SEQUENCE, MATH_DURS, MATH_TYPES, defaultScheduleFor('수학', '화목', '16:00'), '', '기본심화'),
  ...makeGyoCourses('gyo_math_a', '수학', MATH_GYO_SEQUENCE, MATH_DURS, MATH_TYPES, defaultScheduleFor('수학', '화목', '19:00'), '', '심화'),
  ...makeGyoCourses(
    'gyo_sci',
    '과학',
    SCI_GYO_ALL,
    SCI_GYO_ALL.map((_, i) => (i < SCI_GYO_MID_SEQUENCE.length ? GYO_PACE.sciMonthsPerItem : SCI_BLOCK_MONTHS)),
    SCI_GYO_ALL.map((_, i) => (i < SCI_GYO_MID_SEQUENCE.length ? '중등선행' : '고등선행')),
    defaultScheduleFor('과학', '월수', '17:00'), // 토 17:00~19:30
    ''
  ),
];

// ── 입시 여정 단계(국면)·시험 마일스톤 — 학교별, 관리 탭에서 편집 ──
export interface Phase {
  name: string;
  start: YM;
  end: YM;
}
export interface Milestone {
  name: string;
  at: YM;
}
export interface TrackPlan {
  phases: Phase[];
  milestones: Milestone[];
  /** 로드맵 가로축을 이 달까지만 표시. null = 관리 화면에서 끔(중3 2월까지), 없음 = 이전 버전 저장본(기본값을 채움) */
  roadmapEnd?: YM | null;
}
const ym = (grade: Grade, month: number, half = false): YM => ({ grade, month, half });
export const TRACK_PLANS: Record<Track, TrackPlan> = {
  영재학교: {
    phases: [
      { name: '① 기초·선행', start: ym('초5', 3), end: ym('중1', 2) },
      { name: '② 심화·KMO', start: ym('중2', 3), end: ym('중2', 11) },
      { name: '③ 지필평가 준비', start: ym('중2', 12), end: ym('중3', 6) },
      { name: '④ 면접 준비', start: ym('중3', 7), end: ym('중3', 7) },
      { name: '⑤ 입학 준비', start: ym('중3', 8), end: ym('중3', 11) },
    ],
    milestones: [
      { name: '영재학교 2차 평가(지필)', at: ym('중3', 7) }, // 7월 초
      { name: '영재학교 3차 평가(면접)', at: ym('중3', 8) }, // 7월과 8월 사이
    ],
    roadmapEnd: ym('중3', 11), // 영재학교는 중3 11월까지만 표시
  },
  과학고: {
    phases: [
      { name: '① 기초·선행', start: ym('초5', 3), end: ym('중2', 5) },
      { name: '② 창의력 수학·심화', start: ym('중2', 6), end: ym('중3', 8) },
      { name: '③ 면접 대비', start: ym('중3', 9), end: ym('중3', 11) },
      { name: '④ 입학 준비', start: ym('중3', 12), end: ym('중3', 2) },
    ],
    milestones: [
      { name: '과학고 면담 평가(인성)', at: ym('중3', 10, true) }, // 10월 중순
      { name: '과학고 면접 평가(수과학)', at: ym('중3', 11, true) }, // 11월 중순
    ],
  },
  국제고: {
    phases: [
      { name: '① 기초·내신', start: ym('초5', 3), end: ym('중3', 8) },
      { name: '② 자소서·면접', start: ym('중3', 9), end: ym('중3', 11) },
      { name: '③ 입학 준비', start: ym('중3', 12), end: ym('중3', 2) },
    ],
    milestones: [{ name: '국제고 면접 평가', at: ym('중3', 12, true) }], // 12월 중순
  },
  외고: {
    phases: [
      { name: '① 기초·내신', start: ym('초5', 3), end: ym('중3', 8) },
      { name: '② 자소서·면접', start: ym('중3', 9), end: ym('중3', 11) },
      { name: '③ 입학 준비', start: ym('중3', 12), end: ym('중3', 2) },
    ],
    milestones: [{ name: '외고 면접 평가', at: ym('중3', 12, true) }], // 12월 중순
  },
  전사고: {
    phases: [
      { name: '① 기초·내신', start: ym('초5', 3), end: ym('중3', 8) },
      { name: '② 통합과학·면접', start: ym('중3', 9), end: ym('중3', 11) },
      { name: '③ 입학 준비', start: ym('중3', 12), end: ym('중3', 2) },
    ],
    milestones: [{ name: '전사고 면접 평가', at: ym('중3', 12, true) }], // 12월 중순
  },
};
