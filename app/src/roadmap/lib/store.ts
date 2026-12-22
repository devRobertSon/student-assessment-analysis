// src/lib/store.ts — 과정·여정(단계/시험) 데이터 영속화(localStorage) + JSON 백업
import { Course, CourseRange, GYO_COURSES, Grade, TRACK_COURSES, TRACK_PLANS, TRACKS, Track, TrackPlan, TimeSlot } from '../data/roadmap';

/**
 * 학생 한 명의 상담 상태 — 학생 탭의 학생(id)에 붙여 저장한다.
 * 로드맵 탭에서 그 학생을 고르면 이 상태가 그대로 복원되고, 고치면 자동 저장된다(로그인 시 기기 간 동기화).
 */
export interface ConsultState {
  track: Track;
  /** 수학/과학 완료 진도 인덱스(-1 = 없음) */
  mathIdx: number;
  sciIdx: number;
  shifts: Record<string, number>;
  /** 예전 방식의 세션별 이동값. 새로 쓰지 않고, 예전 상담 파일을 읽을 때만 쓴다 */
  slotOverrides: Record<string, TimeSlot>;
  /** 이 학생만의 수업 시간(과정 id → 수업 전체). 없는 과정은 로드맵 관리의 공통 시간을 따른다 */
  schedules?: Record<string, TimeSlot[]>;
  /** 이 학생만의 기간(과정 id → 시작·종료). 없는 과정은 로드맵 관리의 공통 기간을 따른다 */
  ranges?: Record<string, CourseRange>;
  hidden: string[];
  mathLaneCount: number;
  unlinked: string[];
  forced: string[];
  /** 이 화면에서 고른 학년. 학생 정보에 로드맵 학년(초5~중3)이 있으면 그것을 따르므로 남기지 않는다 */
  grade?: Grade;
  /** 마지막으로 고친 시각(ISO) */
  updatedAt: string;
}

export interface StoreData {
  courses: Course[];
  /** 학교별 입시 여정 단계·시험 마일스톤 */
  plans: Record<Track, TrackPlan>;
  /** 학생 id → 그 학생의 상담 상태 */
  consults?: Record<string, ConsultState>;
}

// 이 앱(student-assessment-analysis)의 평가 데이터(sda.assess.v1)와 분리된 로드맵 전용 키.
// 같은 devrobertson.github.io 도메인의 다른 앱과도 겹치지 않게 접두어 sda.roadmap 을 쓴다.
const KEY = 'sda.roadmap.v1';

function cloneCourse(c: Course): Course {
  return { ...c, schedule: c.schedule.map((s) => ({ ...s })), start: { ...c.start }, end: { ...c.end } };
}
function clonePlans(): Record<Track, TrackPlan> {
  return JSON.parse(JSON.stringify(TRACK_PLANS)) as Record<Track, TrackPlan>;
}

/** 저장된 plans가 없거나 일부 학교가 빠져 있으면 기본값으로 채움 */
export function mergePlans(p?: Partial<Record<Track, TrackPlan>> | null): Record<Track, TrackPlan> {
  const def = clonePlans();
  const out = {} as Record<Track, TrackPlan>;
  for (const t of TRACKS) {
    const v = p?.[t];
    // 저장본에 '로드맵 표시 종료'가 없으면(이전 버전) 기본값을 채움. null 은 관리 화면에서 일부러 끈 것이라 그대로 둔다
    out[t] = v && Array.isArray(v.phases) && Array.isArray(v.milestones) ? { ...v, roadmapEnd: v.roadmapEnd === undefined ? def[t].roadmapEnd : v.roadmapEnd } : def[t];
  }
  return out;
}

export function defaultStore(): StoreData {
  return { courses: [...TRACK_COURSES, ...GYO_COURSES].map(cloneCourse), plans: clonePlans(), consults: {} };
}

export function loadStore(): StoreData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultStore();
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      courses: Array.isArray(parsed.courses) ? (parsed.courses as Course[]) : defaultStore().courses,
      plans: mergePlans(parsed.plans),
      consults: parsed.consults && typeof parsed.consults === 'object' ? parsed.consults : {},
    };
  } catch {
    return defaultStore();
  }
}

export function saveStore(data: StoreData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* 저장 실패는 무시(시크릿 모드 등) */
  }
}

export function exportStoreJson(data: StoreData): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `알파학원_과목설정_${stamp}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseStoreJson(text: string): StoreData {
  const parsed = JSON.parse(text) as Partial<StoreData> & { consult?: unknown };
  // 학생 상담 파일에도 courses 가 들어 있어, 막지 않으면 모든 학생의 공통 과정이 그 파일 것으로 바뀐다
  if (parsed.consult) throw new Error('학생 한 명의 상담 파일입니다. 로드맵 화면의 [불러오기]에서 여세요');
  if (!Array.isArray(parsed.courses)) throw new Error('courses 배열이 없습니다');
  return {
    courses: parsed.courses as Course[],
    plans: mergePlans(parsed.plans),
    consults: parsed.consults && typeof parsed.consults === 'object' ? parsed.consults : {},
  };
}

/**
 * 과정 목록이 prev → next 로 바뀔 때, 새로 생긴 과정을 이미 상담한 학생들의 '추가 과목'에 접어 둔다.
 * 그러지 않으면 전에 짜 둔 로드맵에 새 과목이 끼어든다. 파일에서 함께 들어온 상담 상태는 그 파일의 과정에 맞춘 것이라 그대로 둔다.
 */
export function foldNewCourses(prev: StoreData, next: StoreData): StoreData {
  const had = new Set(prev.courses.map((c) => c.id));
  const added = next.courses.map((c) => c.id).filter((id) => !had.has(id));
  if (!added.length || !next.consults) return next;
  const consults = Object.fromEntries(
    Object.entries(next.consults).map(([key, s]) => [key, s === prev.consults?.[key] ? { ...s, hidden: [...new Set([...s.hidden, ...added])] } : s])
  );
  return { ...next, consults };
}

let _id = 0;
export function newCourseId(): string {
  _id += 1;
  return `c_${Date.now().toString(36)}_${_id}`;
}
