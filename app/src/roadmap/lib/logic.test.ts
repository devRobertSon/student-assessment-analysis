// src/lib/logic.test.ts
import { describe, expect, it } from 'vitest';
import { Course, gmIndex, posToEndYM, posToStartYM, startPos } from '../data/roadmap';
import { defaultStore } from './store';
import {
  buildMonthlyTimetable,
  courseStatus,
  detectConflicts,
  gyoLaneLayout,
  journeySummary,
  nowIndex,
  projectGyo,
  remainingCourses,
  sameRange,
  sessionKey,
  shiftedRange,
  withStudentEdits,
} from './logic';

const { courses, plans } = defaultStore();
const byId = (id: string) => courses.find((c) => c.id === id)!;
// 중2 9월 · 수학 중3-2학기 완료(현재=공통수학1, idx 6) · 과학 중2-2학기 완료(현재=중3-1학기, idx 4)
const PROGRESS = { mathCurrent: 6, sciCurrent: 4 };

describe('월 인덱스', () => {
  it('중2 9월 → 42, 중1 6월 → 27', () => {
    expect(nowIndex('중2', 9)).toBe(42);
    expect(nowIndex('중1', 6)).toBe(27);
  });
  it('초5 3월 = 0, 중3 2월 = 59', () => {
    expect(gmIndex('초5', 3)).toBe(0);
    expect(gmIndex('중3', 2)).toBe(59);
  });
});

describe('0.5월 단위 구간', () => {
  const half: Course = {
    ...byId('yj_kmo_algebra'),
    id: 'tmp',
    start: { grade: '중2', month: 9, half: true }, // 중2 9월 중순부터
    end: { grade: '중2', month: 11 }, // 중2 11월 말까지
  };
  it('중순 시작은 x.5, 월말 종료는 (다음 위치)-0.5', () => {
    const r = shiftedRange(half);
    expect(r.startIdx).toBe(42.5);
    expect(r.endIdx).toBe(44.5); // 종료 위치 45(배타) → 마지막 반달 44.5
  });
  it('그 달과 조금이라도 겹치면 진행중', () => {
    expect(courseStatus(half, 42)).toBe('진행중'); // 9월 중순 시작 → 9월 진행중
    expect(courseStatus(half, 41)).toBe('예정');
    expect(courseStatus(half, 45)).toBe('완료');
  });
  it('위치 ↔ YM 변환이 왕복한다', () => {
    expect(posToStartYM(42.5)).toMatchObject({ grade: '중2', month: 9, half: true });
    expect(posToStartYM(42)).toMatchObject({ grade: '중2', month: 9, half: false });
    expect(posToEndYM(45)).toMatchObject({ grade: '중2', month: 11, half: false }); // 11월 말
    expect(posToEndYM(44.5)).toMatchObject({ grade: '중2', month: 11, half: true }); // 11월 중순
  });
});

describe('남은 과목(remainingCourses) — 중2 9월 영재학교', () => {
  const atIdx = nowIndex('중2', 9);
  const rem = remainingCourses(courses, '영재학교', atIdx);
  const names = rem.map((e) => e.course.name);

  it('완료된 창의력 수학 1단계는 제외되고, 영재학교 특강(천체 8~9월 진행중·유전 10~11월 예정)은 남는다', () => {
    expect(courseStatus(byId('yj_chang1'), atIdx)).toBe('완료');
    expect(names).not.toContain('창의력 수학 1단계');
    expect(courseStatus(byId('yj_physchem_sp'), atIdx)).toBe('완료'); // 중2 7월~8월 중순
    expect(courseStatus(byId('yj_astro_sp'), atIdx)).toBe('진행중'); // 중2 8월 중순~9월
    expect(courseStatus(byId('yj_genetics_sp'), atIdx)).toBe('예정'); // 중2 10월 중순~11월
    expect(names).toContain('천체 특강');
    expect(names).toContain('유전 특강');
    // 영재학교 특강은 중순 단위로 이어진다: 물화특강 끝(8월 중순) = 천체 시작
    expect(shiftedRange(byId('yj_physchem_sp'), 0).endIdx + 0.5).toBe(shiftedRange(byId('yj_astro_sp'), 0).startIdx);
    expect(byId('yj_physchem_sp').short).toBe('물화특강');
    // 과학고 전용 특강은 과학고 기간(물리화학 중3 1월~2월 중순, 천체 2월 중순~3월, 유전 4월 중순~5월)
    expect(byId('sg_physchem_sp')).toMatchObject({ start: { grade: '중2', month: 1 }, end: { grade: '중2', month: 2, half: true } });
    expect(byId('sg_astro_sp')).toMatchObject({ start: { grade: '중2', month: 2, half: true }, end: { grade: '중3', month: 3 } });
    expect(byId('sg_genetics_sp')).toMatchObject({ start: { grade: '중3', month: 4, half: true }, end: { grade: '중3', month: 5 } });
  });
  it('KMO 4과목이 모두 남는다', () => {
    expect(names).toEqual(expect.arrayContaining(['KMO 대수', 'KMO 기하', 'KMO 정수', 'KMO 조합']));
  });
  it('공통(교과) 과정은 특화 남은 과목에 포함되지 않는다', () => {
    expect(names).not.toContain('공통수학1');
    expect(names).not.toContain('물리');
  });
});

