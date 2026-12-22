// 예전 상담 파일 → 상담 상태. 자료는 모두 지어낸 것이다(실제 학생 파일은 저장소에 넣지 않는다)
import { describe, expect, it } from 'vitest';
import { Course, TimeSlot, Track } from '../data/roadmap';
import { ConsultFile, consultFromFile, parseConsultFile } from './consultFile';
import { gyoLaneLayout, remainingCourses, withStudentEdits } from './logic';
import { StoreData, defaultStore, foldNewCourses, parseStoreJson } from './store';

const { courses } = defaultStore();
const slot = (day: TimeSlot['day'], start: string, end: string): TimeSlot => ({ day, start, end });
const at = (grade: Course['start']['grade'], month: number, half = false) => ({ grade, month, half });
const sci = (id: string, name: string, months: number): Course => ({
  id,
  name,
  track: '공통',
  subject: '과학',
  type: '고등선행',
  start: at('초5', 3),
  end: at('초5', 2 + months),
  schedule: [slot('토', '13:00', '15:30')],
});
const spec = (id: string, name: string, track: Course['track'], subject: Course['subject'] = '과학'): Course => ({
  id,
  name,
  track,
  subject,
  type: '영재학교입시',
  start: at('중2', 3),
  end: at('중2', 6),
  schedule: [slot('수', '19:00', '21:00')],
});
const file = (list: Course[], consult: Partial<ConsultFile['consult']> = {}, track: Track = '영재학교'): ConsultFile => ({
  courses: list,
  consult: { info: { studentName: ' 가학생 ', grade: '중1', mathIdx: 5, sciIdx: 5 }, track, ...consult },
});
/** 화면에 보이는 과정(이 학생의 기간·시간을 얹고 접어 둔 것을 뺀 것) */
const shown = (f: ConsultFile, list = courses) => {
  const { state } = consultFromFile(f, list);
  return withStudentEdits(list, state).filter((c) => !state.hidden.includes(c.id));
};

describe('예전 상담 파일(consultFromFile)', () => {
  it('파일의 기간과 수업 시간을 그 학생에게만 붙이고 공통 과정은 그대로 둔다', () => {
    const before = JSON.stringify(courses);
    const kmo = { ...spec('yj_kmo_algebra', 'KMO 대수', '영재학교', '수학'), schedule: [slot('화', '18:00', '20:00'), slot('목', '18:00', '20:00')] };
    const f = file([kmo], { slotOverrides: { 'yj_kmo_algebra#1': slot('금', '16:00', '18:00') } });
    const mine = shown(f).find((c) => c.id === 'yj_kmo_algebra')!;
    expect(mine.schedule).toEqual([slot('화', '18:00', '20:00'), slot('금', '16:00', '18:00')]);
    expect([mine.start, mine.end]).toEqual([at('중2', 3), at('중2', 6)]);
    expect(consultFromFile(f, courses).name).toBe('가학생');
    expect(JSON.stringify(courses)).toBe(before);
  });

  it('파일을 저장한 뒤에 생긴 과정은 모두 접어 둔다', () => {
    const extra: Course = spec('c_new', '새 특강', '영재학교');
    const { state } = consultFromFile(file([spec('yj_kmo_algebra', 'KMO 대수', '영재학교', '수학')]), [...courses, extra]);
    expect(state.hidden).toContain('c_new');
    expect(state.hidden).not.toContain('yj_kmo_algebra');
    expect(state.hidden).toHaveLength(courses.length);
  });

  it('순서와 id 가 바뀐 과학 과목을 이름으로 찾고, 놓여 있던 자리를 지킨다', () => {
    // 예전 순서: 통합과학(6) → 물리(7) → 화학(8). 지금: 물리(6) → 화학(7) → 통합과학(8)
    const old = [sci('gyo_sci_6', '통합과학', 4), sci('gyo_sci_7', '물리', 2), sci('gyo_sci_8', '화학', 3)];
    const f = file(old, { shifts: { gyo_sci_8: -2 } });
    const { state } = consultFromFile(f, courses);
    const lane = gyoLaneLayout(shown(f), '과학', 6, 20, state.shifts).map((e) => [e.course.name, e.startIdx - 20, e.endIdx + 0.5 - e.startIdx]);
    expect(Object.fromEntries(lane.map(([n, s, d]) => [n, [s, d]]))).toEqual({ 통합과학: [0, 4], 물리: [4, 2], 화학: [4, 3] });
  });

  it("'전체' 특강은 그 뒤에 생긴 우리 학교 전용 과정에 붙여 두 번 나오지 않게 한다", () => {
    const f = file([spec('yj_astro', '천체 특강', '영재학교')], { shifts: { yj_astro: 1 } });
    const { state, missing } = consultFromFile(f, courses);
    const astro = remainingCourses(shown(f), '영재학교', 0, state.shifts, state.forced).filter((e) => e.course.name === '천체 특강');
    expect(astro.map((e) => e.course.id)).toEqual(['yj_astro_sp']);
    expect(astro[0].shift).toBe(1);
    expect(missing).toEqual([]);
    // 이 과정이 다른 학교 것이라 보이지 않던 학생에게는 계속 보이지 않는다
    expect(consultFromFile(file([spec('yj_astro', '천체 특강', '영재학교')], {}, '전사고'), courses).state.hidden).toContain('yj_astro');
  });

  it('지금 목록에 없는 과목은 이름을 알려 준다', () => {
    expect(consultFromFile(file([spec('gone', '없어진 특강', '영재학교')]), courses).missing).toEqual(['없어진 특강']);
  });

  it('과목 설정 파일과 학생 상담 파일을 서로 바꿔 열면 막는다', () => {
    expect(() => parseConsultFile(JSON.stringify(defaultStore()))).toThrow('학생 상담 파일이 아닙니다');
    expect(() => parseConsultFile('{')).toThrow('JSON 파일이 아닙니다');
    expect(() => parseStoreJson(JSON.stringify(file(courses)))).toThrow('로드맵 화면의 [불러오기]');
  });
});

describe('새로 생긴 과정 접어 두기(foldNewCourses)', () => {
  const state = consultFromFile(file(courses), courses).state;
  const prev: StoreData = { ...defaultStore(), consults: { a: state } };

  it('이미 상담한 학생에게는 접힌 채로 들어간다', () => {
    const next = foldNewCourses(prev, { ...prev, courses: [...prev.courses, spec('c_new', '새 특강', '영재학교')] });
    expect(next.consults!.a.hidden).toEqual([...state.hidden, 'c_new']);
    expect(prev.consults!.a.hidden).toEqual(state.hidden);
  });

  it('과정이 늘지 않았거나 파일에서 함께 들어온 학생이면 그대로 둔다', () => {
    expect(foldNewCourses(prev, { ...prev, courses: prev.courses.slice(1) }).consults!.a).toBe(state);
    const fromFile = { ...state };
    const next = foldNewCourses(prev, { ...prev, courses: [...prev.courses, spec('c_new', '새 특강', '영재학교')], consults: { a: fromFile } });
    expect(next.consults!.a).toBe(fromFile);
  });
});
