// src/lib/gradeUp.ts — 새 학년으로 올리기 (2026-12-22 원장님 말씀)
//
// 학년은 [학생]에 적은 값을 그대로 쓰므로 3월이 되어도 저절로 바뀌지 않는다. 그대로 두면
// 로드맵이 1년 전으로 돌아간다. 날짜만 보고 저절로 올리지는 않는다. 1~2월에 이미 새 학년으로
// 적어 둔 학생이 한 번 더 올라갈 수 있어, 명단을 보고 단추를 눌러 올린다.
//
// 학생마다 학년을 적은 날(gradeAt)을 남겨 두고, 그날의 학년도가 지금 학년도보다 앞이면 올릴 학생으로 본다.

import type { AssessmentData, Student } from './assessment';

export const GRADES = ['초3', '초4', '초5', '초6', '중1', '중2', '중3', '고1', '고2', '고3'];

/** gradeAt 이 없는 학생은 이 기능을 넣은 날의 학년이 맞는 학년이었다고 본다 */
const BEFORE_FEATURE = '2026-12-22';

/** 'YYYY-MM-DD' 가 든 학년도. 3월에 시작해 이듬해 2월에 끝난다 */
export function schoolYear(date: string): number {
  const [y, m] = date.split('-').map(Number);
  return m >= 3 ? y : y - 1;
}

export interface GradeChange {
  student: Student;
  from: string;
  /** 새 학년. 고3 은 더 올릴 곳이 없어 from 과 같다(졸업) */
  to: string;
  /** 새 학기 직전 1~2월에 적은 학년이라 이미 새 학년일 수 있다. 처음에는 올리지 않는 것으로 둔다 */
  unsure: boolean;
}

/** 학년이 아직 지난 학년도에 머물러 있는 학생들 */
export function gradeChanges(students: Student[], today: string): GradeChange[] {
  const now = schoolYear(today);
  return students.flatMap((student) => {
    const at = student.gradeAt ?? BEFORE_FEATURE;
    const years = now - schoolYear(at);
    const i = GRADES.indexOf(student.grade);
    if (years <= 0 || i === -1) return [];
    const [y, m] = at.split('-').map(Number);
    return [{ student, from: student.grade, to: GRADES[Math.min(GRADES.length - 1, i + years)], unsure: y === now && m <= 2 }];
  });
}

/** 학년을 올리기 직전의 값. 되돌리기와 '학교가 바뀌는 학생' 명단에 쓴다 */
export interface GradeUpLog {
  /** 올린 날 */
  at: string;
  before: { id: string; from: string; to: string; gradeAt?: string; school: string }[];
}

/** upIds 의 학생을 올린다. 명단에 있었지만 고르지 않은 학생은 지금 학년이 맞는 것으로 적어 다시 묻지 않는다 */
export function applyGradeUp(data: AssessmentData, upIds: ReadonlySet<string>, today: string): AssessmentData {
  const changes = new Map(gradeChanges(data.students, today).map((c) => [c.student.id, c]));
  if (!changes.size) return data;
  const gradeUp: GradeUpLog = { at: today, before: [] };
  const students = data.students.map((s) => {
    const c = changes.get(s.id);
    if (!c) return s;
    const grade = upIds.has(s.id) ? c.to : s.grade;
    gradeUp.before.push({ id: s.id, from: s.grade, to: grade, gradeAt: s.gradeAt, school: s.school ?? '' });
    return { ...s, grade, gradeAt: today };
  });
  return { ...data, students, gradeUp };
}

/** 올리기 전으로 되돌린다. 그 뒤에 학년을 손으로 고친 학생은 건드리지 않는다 */
export function undoGradeUp(data: AssessmentData): AssessmentData {
  const log = data.gradeUp;
  if (!log) return data;
  const before = new Map(log.before.map((b) => [b.id, b]));
  return {
    ...data,
    students: data.students.map((s) => {
      const b = before.get(s.id);
      return b && s.grade === b.to && s.gradeAt === log.at ? { ...s, grade: b.from, gradeAt: b.gradeAt } : s;
    }),
    gradeUp: undefined,
  };
}

/** 올린 학생 수 */
export const raisedCount = (log: GradeUpLog) => log.before.filter((b) => b.from !== b.to).length;

/** 초6→중1, 중3→고1 로 올라가 학교가 바뀌는데 아직 학교를 고치지 않은 학생 */
export function schoolToFix(data: AssessmentData): Student[] {
  const before = new Map((data.gradeUp?.before ?? []).filter((b) => b.from[0] !== b.to[0]).map((b) => [b.id, b]));
  return data.students.filter((s) => {
    const b = before.get(s.id);
    return !!b && s.grade === b.to && (s.school ?? '') === b.school;
  });
}