describe('남은 과목 — 중1 6월 영재학교(전 과정 남음)', () => {
  it('영재학교 과정 + 모든 학교 공통(전체) 특화가 모두 남는다 (다른 학교 기본인 전체 과정은 제외)', () => {
    const atIdx = nowIndex('중1', 6);
    const expected = courses.filter(
      (c) => c.track === '영재학교' || (c.track === '전체' && !(c.defaultTracks && !c.defaultTracks.includes('영재학교')))
    ).length;
    expect(expected).toBe(23); // 영재학교 13(특강 3 포함) + 전체 10(탐구력 수학·중등심화과학(7~8월)은 과학고 기본이라 제외)
    const names = remainingCourses(courses, '영재학교', atIdx).map((e) => e.course.name);
    expect(names.length).toBe(expected);
    expect(names).not.toContain('탐구력 수학');
    // 과학고에서는 탐구력 수학·중등심화과학(7~8월)이 기본으로 들어가고, 전체 과정(심화 수학 1)도 들어간다
    const sg = remainingCourses(courses, '과학고', atIdx).map((e) => e.course.name);
    expect(sg).toContain('탐구력 수학');
    expect(sg).toContain('중등심화과학 (중3 7~8월)');
    expect(sg).toContain('심화 수학 1');
    // 영재학교에서도 forced 로 넣으면 들어간다
    expect(remainingCourses(courses, '영재학교', atIdx, {}, ['all_inquiry_math']).map((e) => e.course.name)).toContain('탐구력 수학');
  });
  it('끝난 특화 과정도 forced 로 넣고 오늘로 옮기면 남은 과목에 들어간다 (중2 8월의 창의력 수학 1단계)', () => {
    const atIdx = nowIndex('중2', 8);
    const c = byId('yj_chang1'); // 중1 7월~중2 6월 → 중2 8월엔 완료
    expect(remainingCourses(courses, '영재학교', atIdx).map((e) => e.course.id)).not.toContain('yj_chang1');
    const base = shiftedRange(c, 0).startIdx;
    const r = remainingCourses(courses, '영재학교', atIdx, { yj_chang1: atIdx - base }, ['yj_chang1']).find((e) => e.course.id === 'yj_chang1')!;
    expect(r.startIdx).toBe(atIdx); // 오늘부터, 기간은 그대로 12개월
    expect(r.endIdx + 0.5 - r.startIdx).toBe(12);
    expect(r.status).toBe('진행중');
  });
  it('파이널 수학·과학은 중3 6월에, KMO는 중2 12월에 끝나고, 파이널 면접은 중3 7월 한 달', () => {
    for (const id of ['yj_final_math', 'yj_final_sci']) {
      expect(byId(id).end).toEqual({ grade: '중3', month: 6 });
    }
    for (const id of ['yj_kmo_algebra', 'yj_kmo_geometry', 'yj_kmo_number', 'yj_kmo_combi']) {
      expect(byId(id).start).toEqual({ grade: '중2', month: 7 });
      expect(byId(id).end).toEqual({ grade: '중2', month: 12 });
    }
    expect(byId('yj_final_math').start).toEqual({ grade: '중2', month: 1 }); // 중3 1월(= 중2 학년도 1월)부터
    expect(byId('yj_final_interview')).toMatchObject({ subject: '면접', start: { grade: '중3', month: 7 }, end: { grade: '중3', month: 7 } });
  });
  it('과학고 파이널 면담(9월~10월 중순)·면접(10월 중순~11월 중순)은 면접 과목', () => {
    const talk = byId('sg_final_talk');
    const itv = byId('sg_final_interview');
    expect(talk.subject).toBe('면접');
    expect(itv.subject).toBe('면접');
    expect(shiftedRange(talk, 0)).toEqual({ startIdx: gmIndex('중3', 9), endIdx: gmIndex('중3', 10) });
    expect(shiftedRange(itv, 0)).toEqual({ startIdx: gmIndex('중3', 10) + 0.5, endIdx: gmIndex('중3', 11) });
  });
});

