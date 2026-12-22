// src/roadmap/lib/consultFile.ts — 예전 상담 앱(academy-schedule-generator)에서 저장한 학생 파일을 이 앱의 상담 상태로 옮긴다
//
// 예전 파일에는 그 학생을 상담할 때 쓰던 과정 목록(기간·수업 시간)이 통째로 들어 있다. 그 내용은 그 학생에게만
// 적용하고(schedules·ranges), 모든 학생의 공통 과정은 건드리지 않는다. 전에는 파일을 열면 공통 과정이 파일 것으로
// 바뀌어 다른 학생의 기간과 시간까지 달라졌다(2026-12-22 고침).
import {
  Course,
  CourseRange,
  Grade,
  MATH_GYO_SEQUENCE,
  SCI_GYO_MID_SEQUENCE,
  SCI_GYO_SEQUENCE,
  TimeSlot,
  Track,
  endPos,
  mathLaneOf,
  startPos,
  visibleForTrack,
} from '../data/roadmap';
import { sessionKey } from './logic';
import { ConsultState } from './store';

export interface ConsultFile {
  courses: Course[];
  consult: {
    info: { studentName: string; grade: Grade; mathIdx: number; sciIdx: number };
    track: Track;
    shifts?: Record<string, number> | null;
    slotOverrides?: Record<string, TimeSlot> | null;
    hidden?: string[] | null;
    mathLaneCount?: number | null;
    unlinked?: string[] | null;
    forced?: string[] | null;
  };
}

export function parseConsultFile(text: string): ConsultFile {
  let parsed: Partial<ConsultFile> | null;
  try {
    parsed = JSON.parse(text) as Partial<ConsultFile> | null;
  } catch {
    throw new Error('JSON 파일이 아닙니다');
  }
  if (!parsed?.consult?.info || !Array.isArray(parsed.courses)) {
    throw new Error('학생 상담 파일이 아닙니다. 과목 설정 파일은 [로드맵 관리]의 [JSON 가져오기]에서 여세요');
  }
  return parsed as ConsultFile;
}

/** 예전 앱의 과학 교과 순서. 지금은 물리 → 화학 → 통합과학이다 */
const OLD_SCI_SEQUENCE = [...SCI_GYO_MID_SEQUENCE, '통합과학', '물리', '화학'];

/** 진도에 따라 놓이는 교과 레인의 블록마다, 앞 블록들의 길이를 더한 자리(오늘 = 0) */
function laneBases(list: Course[], seqOf: (c: Course) => number): Map<string, number> {
  const rank = (c: Course) => (seqOf(c) === -1 ? 1e9 : seqOf(c));
  let acc = 0;
  return new Map(
    [...list]
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
      .map((c) => {
        const base = acc;
        acc += Math.max(0.5, endPos(c.end) - startPos(c.start));
        return [c.id, base] as [string, number];
      })
  );
}

export interface ImportedConsult {
  name: string;
  state: ConsultState;
  /** 파일의 로드맵에는 있었는데 지금 공통 과정 목록에 없는 과목 이름 */
  missing: string[];
}

