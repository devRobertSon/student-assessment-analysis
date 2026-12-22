// src/lib/logic.ts — 상담 도구 로직(목표 학교의 남은 과목 + 월별 시간표)
// 위치/구간은 0.5월 단위: startIdx = 시작 위치, endIdx = 마지막 반달(포함) → 종료 위치 = endIdx + 0.5
import {
  Course,
  CourseRange,
  Grade,
  MATH_GYO_SEQUENCE,
  MATH_LANES,
  MathLane,
  Phase,
  SCI_GYO_SEQUENCE,
  Subject,
  TimeSlot,
  Track,
  TrackPlan,
  endPos,
  gmIndex,
  mathLaneOf,
  startPos,
  visibleForTrack,
} from '../data/roadmap';

export type Status = '완료' | '진행중' | '예정';

/** 과정의 한 세션(주 N회)을 가리키는 슬롯 override 키 */
export function sessionKey(courseId: string, sessionIdx: number): string {
  return `${courseId}#${sessionIdx}`;
}

/** 현재 월 인덱스(0..59) */
export function nowIndex(grade: Grade, month: number): number {
  return gmIndex(grade, month);
}

/** 학생 맞춤 이동(shift, 0.5 단위)을 반영한 과정 구간 */
export function shiftedRange(course: Course, shift = 0): { startIdx: number; endIdx: number } {
  const s = startPos(course.start) + shift;
  const e = endPos(course.end) + shift;
  return { startIdx: s, endIdx: e - 0.5 };
}

/** atIdx(정수 월) 기준 상태. 그 달과 조금이라도 겹치면 진행중 */
export function statusFromIdx(startIdx: number, endIdx: number, atIdx: number): Status {
  if (endIdx < atIdx) return '완료';
  if (startIdx > atIdx + 0.5) return '예정';
  return '진행중';
}

export function courseStatus(course: Course, atIdx: number, shift = 0): Status {
  const { startIdx, endIdx } = shiftedRange(course, shift);
  return statusFromIdx(startIdx, endIdx, atIdx);
}

export interface RoadmapEntry {
  course: Course;
  status: Status;
  startIdx: number;
  endIdx: number;
  shift: number;
}

/**
 * 목표 학교의 "남은 과목"(완료되지 않은 과정)을 시작 순으로 반환.
 * forced: 학생이 추가 과목에서 직접 넣은 과정 id — 다른 학교 기본인 '전체' 과정이나 이미 끝난 과정도 포함시킨다
 * (끝난 과정은 shift 로 오늘 이후로 옮겨져 있어야 '진행중/예정'이 된다).
 */
export function remainingCourses(
  courses: Course[],
  track: Track,
  atIdx: number,
  shifts: Record<string, number> = {},
  forced: string[] = []
): RoadmapEntry[] {
  return courses
    .filter((c) => visibleForTrack(c, track, forced))
    .map((c) => {
      const shift = shifts[c.id] ?? 0;
      const { startIdx, endIdx } = shiftedRange(c, shift);
      return { course: c, status: statusFromIdx(startIdx, endIdx, atIdx), startIdx, endIdx, shift };
    })
    .filter((e) => e.status !== '완료' || forced.includes(e.course.id))
    .sort((a, b) => a.startIdx - b.startIdx || a.course.name.localeCompare(b.course.name));
}

export interface GyoProjection {
  name: string;
  startIdx: number;
  done: boolean;
  current: boolean;
}

/** 교과 월 투영(완료/진행중/예정) */
export function projectGyo(seq: string[], currentIdx: number, nowIdx: number, monthsPerItem: number): GyoProjection[] {
  return seq.map((name, i) => ({
    name,
    startIdx: nowIdx + (i - currentIdx) * monthsPerItem,
    done: i < currentIdx,
    current: i === currentIdx,
  }));
}

export interface TimetableBlock {
  key: string;
  courseId?: string;
  sessionIdx?: number;
  gyo?: 'math' | 'sci';
  /** 교과 수학 레인(색 구분용) */
  lane?: MathLane;
  label: string;
  subject: Subject;
  teacher?: string;
  slot: TimeSlot;
  movable: boolean;
}