describe('수강 월 이동(shift)', () => {
  it('shift가 시작/종료를 함께 민다(0.5 단위 가능)', () => {
    const c = byId('yj_kmo_algebra');
    const base = shiftedRange(c, 0);
    const moved = shiftedRange(c, 2.5);
    expect(moved.startIdx).toBe(base.startIdx + 2.5);
    expect(moved.endIdx).toBe(base.endIdx + 2.5);
  });
  it('shift로 상태가 예정으로 바뀔 수 있다', () => {
    const atIdx = nowIndex('중2', 9);
    const c = byId('yj_kmo_algebra'); // 36~53 → 진행중
    expect(courseStatus(c, atIdx, 0)).toBe('진행중');
    expect(courseStatus(c, atIdx, 12)).toBe('예정');
  });
});

describe('교과 블록 배치(gyoLaneLayout) — 중2 9월', () => {
  const atIdx = nowIndex('중2', 9); // 42

  it('완료한 블록은 빠지고 현재 블록부터 오늘에서 순서대로 일렬', () => {
    const lane = gyoLaneLayout(courses, '수학', PROGRESS.mathCurrent, atIdx, {}, '교과');
    expect(lane.map((e) => e.course.name).slice(0, 3)).toEqual(['공통수학1', '공통수학2', '대수']);
    expect(lane[0].startIdx).toBe(42);
    expect(lane[0].endIdx).toBe(46.5); // 고등 수학 5개월 = 42 ~ 47(배타)
    expect(lane[1].startIdx).toBe(47); // 바로 뒤에 붙음(일렬)
    expect(lane[0].current).toBe(true);
    expect(lane.map((e) => e.course.name)).not.toContain('중3-2학기');
  });
  it('과정의 시작~종료 길이가 블록 개월수가 된다', () => {
    const lane = gyoLaneLayout(courses, '과학', PROGRESS.sciCurrent, atIdx, {});
    const first = lane[0];
    expect(first.course.name).toBe('중3-1학기');
    expect(first.endIdx + 0.5 - first.startIdx).toBe(3); // 중등 기본 3개월
  });
  it('shift로 블록을 따로 옮기면 겹칠 수 있다', () => {
    const lane = gyoLaneLayout(courses, '수학', PROGRESS.mathCurrent, atIdx, { gyo_math_7: -6 });
    const a = lane.find((e) => e.course.name === '공통수학1')!;
    const b = lane.find((e) => e.course.name === '공통수학2')!;
    expect(b.startIdx).toBe(a.startIdx);
  });
  it('오늘보다 앞으로는 못 간다', () => {
    const lane = gyoLaneLayout(courses, '수학', PROGRESS.mathCurrent, atIdx, { gyo_math_6: -100 });
    expect(lane.find((e) => e.course.name === '공통수학1')!.startIdx).toBe(42);
  });
  it('수학 레인(교과/기본심화/심화)은 각각 따로 오늘부터 일렬 배치되고, 합치면 전부 나온다', () => {
    const gyo = gyoLaneLayout(courses, '수학', PROGRESS.mathCurrent, atIdx, {}, '교과');
    const deep = gyoLaneLayout(courses, '수학', PROGRESS.mathCurrent, atIdx, {}, '심화');
    const basic = gyoLaneLayout(courses, '수학', PROGRESS.mathCurrent, atIdx, {}, '기본심화');
    // 교과 레인은 진도(공통수학1부터)만, 기본심화·심화 레인은 진도와 무관하게 중1-1학기부터 전부
    expect(gyo[0].course.name).toBe('공통수학1');
    expect(deep.map((e) => e.course.name)).toContain('중1-1학기');
    expect(deep.length).toBe(13);
    expect(deep.every((e) => e.course.lane === '심화')).toBe(true);
    expect(deep[0].startIdx).toBe(42); // 자기 레인에서 오늘부터
    expect(deep.every((e) => !e.current)).toBe(true); // 진도 '현재' 표시는 교과 레인만
    expect(basic.every((e) => e.course.lane === '기본심화')).toBe(true);
    const all = gyoLaneLayout(courses, '수학', PROGRESS.mathCurrent, atIdx, {});
    expect(all.length).toBe(gyo.length + deep.length + basic.length);
  });
  it('다시 듣기(forced)로 넣은 지난 진도 과목은 교과 레인 맨 앞(오늘)부터 들어간다', () => {
    const retake = courses.find((c) => c.id === 'gyo_math_2')!; // 중2-1학기 (진도 중3-2학기 완료보다 앞)
    expect(retake.name).toBe('중2-1학기');
    const without = gyoLaneLayout(courses, '수학', PROGRESS.mathCurrent, atIdx, {}, '교과');
    expect(without.map((e) => e.course.id)).not.toContain('gyo_math_2');
    const withF = gyoLaneLayout(courses, '수학', PROGRESS.mathCurrent, atIdx, {}, '교과', ['gyo_math_2']);
    expect(withF[0].course.id).toBe('gyo_math_2');
    expect(withF[0].startIdx).toBe(42);
    expect(withF[1].course.name).toBe('공통수학1'); // 그 뒤로 밀려 일렬
    // 시간표에도 들어간다
    const tt = buildMonthlyTimetable(courses, '영재학교', atIdx, atIdx, {}, { ...PROGRESS, forced: ['gyo_math_2'] });
    expect(tt.blocks.some((b) => b.courseId === 'gyo_math_2')).toBe(true);
  });
  it('과학을 아직 안 한 학생(완료 = 없음, current 0)은 중1-1학기부터 오늘에서 시작', () => {
    const lane = gyoLaneLayout(courses, '과학', 0, atIdx, {});
    expect(lane[0].course.name).toBe('중1-1학기');
    expect(lane[0].startIdx).toBe(42);
    expect(lane[0].current).toBe(true);
    expect(lane.map((e) => e.course.name)).toContain('중3-2학기');
  });
});

