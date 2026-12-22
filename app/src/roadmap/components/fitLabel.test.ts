// src/components/fitLabel.test.ts — 블록 안 과목 이름 맞추기(한 줄 → 두 줄 → 줄임말)
import { describe, expect, it } from 'vitest';
import { fitLabel } from './RemainingRoadmap';
import { defaultStore, mergePlans } from '../lib/store';
import { defaultHiddenIds } from '../data/roadmap';

describe('defaultHiddenIds — 수학 교과는 공통수학2까지만 기본 표시, 기본심화·심화 벌은 전부 접힘', () => {
  it('교과 레인에서는 대수·미적분Ⅰ·확률과 통계·미적분Ⅱ·기하가 접힌다', () => {
    const cs = defaultStore().courses;
    const hidden = defaultHiddenIds(cs).map((id) => cs.find((c) => c.id === id)!);
    const gyoNames = hidden.filter((c) => c.track === '공통' && (c.lane ?? '교과') === '교과').map((c) => c.name);
    expect(gyoNames).toEqual(['대수', '미적분Ⅰ', '확률과 통계', '미적분Ⅱ', '기하', '생명과학', '지구과학']); // 수학은 공통수학2까지, 과학은 통합과학까지 기본 표시
    const sciVisible = cs.filter((c) => c.track === '공통' && c.subject === '과학' && !hidden.some((h) => h.id === c.id)).map((c) => c.name);
    expect(sciVisible.slice(-3)).toEqual(['물리', '화학', '통합과학']); // 과학 교과 순서: 물리 → 화학 → 통합과학
  });
  it('기본심화·심화 레인의 13과목은 모두 접혀 있다(+로 레인을 열고 끌어다 넣음)', () => {
    const cs = defaultStore().courses;
    const hidden = new Set(defaultHiddenIds(cs));
    const basic = cs.filter((c) => c.lane === '기본심화');
    const deep = cs.filter((c) => c.lane === '심화');
    expect(basic.length).toBe(13);
    expect(deep.length).toBe(13);
    expect([...basic, ...deep].every((c) => hidden.has(c.id))).toBe(true);
  });
  it('모든 학교 공통(전체) 특화 과정은 처음엔 접혀 있다 — 학교별 기본(defaultTracks)이 있는 것만 예외', () => {
    const cs = defaultStore().courses;
    const hidden = new Set(defaultHiddenIds(cs));
    const all = cs.filter((c) => c.track === '전체');
    expect(all.map((c) => c.name)).toEqual([
      '창의력 수학 2단계', '탐구력 수학', '심화 수학 1', '심화 수학 2', '심화 수학 3',
      '학습 트레이닝 1', '학습 트레이닝 2', '학습 트레이닝 3',
      '천체 특강', '유전 특강', '물리화학 사고력 특강', '중등심화과학 (중3 7~8월)',
    ]);
    const plain = all.filter((c) => !c.defaultTracks);
    const byTrack = all.filter((c) => c.defaultTracks);
    expect(plain.every((c) => hidden.has(c.id))).toBe(true);
    expect(byTrack.map((c) => c.name)).toEqual(['창의력 수학 2단계', '탐구력 수학', '중등심화과학 (중3 7~8월)']);
    // 창의력 수학 2단계: 영재학교는 기본 로드맵(중2 7월~중3 6월), 과학고는 전용 과정이 접혀 있다(기간 같음)
    const yjChang2 = all.find((c) => c.name === '창의력 수학 2단계')!;
    expect(yjChang2.defaultTracks).toEqual(['영재학교']);
    expect([yjChang2.start, yjChang2.end]).toEqual([{ grade: '중2', month: 7 }, { grade: '중3', month: 6 }]);
    const sgChang2 = cs.find((c) => c.track === '과학고' && c.name === '창의력 수학 2단계')!;
    expect(hidden.has(sgChang2.id)).toBe(true);
    expect([sgChang2.start, sgChang2.end]).toEqual([{ grade: '중2', month: 7 }, { grade: '중3', month: 6 }]);
    expect(byTrack.every((c) => !hidden.has(c.id))).toBe(true); // 숨김이 아니라 학교에 따라 visibleForTrack 이 판단
    // 영재학교 기본 로드맵 과정은 접히지 않는다
    expect(cs.filter((c) => c.track === '영재학교').some((c) => hidden.has(c.id))).toBe(false);
  });
  it('기본 수업 시간: 수학 1시간 30분 × 주 2회, 과학 2시간 30분 × 주 1회(토)', () => {
    const cs = defaultStore().courses;
    const m = cs.find((c) => c.id === 'gyo_math_6')!;
    expect(m.schedule.map((s) => s.day)).toEqual(['월', '수']);
    expect(m.schedule[0]).toMatchObject({ start: '16:00', end: '17:30' });
    const s = cs.find((c) => c.id === 'gyo_sci_6')!;
    expect(s.schedule).toEqual([{ day: '토', start: '17:00', end: '19:30' }]);
  });
});