/** 파일 한 개를 지금 과정 목록(courses)에 맞춘 상담 상태로 바꾼다. courses 는 바꾸지 않는다 */
export function consultFromFile(file: ConsultFile, courses: Course[]): ImportedConsult {
  const { info, track } = file.consult;
  const shifts = file.consult.shifts ?? {};
  const overrides = file.consult.slotOverrides ?? {};
  const fileHidden = new Set(file.consult.hidden ?? []);
  const fileForced = file.consult.forced ?? [];
  const fileIds = new Set(file.courses.map((c) => c.id));

  // ── 파일의 과정 ↔ 지금 과정 ──
  // 교과는 이름으로 찾는다. 과학 고등 과목은 순서가 바뀌면서 같은 id 가 다른 과목을 가리키기 때문이다.
  // '전체' 특강은, 그 뒤에 목표 학교 전용으로 따로 생긴 같은 이름의 과정이 있으면 그쪽에 붙인다
  const findNow = (fc: Course): Course | undefined => {
    const byId = courses.find((c) => c.id === fc.id);
    if (fc.track === '공통') {
      const same = (c: Course) => c.track === '공통' && c.subject === fc.subject && mathLaneOf(c) === mathLaneOf(fc);
      return courses.find((c) => same(c) && c.name === fc.name) ?? (byId && same(byId) && !file.courses.some((x) => x.track === '공통' && same(x) && x.name === byId.name) ? byId : undefined);
    }
    const now = byId ?? courses.find((c) => c.track === fc.track && c.subject === fc.subject && c.name === fc.name);
    if (now?.track !== '전체') return now;
    return courses.find((c) => c.track === track && c.name === now.name && !fileIds.has(c.id)) ?? now;
  };
  const pairs: { fc: Course; now: Course }[] = [];
  const missing: string[] = [];
  const shownInFile = (fc: Course) => !fileHidden.has(fc.id) && (fc.track === '공통' || visibleForTrack(fc, track, fileForced));
  for (const fc of file.courses) {
    const now = findNow(fc);
    if (now && !pairs.some((p) => p.now.id === now.id)) pairs.push({ fc, now });
    else if (shownInFile(fc)) missing.push(fc.name);
  }

  // ── 기간·수업 시간: 파일에 있던 과정은 모두 파일 것으로 ──
  const schedules: Record<string, TimeSlot[]> = {};
  const ranges: Record<string, CourseRange> = {};
  const hidden = new Set<string>();
  const forced = new Set<string>();
  const unlinked: string[] = [];
  for (const { fc, now } of pairs) {
    schedules[now.id] = fc.schedule.map((s, i) => {
      const { day, start, end } = overrides[sessionKey(fc.id, i)] ?? s;
      return { day, start, end };
    });
    ranges[now.id] = { start: { ...fc.start }, end: { ...fc.end } };
    if (fileForced.includes(fc.id)) forced.add(now.id);
    if (file.consult.unlinked?.includes(fc.id)) unlinked.push(now.id);
    if (fileHidden.has(fc.id)) hidden.add(now.id);
    else if (now.track !== '공통') {
      const was = shownInFile(fc);
      const willBe = visibleForTrack(now, track);
      if (was && !willBe) forced.add(now.id); // 지금은 다른 학교 기본인 과정
      if (!was && willBe) hidden.add(now.id); // 파일에서는 다른 학교 과정이라 보이지 않던 것
    }
  }
  // 파일을 저장한 뒤에 생긴 과정은 '추가 과목'에 접어 둔다
  const mapped = new Set(pairs.map((p) => p.now.id));
  for (const c of courses) if (!mapped.has(c.id)) hidden.add(c.id);

  // ── 진도 ──
  const oldSci = file.courses.some((c) => c.id === 'gyo_sci_6' && c.name === '통합과학');
  const sciSeq = oldSci ? OLD_SCI_SEQUENCE : SCI_GYO_SEQUENCE;
  let sciIdx = info.sciIdx;
  if (oldSci && info.sciIdx === 7) sciIdx = SCI_GYO_SEQUENCE.indexOf('통합과학'); // 예전 '물리학/화학'까지 = 세 과목 모두 끝
  if (oldSci && info.sciIdx === 6) {
    // 예전 '통합과학'까지 = 물리·화학은 아직. 지금 순서로는 나타낼 수 없어 통합과학만 접어 둔다
    sciIdx = SCI_GYO_MID_SEQUENCE.length - 1;
    for (const { now } of pairs) if (now.track === '공통' && now.subject === '과학' && now.name === '통합과학') hidden.add(now.id);
  }

  // ── 블록 이동(shift) ──
  // 특화는 기간에서 얼마나 옮겼는지라 그대로 쓴다. 교과는 레인에서 앞 블록들 다음 자리를 기준으로 옮긴 양이라,
  // 순서가 바뀐 과학은 기준 자리가 달라진다. 파일에서 놓여 있던 자리가 그대로 나오도록 다시 계산한다
  const newShifts: Record<string, number> = {};
  for (const { fc, now } of pairs) if (shifts[fc.id]) newShifts[now.id] = shifts[fc.id];
  const laneKey = (c: Course) => (c.subject === '수학' ? mathLaneOf(c) : c.subject);
  const seqOf = (c: Course, sci: string[]) => (c.subject === '수학' ? MATH_GYO_SEQUENCE : sci).indexOf(c.name);
  const inLane = pairs.filter(({ fc, now }) => {
    if (fc.track !== '공통' || hidden.has(now.id)) return false;
    const seq = seqOf(now, SCI_GYO_SEQUENCE);
    const byProgress = now.subject !== '수학' || mathLaneOf(now) === '교과';
    return !byProgress || seq === -1 || seq > (now.subject === '수학' ? info.mathIdx : sciIdx) || forced.has(now.id);
  });
  for (const key of new Set(inLane.map(({ now }) => laneKey(now)))) {
    const lane = inLane.filter(({ now }) => laneKey(now) === key);
    const before = laneBases(lane.map(({ fc }) => fc), (c) => seqOf(c, sciSeq));
    const after = laneBases(lane.map(({ fc, now }) => ({ ...now, start: fc.start, end: fc.end })), (c) => seqOf(c, SCI_GYO_SEQUENCE));
    for (const { fc, now } of lane) {
      const shift = before.get(fc.id)! + (shifts[fc.id] ?? 0) - after.get(now.id)!;
      if (shift) newShifts[now.id] = shift;
      else delete newShifts[now.id];
    }
  }

  return {
    name: info.studentName.trim(),
    missing,
    state: {
      track,
      mathIdx: info.mathIdx,
      sciIdx,
      shifts: newShifts,
      slotOverrides: {},
      schedules,
      ranges,
      hidden: [...hidden],
      mathLaneCount: file.consult.mathLaneCount ?? 1,
      unlinked,
      forced: [...forced],
      grade: info.grade,
      updatedAt: new Date().toISOString(),
    },
  };
}