describe('월별 시간표(buildMonthlyTimetable) — 영재학교 중2 9월', () => {
  const atIdx = nowIndex('중2', 9);
  const tt = buildMonthlyTimetable(courses, '영재학교', atIdx, atIdx, {}, PROGRESS);

  it('그 달 진행 중인 과정 + 그 달에 배치된 교과 블록이 들어간다', () => {
    const labels = tt.blocks.map((b) => b.label);
    expect(labels).toContain('KMO 대수');
    expect(labels).toContain('천체 특강'); // 영재학교 천체 특강 중2 8~9월 → 9월 진행중
    expect(labels).not.toContain('물리화학 사고력 특강'); // 중2 7~8월 → 끝남
    expect(labels).not.toContain('유전 특강'); // 10~11월 → 아직
    expect(labels).toContain('공통수학1');
    expect(labels).toContain('중3-1학기');
    expect(labels).not.toContain('공통수학2');
  });
  it('유전 특강은 중2 10월·11월 시간표에만 올라간다', () => {
    const oct = buildMonthlyTimetable(courses, '영재학교', nowIndex('중2', 10), atIdx, {}, PROGRESS);
    const dec = buildMonthlyTimetable(courses, '영재학교', nowIndex('중2', 12), atIdx, {}, PROGRESS);
    expect(oct.blocks.map((b) => b.label)).toContain('유전 특강');
    expect(dec.blocks.map((b) => b.label)).not.toContain('유전 특강');
  });
  it('기본 데이터에는 담당 선생님 이름이 없고, 관리 탭에서 넣으면 블록에 실린다', () => {
    expect(tt.blocks.find((b) => b.label === 'KMO 대수')!.teacher).toBeUndefined();
    expect(tt.blocks.find((b) => b.label === '공통수학1')!.teacher).toBeUndefined();
    const withT = courses.map((c) => (c.id === 'yj_kmo_algebra' ? { ...c, teacher: '홍길동' } : c));
    const tt2 = buildMonthlyTimetable(withT, '영재학교', atIdx, atIdx, {}, PROGRESS);
    expect(tt2.blocks.find((b) => b.label === 'KMO 대수')!.teacher).toBe('홍길동');
  });
  it('주 2회 과정(공통수학1)은 세션마다 블록이 생긴다', () => {
    const blocks = tt.blocks.filter((b) => b.courseId === 'gyo_math_6');
    expect(blocks.length).toBe(2);
    expect(blocks.map((b) => b.slot.day).sort()).toEqual(['수', '월']); // 수학 기본 월·수
  });
  it('다음 달로 넘어가면 교과 블록 배치에 따라 바뀐다', () => {
    const later = buildMonthlyTimetable(courses, '영재학교', atIdx + 6, atIdx, {}, PROGRESS);
    const labels = later.blocks.map((b) => b.label);
    expect(labels).toContain('공통수학2');
    expect(labels).not.toContain('공통수학1');
  });
});