export interface ConflictPair {
  a: TimetableBlock;
  b: TimetableBlock;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** 같은 요일·시간 겹치는 쌍 목록 */
export function detectConflicts(blocks: TimetableBlock[]): ConflictPair[] {
  const conflicts: ConflictPair[] = [];
  for (let i = 0; i < blocks.length; i++) {
    for (let j = i + 1; j < blocks.length; j++) {
      const a = blocks[i];
      const b = blocks[j];
      if (a.slot.day !== b.slot.day) continue;
      const aS = toMinutes(a.slot.start);
      const aE = toMinutes(a.slot.end);
      const bS = toMinutes(b.slot.start);
      const bE = toMinutes(b.slot.end);
      if (aS < bE && bS < aE) conflicts.push({ a, b });
    }
  }
  return conflicts;
}

export interface MonthlyTimetable {
  blocks: TimetableBlock[];
  conflicts: ConflictPair[];
}

/** 교과(공통) 과정의 진도 순서 인덱스(이름 기준). 목록에 없으면 -1 */
export function gyoSeqIndex(c: Course): number {
  if (c.track !== '공통') return -1;
  if (c.subject === '수학') return MATH_GYO_SEQUENCE.indexOf(c.name);
  if (c.subject === '과학') {
    // 예전 이름 호환: '물리학' → 물리, '물리학/화학' → 화학(두 과목 끝)
    if (c.name === '물리학') return SCI_GYO_SEQUENCE.indexOf('물리');
    if (c.name === '물리학/화학') return SCI_GYO_SEQUENCE.indexOf('화학');
    return SCI_GYO_SEQUENCE.indexOf(c.name);
  }
  return -1;
}

/** 학생 진도: 과목별 '현재(첫 미완료) 블록' 인덱스 + 진도와 무관하게 다시 듣기로 넣은 교과 과정 id */
export interface GyoProgress {
  mathCurrent: number;
  sciCurrent: number;
  /** 이미 지난 진도지만 다시 듣기로 로드맵에 넣은 교과 과정(학생별) */
  forced?: string[];
}

export interface LaneEntry {
  course: Course;
  startIdx: number;
  endIdx: number;
  shift: number;
  current: boolean;
}

/**
 * 교과(공통) 과정 배치: 완료한 블록(순서 < 현재)은 제외하고, 순서대로 오늘부터 일렬로 두되
 * 과정의 시작~종료 길이를 블록 개월수로 사용한다. shifts(드래그)로 개별 이동, 겹침 허용.
 */
export function gyoLaneLayout(
  courses: Course[],
  subject: Subject,
  currentIdx: number,
  atIdx: number,
  shifts: Record<string, number>,
  /** 수학은 레인(교과/기본심화/심화)별로 따로 일렬 배치. 생략하면 세 레인을 모두 합쳐 돌려준다 */
  lane?: MathLane,
  /** 진도와 무관하게 다시 듣기로 넣은 교과 과정 id(학생별) */
  forced: string[] = []
): LaneEntry[] {
  if (subject === '수학' && lane === undefined) {
    return MATH_LANES.flatMap((l) => gyoLaneLayout(courses, subject, currentIdx, atIdx, shifts, l, forced));
  }
  // 기본심화·심화 레인은 학생 진도와 무관하게(중등부터 고등까지) 아무 과목이나 넣을 수 있다
  const byProgress = subject !== '수학' || lane === '교과';
  const list = courses
    .filter((c) => c.track === '공통' && c.subject === subject && (subject !== '수학' || mathLaneOf(c) === lane))
    .map((c) => ({ c, seq: gyoSeqIndex(c) }))
    .filter((x) => !byProgress || x.seq === -1 || x.seq >= currentIdx || forced.includes(x.c.id))
    .sort((a, b) => (a.seq === -1 ? 1e9 : a.seq) - (b.seq === -1 ? 1e9 : b.seq) || a.c.name.localeCompare(b.c.name));
  let acc = atIdx;
  return list.map(({ c, seq }) => {
    const dur = Math.max(0.5, endPos(c.end) - startPos(c.start));
    const base = acc;
    acc += dur;
    const wanted = base + (shifts[c.id] ?? 0);
    // 오늘보다 앞으로는 못 가고, 로드맵 끝을 넘는 블록은 그대로 뒤로 이어진다(화면에서는 잘려서 안 보임 — 끝에 쌓이지 않게)
    const startIdx = Math.max(atIdx, wanted);
    return { course: c, startIdx, endIdx: startIdx + dur - 0.5, shift: startIdx - base, current: byProgress && seq === currentIdx };
  });
}

/** 학생 한 명이 따로 쓰는 시간과 기간(과정 id → 값). 없는 과정은 공통을 따른다 */
export interface StudentEdits {
  /** 시간표나 팝업에서 고친 수업 시간(수업 전체) */
  schedules?: Record<string, TimeSlot[]>;
  /** 로드맵 블록의 양 끝을 끌어 고친 기간 */
  ranges?: Record<string, CourseRange>;
  /** 예전 상담 파일의 세션별 이동값. schedules 가 있는 과정에는 쓰지 않는다 */
  slotOverrides?: Record<string, TimeSlot>;
}

/**
 * 이 학생의 시간과 기간을 얹은 과정 목록. 로드맵 화면은 이것만 보고,
 * 과정 데이터(모든 학생의 공통)는 그대로 둔다.
 */
export function withStudentEdits(courses: Course[], { schedules = {}, ranges = {}, slotOverrides = {} }: StudentEdits): Course[] {
  return courses.map((c) => {
    let schedule = schedules[c.id];
    if (!schedule && c.schedule.some((_, i) => sessionKey(c.id, i) in slotOverrides)) {
      schedule = c.schedule.map((s, i) => slotOverrides[sessionKey(c.id, i)] ?? s);
    }
    const range = ranges[c.id];
    return schedule || range ? { ...c, ...range, schedule: schedule ?? c.schedule } : c;
  });
}

/** 수업 요일·시각이 같은가 */
export function sameSchedule(a: TimeSlot[], b: TimeSlot[]): boolean {
  return a.length === b.length && a.every((s, i) => s.day === b[i].day && s.start === b[i].start && s.end === b[i].end);
}

/** 기간이 같은가. 교과(공통)는 오늘부터 차례로 놓이므로 길이만 본다 */
export function sameRange(a: Course, b: Course): boolean {
  if (a.track === '공통') return endPos(a.end) - startPos(a.start) === endPos(b.end) - startPos(b.start);
  return startPos(a.start) === startPos(b.start) && endPos(a.end) === endPos(b.end);
}

/**
 * 특정 월(viewIdx)의 주간 시간표:
 *  - 목표 학교(track)에서 그 달에 진행 중인 과정
 *  - 교과(공통) 과정 중 학생 진도 기준으로 그 달에 배치된 블록
 * 한 과정이 주 N회면 세션마다 블록이 생긴다.
 */
export function buildMonthlyTimetable(
  courses: Course[],
  track: Track,
  viewIdx: number,
  atIdx: number,
  shifts: Record<string, number>,
  progress: GyoProgress
): MonthlyTimetable {
  const gyoRange = new Map<string, { startIdx: number; endIdx: number }>();
  for (const e of gyoLaneLayout(courses, '수학', progress.mathCurrent, atIdx, shifts, undefined, progress.forced)) gyoRange.set(e.course.id, e);
  for (const e of gyoLaneLayout(courses, '과학', progress.sciCurrent, atIdx, shifts, undefined, progress.forced)) gyoRange.set(e.course.id, e);

  const blocks: TimetableBlock[] = [];
  for (const c of courses) {
    let range: { startIdx: number; endIdx: number } | undefined;
    if (c.track === '공통') range = gyoRange.get(c.id);
    else if (visibleForTrack(c, track, progress.forced ?? [])) range = shiftedRange(c, shifts[c.id] ?? 0);
    if (!range) continue;
    if (range.startIdx > viewIdx + 0.5 || range.endIdx < viewIdx) continue; // 이 달과 안 겹침
    c.schedule.forEach((slot, i) => {
      blocks.push({
        key: sessionKey(c.id, i),
        courseId: c.id,
        sessionIdx: i,
        gyo: c.track === '공통' ? (c.subject === '수학' ? 'math' : 'sci') : undefined,
        lane: c.track === '공통' && c.subject === '수학' ? mathLaneOf(c) : undefined,
        label: c.name,
        subject: c.subject,
        teacher: c.teacher,
        slot,
        movable: true,
      });
    });
  }
  return { blocks, conflicts: detectConflicts(blocks) };
}

// ── 입시 여정 요약(지금 단계 / 다음 단계 / 시험) ─────────────
export interface JourneySummary {
  currentPhase?: Phase;
  nowCourses: string[];
  nextPhase?: Phase;
  nextPhaseStartIdx?: number;
  nextCourses: string[];
  milestones: { name: string; pos: number; half: boolean; monthsLeft: number }[];
}

export function journeySummary(
  courses: Course[],
  plan: TrackPlan,
  track: Track,
  atIdx: number,
  shifts: Record<string, number>,
  progress: GyoProgress
): JourneySummary {
  const phases = [...plan.phases].sort((a, b) => startPos(a.start) - startPos(b.start));
  const currentPhase = phases.find((p) => startPos(p.start) <= atIdx + 0.5 && endPos(p.end) - 0.5 >= atIdx);
  const nextPhase = phases.find((p) => startPos(p.start) > atIdx + 0.5);

  const rem = remainingCourses(courses, track, atIdx, shifts, progress.forced ?? []);
  const nowSpec = rem.filter((e) => e.status === '진행중').map((e) => e.course.name);
  const gyoNow = [
    ...gyoLaneLayout(courses, '수학', progress.mathCurrent, atIdx, shifts, undefined, progress.forced),
    ...gyoLaneLayout(courses, '과학', progress.sciCurrent, atIdx, shifts, undefined, progress.forced),
  ]
    .filter((e) => e.current)
    .map((e) => e.course.name);
  const nowCourses = Array.from(new Set([...nowSpec, ...gyoNow]));

  let nextCourses: string[] = [];
  if (nextPhase) {
    const s = startPos(nextPhase.start);
    const e = endPos(nextPhase.end) - 0.5;
    nextCourses = Array.from(new Set(rem.filter((x) => x.startIdx >= s && x.startIdx <= e).map((x) => x.course.name)));
  }

  const milestones = plan.milestones
    .map((m) => {
      const pos = startPos(m.at); // 중순이면 x.5
      return { name: m.name, pos, half: !!m.at.half, monthsLeft: pos - atIdx };
    })
    .filter((m) => m.monthsLeft >= 0)
    .sort((a, b) => a.pos - b.pos);

  return {
    currentPhase,
    nowCourses,
    nextPhase,
    nextPhaseStartIdx: nextPhase ? startPos(nextPhase.start) : undefined,
    nextCourses,
    milestones,
  };
}