const COL_W = 30; // 1달 폭
const BAR_H = 34;

describe('fitLabel', () => {
  it('넉넉하면 한 줄 13px', () => {
    const r = fitLabel('KMO 대수', 6 * COL_W, BAR_H);
    expect(r).toEqual({ lines: ['KMO 대수'], fontSize: 13, abbreviated: false });
  });
  it('한 줄에 안 들어가면 공백에서 두 줄로 나눈다 (고등수학 및 정보 총정리 · 3달)', () => {
    const r = fitLabel('고등수학 및 정보 총정리', 3 * COL_W, BAR_H);
    expect(r.abbreviated).toBe(false);
    expect(r.lines).toHaveLength(2);
    expect(r.lines.join(' ')).toBe('고등수학 및 정보 총정리');
    expect(r.fontSize).toBeGreaterThanOrEqual(8);
  });
  it('두 줄로도 안 들어가면 마지막 단어만 남기고 줄임말 표시 (1달 블록)', () => {
    expect(fitLabel('영재학교 파이널 면접', COL_W, BAR_H)).toMatchObject({ lines: ['면접'], abbreviated: true });
    expect(fitLabel('과학고 파이널 면담', 1.5 * COL_W, BAR_H)).toMatchObject({ lines: ['면담'], abbreviated: true });
  });
  it('과정에 줄임말(short)이 있으면 마지막 단어 대신 그것을 쓰고, 천체·유전 특강처럼 같은 크기 두 줄로 적는다', () => {
    expect(fitLabel('물리화학 사고력 특강', 1.5 * COL_W, BAR_H)).toMatchObject({ lines: ['특강'], abbreviated: true });
    const astro = fitLabel('천체 특강', 1.5 * COL_W, BAR_H);
    const physchem = fitLabel('물리화학 사고력 특강', 1.5 * COL_W, BAR_H, '물화특강');
    expect(astro.lines).toEqual(['천체', '특강']);
    expect(physchem).toMatchObject({ lines: ['물화', '특강'], abbreviated: true });
    expect(physchem.fontSize).toBe(astro.fontSize);
  });
  it('공백 없는 긴 이름은 가운데에서 두 줄로 나눈다', () => {
    const r = fitLabel('중등심화과학', 2 * COL_W, BAR_H);
    expect(r.lines).toEqual(['중등심', '화과학']);
    expect(r.abbreviated).toBe(false);
  });
});

describe('mergePlans — 로드맵 표시 종료', () => {
  it('영재학교 기본값은 중3 11월까지', () => {
    expect(mergePlans(undefined).영재학교.roadmapEnd).toEqual({ grade: '중3', month: 11, half: false });
  });
  it('이전 버전 저장본(roadmapEnd 없음)에는 기본값을 채운다', () => {
    const old = mergePlans(undefined);
    const saved = { ...old, 영재학교: { phases: old.영재학교.phases, milestones: old.영재학교.milestones } };
    expect(mergePlans(saved).영재학교.roadmapEnd).toEqual({ grade: '중3', month: 11, half: false });
    expect(mergePlans(saved).과학고.roadmapEnd).toBeUndefined();
  });
  it('관리 화면에서 끈 것(null)은 저장했다 다시 열어도 꺼진 채다', () => {
    const off = mergePlans(undefined);
    off.영재학교.roadmapEnd = null;
    expect(mergePlans(JSON.parse(JSON.stringify(off))).영재학교.roadmapEnd).toBeNull();
  });
});