describe('학생별 수업 시간(withStudentSchedules)', () => {
  const atIdx = nowIndex('중2', 9);
  const math = (list: Course[]) =>
    buildMonthlyTimetable(list, '영재학교', atIdx, atIdx, {}, PROGRESS)
      .blocks.filter((b) => b.courseId === 'gyo_math_6')
      .map((b) => `${b.slot.day}${b.slot.start}`);
  const moved = [
    { day: '화' as const, start: '19:00', end: '20:30' },
    { day: '목' as const, start: '19:00', end: '20:30' },
  ];

  it('옮긴 학생의 시간표만 바뀌고, 공통 시간과 다른 학생은 그대로다', () => {
    const before = JSON.stringify(courses);
    expect(math(withStudentEdits(courses, { schedules: { gyo_math_6: moved } }))).toEqual(['화19:00', '목19:00']);
    expect(math(withStudentEdits(courses, {}))).toEqual(['월16:00', '수16:00']);
    expect(JSON.stringify(courses)).toBe(before);
  });

  it('공통 시간을 고치면 따로 옮기지 않은 학생만 따라간다', () => {
    const changed = courses.map((c) => (c.id === 'gyo_math_6' ? { ...c, schedule: [{ day: '금' as const, start: '10:00', end: '11:30' }] } : c));
    expect(math(withStudentEdits(changed, {}))).toEqual(['금10:00']);
    expect(math(withStudentEdits(changed, { schedules: { gyo_math_6: moved } }))).toEqual(['화19:00', '목19:00']);
  });

  it('예전 상담 파일의 이동값은 그 세션에만 얹고, 새로 옮긴 시간이 있으면 그것을 쓴다', () => {
    const old = { [sessionKey('gyo_math_6', 0)]: { day: '일' as const, start: '09:00', end: '10:30' } };
    expect(math(withStudentEdits(courses, { slotOverrides: old }))).toEqual(['일09:00', '수16:00']);
    expect(math(withStudentEdits(courses, { schedules: { gyo_math_6: moved }, slotOverrides: old }))).toEqual(['화19:00', '목19:00']);
  });

  it('기간을 바꾼 학생만 길이가 달라지고, 시간과 공통 과정은 그대로다', () => {
    const before = JSON.stringify(courses);
    const ranges = { gyo_math_6: { start: byId('gyo_math_6').start, end: posToEndYM(startPos(byId('gyo_math_6').start) + 2) } };
    const len = (list: Course[]) => {
      const e = gyoLaneLayout(list, '수학', PROGRESS.mathCurrent, atIdx, {}, '교과').find((x) => x.course.id === 'gyo_math_6')!;
      return e.endIdx + 0.5 - e.startIdx;
    };
    const mine = withStudentEdits(courses, { ranges });
    expect(len(mine)).toBe(2);
    expect(len(withStudentEdits(courses, {}))).toBe(5);
    expect(math(mine)).toEqual(['월16:00', '수16:00']);
    expect(sameRange(mine.find((c) => c.id === 'gyo_math_6')!, byId('gyo_math_6'))).toBe(false);
    expect(JSON.stringify(courses)).toBe(before);
  });
});

