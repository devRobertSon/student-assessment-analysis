import { describe, expect, it } from 'vitest';
import { AssessmentData, Student, parseAssessmentJson } from './assessment';
import { applyGradeUp, gradeChanges, raisedCount, schoolToFix, schoolYear, undoGradeUp } from './gradeUp';

const s = (id: string, grade: string, p: Partial<Student> = {}): Student => ({ id, name: id, grade, ...p });
const data = (students: Student[]): AssessmentData => ({ students, exams: [], results: [] });
const grades = (d: AssessmentData) => Object.fromEntries(d.students.map((x) => [x.id, x.grade]));

describe('새 학년으로 올리기', () => {
  it('학년도는 3월에 바뀐다', () => {
    expect([schoolYear('2026-12-31'), schoolYear('2027-02-28'), schoolYear('2027-03-01')]).toEqual([2026, 2026, 2027]);
  });

  it('2월까지는 아무도 나오지 않고, 3월 1일부터 나온다', () => {
    const list = [s('a', '중1'), s('b', '초6', { gradeAt: '2026-12-30' })];
    expect(gradeChanges(list, '2027-02-28')).toEqual([]);
    expect(gradeChanges(list, '2027-03-01').map((c) => [c.from, c.to, c.unsure])).toEqual([['중1', '중2', false], ['초6', '중1', false]]);
  });

  it('1~2월에 적은 학년은 따로 확인하게 하고, 3월부터 적은 학년은 올리지 않는다', () => {
    const got = gradeChanges([s('jan', '중1', { gradeAt: '2027-01-15' }), s('mar', '중1', { gradeAt: '2027-03-02' })], '2027-03-05');
    expect(got.map((c) => [c.student.id, c.unsure])).toEqual([['jan', true]]);
  });

  it('고른 학생만 올리고, 고르지 않은 학생도 그해에는 다시 묻지 않는다', () => {
    const d = applyGradeUp(data([s('a', '중1'), s('b', '중2'), s('c', '고3')]), new Set(['a', 'c']), '2027-03-02');
    expect(grades(d)).toEqual({ a: '중2', b: '중2', c: '고3' });
    expect(raisedCount(d.gradeUp!)).toBe(1);
    expect(gradeChanges(d.students, '2028-02-28')).toEqual([]);
    expect(gradeChanges(d.students, '2028-03-01').map((c) => c.to)).toEqual(['중3', '중3', '고3']);
  });

  it('두 해를 건너뛰었으면 두 학년을 올린다', () => {
    expect(gradeChanges([s('a', '중1')], '2028-03-01')[0].to).toBe('중3');
  });

  it('되돌리면 처음 그대로다. 그 뒤에 손으로 고친 학생은 두고 간다', () => {
    const first = data([s('a', '중1'), s('b', '중2', { gradeAt: '2027-02-01' }), s('c', '초6')]);
    const up = applyGradeUp(first, new Set(['a', 'c']), '2027-03-02');
    expect(JSON.stringify(undoGradeUp(up))).toBe(JSON.stringify(first));
    const edited = { ...up, students: up.students.map((x) => (x.id === 'a' ? { ...x, grade: '중3', gradeAt: '2027-03-04' } : x)) };
    expect(grades(undoGradeUp(edited))).toEqual({ a: '중3', b: '중2', c: '초6' });
  });

  it('학교가 바뀌는 학생은 학교를 고칠 때까지 남는다', () => {
    const up = applyGradeUp(data([s('a', '중1', { school: '가중' }), s('c', '초6', { school: '나초' }), s('d', '중3')]), new Set(['a', 'c', 'd']), '2027-03-02');
    expect(schoolToFix(up).map((x) => x.id)).toEqual(['c', 'd']);
    const fixed = { ...up, students: up.students.map((x) => (x.id === 'c' ? { ...x, school: '다중' } : x)) };
    expect(schoolToFix(fixed).map((x) => x.id)).toEqual(['d']);
  });

  it('내보낸 파일을 다시 가져와도 되돌릴 수 있다', () => {
    const up = applyGradeUp(data([s('a', '중1')]), new Set(['a']), '2027-03-02');
    expect(grades(undoGradeUp(parseAssessmentJson(JSON.stringify(up))))).toEqual({ a: '중1' });
  });
});