describe('충돌 감지', () => {
  it('같은 요일·겹치는 시간을 잡는다', () => {
    const c = detectConflicts([
      { key: 'a', label: 'A', subject: '수학', movable: true, slot: { day: '수', start: '17:00', end: '19:00' } },
      { key: 'b', label: 'B', subject: '과학', movable: true, slot: { day: '수', start: '18:00', end: '20:00' } },
    ]);
    expect(c.length).toBe(1);
  });
  it('끝=시작(붙은 시간)은 충돌이 아니다', () => {
    const c = detectConflicts([
      { key: 'a', label: 'A', subject: '수학', movable: true, slot: { day: '수', start: '16:00', end: '18:00' } },
      { key: 'b', label: 'B', subject: '과학', movable: true, slot: { day: '수', start: '18:00', end: '20:00' } },
    ]);
    expect(c.length).toBe(0);
  });
});

describe('교과 투영(projectGyo)', () => {
  it('현재/완료/예정과 위치', () => {
    const proj = projectGyo(['a', 'b', 'c', 'd'], 1, 42, 3);
    expect(proj[0]).toMatchObject({ done: true, current: false, startIdx: 39 });
    expect(proj[1]).toMatchObject({ done: false, current: true, startIdx: 42 });
    expect(proj[2]).toMatchObject({ startIdx: 45 });
  });
});

describe('입시 여정 요약(journeySummary) — 영재학교 중2 9월', () => {
  const atIdx = nowIndex('중2', 9); // 42
  const j = journeySummary(courses, plans['영재학교'], '영재학교', atIdx, {}, PROGRESS);

  it('지금 단계는 ② 심화·KMO, 다음 단계는 ③ 지필평가 준비(중2 12월~)', () => {
    expect(j.currentPhase?.name).toBe('② 심화·KMO');
    expect(j.nextPhase?.name).toBe('③ 지필평가 준비');
    expect(j.nextPhaseStartIdx).toBe(gmIndex('중2', 12));
  });
  it('지금 진행 중인 과정에 KMO와 현재 교과 블록이 들어간다', () => {
    expect(j.nowCourses).toEqual(expect.arrayContaining(['KMO 대수', '공통수학1', '중3-1학기']));
  });
  it('다음 단계에 시작하는 과정을 보여준다', () => {
    expect(j.nextCourses).toContain('영재학교 파이널 수학');
  });
  it('시험 마일스톤과 남은 개월을 계산한다', () => {
    expect(j.milestones[0].name).toBe('영재학교 2차 평가(지필)');
    expect(j.milestones[0].half).toBe(false); // 7월 초
    expect(j.milestones[0].monthsLeft).toBe(gmIndex('중3', 7) - atIdx); // 10
    expect(j.milestones[1].name).toBe('영재학교 3차 평가(면접)');
    expect(j.milestones[1].monthsLeft).toBe(gmIndex('중3', 8) - atIdx); // 7월과 8월 사이 = 8월 초
  });
  it('중순 시험은 0.5월로 계산한다 (과학고 면담 평가 10월 중순)', () => {
    const k = journeySummary(courses, plans['과학고'], '과학고', atIdx, {}, PROGRESS);
    expect(k.milestones[0].name).toBe('과학고 면담 평가(인성)');
    expect(k.milestones[0].half).toBe(true);
    expect(k.milestones[0].monthsLeft).toBe(gmIndex('중3', 10) + 0.5 - atIdx);
  });
});
