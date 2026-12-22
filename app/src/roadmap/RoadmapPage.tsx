// src/roadmap/RoadmapPage.tsx — 입시 상담 로드맵 화면(academy-schedule-generator 의 상담 페이지를 탭 하나로 옮긴 것)
// 과정·여정 데이터(store)는 App 이 Firestore 'sync/roadmap' 문서와 동기화해서 내려준다.
// 학생 탭의 학생을 고르면 이름·학년이 채워지고, 그 학생의 상담 상태(목표 학교·이동·추가/제거·레인·분리·다시 듣기)는
// store.consults[학생 id] 에 자동 저장된다(로그인 시 기기 간 동기화). 학생을 고르지 않으면 이 화면 안에서만 유지되고,
// 어느 쪽이든 JSON 파일로 저장/불러오기 할 수 있다.
import { useEffect, useMemo, useRef, useState } from 'react';
import ConsultForm, { ConsultInfo } from './components/ConsultForm';
import RemainingRoadmap from './components/RemainingRoadmap';
import MonthlyTimetable from './components/MonthlyTimetable';
import JourneySummary from './components/JourneySummary';
import ExportBar from './components/ExportBar';
import Select from '../components/Select';
import { type Student, todayStr } from '../lib/assessment';
import { gradeChanges } from '../lib/gradeUp';
import { sortStudents } from '../lib/studentOrder';
import {
  Course,
  CourseRange,
  GRADES,
  Grade,
  MATH_GYO_SEQUENCE,
  SCI_GYO_SEQUENCE,
  TimeSlot,
  Track,
  TRACKS,
  defaultHiddenIds,
  posToEndYM,
  posToStartYM,
  ymLabel,
} from './data/roadmap';
import { journeySummary, nowIndex, remainingCourses, sameRange, sameSchedule, sessionKey, withStudentEdits } from './lib/logic';
import { ConsultState, StoreData } from './lib/store';
import { ImportedConsult, consultFromFile, parseConsultFile } from './lib/consultFile';

/** 상담 월 = 오늘의 실제 월(미래로 바꾸지 않음) */
const THIS_MONTH = new Date().getMonth() + 1;

const DEFAULT_MATH_IDX = MATH_GYO_SEQUENCE.indexOf('중3-2학기');
const DEFAULT_SCI_IDX = SCI_GYO_SEQUENCE.indexOf('중2-2학기');

const DEFAULT_CONSULT: ConsultInfo = {
  studentName: '',
  grade: '중1',
  month: THIS_MONTH,
  mathIdx: DEFAULT_MATH_IDX,
  sciIdx: DEFAULT_SCI_IDX,
};

/** 학생 탭의 학년 문자열('중1' 등)을 로드맵 학년으로. 로드맵 범위(초5~중3) 밖이면 null */
const toRoadmapGrade = (g: string | undefined): Grade | null => (g && (GRADES as string[]).includes(g) ? (g as Grade) : null);
/** 학생 탭의 목표 고등학교 첫 항목이 로드맵 학교이면 그것으로 */
const toTrack = (schools: string[] | undefined): Track | null => {
  const hit = (schools ?? []).find((s) => (TRACKS as string[]).includes(s));
  return hit ? (hit as Track) : null;
};

interface Props {
  store: StoreData;
  setStore: (next: StoreData) => void;
  /** 학생 탭의 학생 목록(이름·학년·목표 학교). 여기서 고르면 이름·학년이 채워지고 상담 상태가 학생에 붙어 저장된다 */
  students: Student[];
  studentId: string;
  setStudentId: (id: string) => void;
}

export default function RoadmapPage({ store, setStore, students, studentId, setStudentId }: Props) {
  const storeRef = useRef(store);
  storeRef.current = store;
  /**
   * 과정 데이터 저장은 모두 이것을 거친다. 화면이 다시 그려지기 전에 연달아 고쳐도 앞의 것이
   * 사라지지 않도록 storeRef 를 바로 새 값으로 바꾼다. 전에는 바꾸지 않아서, 시간표에서 짝 수업
   * (월·수)을 함께 옮기면 끌던 블록의 이동이 짝의 이동에 덮여 제자리로 돌아갔다(2026-12-22 고침).
   */
  const commitStore = (next: StoreData) => {
    storeRef.current = next;
    setStore(next);
  };
  const updateCourses = (fn: (courses: Course[]) => Course[]) => commitStore({ ...storeRef.current, courses: fn(storeRef.current.courses) });

  const student = students.find((s) => s.id === studentId);
  /** 상담 상태를 저장하는 키. 학생을 고르지 않았을 때도 '_' 에 자동 저장해 다시 열면 이어진다 */
  const studentKey = studentId || '_';

  const [info, setInfo] = useState<ConsultInfo>(DEFAULT_CONSULT);
  const [track, setTrack] = useState<Track>('영재학교');
  const [shifts, setShifts] = useState<Record<string, number>>({});
  const [slotOverrides, setSlotOverrides] = useState<Record<string, TimeSlot>>({});
  /** 이 학생만의 수업 시간(과정 id → 수업 전체) */
  const [schedules, setSchedules] = useState<Record<string, TimeSlot[]>>({});
  /** 이 학생만의 기간(과정 id → 시작·종료) */
  const [ranges, setRanges] = useState<Record<string, CourseRange>>({});
  const [hidden, setHidden] = useState<string[]>(() => defaultHiddenIds(store.courses));
  const [mathLaneCount, setMathLaneCount] = useState(1);
  const [unlinked, setUnlinked] = useState<string[]>([]);
  const setUnlinkedFor = (id: string, v: boolean) =>
    setUnlinked((u) => (v ? (u.includes(id) ? u : [...u, id]) : u.filter((x) => x !== id)));
  const [forced, setForced] = useState<string[]>([]);
  const setForcedFor = (id: string, v: boolean) =>
    setForced((f) => (v ? (f.includes(id) ? f : [...f, id]) : f.filter((x) => x !== id)));

  /** 고등학생이 되었는가. 로드맵은 중3 까지라, 전에는 고1 로 올린 학생이 중1 로 나왔다 */
  const finished = /^고/.test(student?.grade ?? '');
  /** 3월이 지났는데 학년을 아직 올리지 않아 로드맵이 1년 전으로 나오는가 */
  const gradeStale = !!student && gradeChanges([student], todayStr()).length > 0;

  /** 학생 정보에서 학년을 알 수 없을 때(학생 미선택, 고1 등)만 이 화면에서 고른 학년을 기억한다 */
  const ownGrade = toRoadmapGrade(student?.grade) ? undefined : info.grade;

  /** 현재 상담 상태를 학생에 붙여 저장할 형태로 */
  const toConsultState = (): ConsultState => ({
    track,
    mathIdx: info.mathIdx,
    sciIdx: info.sciIdx,
    shifts,
    slotOverrides,
    schedules,
    ranges,
    hidden,
    mathLaneCount,
    unlinked,
    forced,
    ...(ownGrade ? { grade: ownGrade } : {}),
    updatedAt: new Date().toISOString(),
  });
  const applyConsultState = (c: ConsultState | undefined, s: Student | undefined, courses: Course[]) => {
    setTrack(c?.track ?? toTrack(s?.targetSchools) ?? '영재학교');
    setInfo({
      studentName: s?.name ?? '',
      grade: toRoadmapGrade(s?.grade) ?? c?.grade ?? '중1',
      month: THIS_MONTH,
      mathIdx: c?.mathIdx ?? DEFAULT_MATH_IDX,
      sciIdx: c?.sciIdx ?? DEFAULT_SCI_IDX,
    });
    setShifts(c?.shifts ?? {});
    setSlotOverrides(c?.slotOverrides ?? {});
    setSchedules(c?.schedules ?? {});
    setRanges(c?.ranges ?? {});
    setHidden(c?.hidden ?? defaultHiddenIds(courses));
    setMathLaneCount(c?.mathLaneCount ?? 1);
    setUnlinked(c?.unlinked ?? []);
    setForced(c?.forced ?? []);
  };

  /**
   * 저장된 상담 상태 찾기. 학생 id 키가 없으면 "name:이름" 키를 찾는다 —
   * 예전 상담 JSON을 학생 id 없이 옮겨 넣을 때 이름으로 저장해 두면, 학생을 고르는 순간 그 학생에 붙는다.
   */
  const nameKey = (s: Student | undefined) => (s ? `name:${s.name.trim()}` : undefined);
  const savedFor = (key: string, s: Student | undefined): ConsultState | undefined => {
    const consults = storeRef.current.consults ?? {};
    const nk = nameKey(s);
    return consults[key] ?? (nk ? consults[nk] : undefined);
  };
  // 학생을 고르면: 이전 학생의 상태를 바로 저장하고, 새 학생의 저장된 상태(없으면 학생 정보로 기본값)를 편다
  const persistNow = (id: string, state: ConsultState) => {
    const cur = storeRef.current;
    const consults = { ...(cur.consults ?? {}), [id]: state };
    // 학생 id로 저장되면 이름 키는 더 필요 없다
    const nk = id !== '_' ? nameKey(students.find((x) => x.id === id)) : undefined;
    if (nk && nk in consults) delete consults[nk];
    commitStore({ ...cur, consults });
  };
  const pickStudent = (id: string) => {
    if (studentId !== id && !finished) persistNow(studentKey, toConsultState());
    setStudentId(id);
    const s = students.find((x) => x.id === id);
    applyConsultState(savedFor(id || '_', s), s, storeRef.current.courses);
  };
  // 처음 열 때(또는 다른 화면에서 고른 학생이 있을 때) 저장된 상태를 편다
  const openedFor = useRef<string | null>(null);
  useEffect(() => {
    if (openedFor.current === studentKey) return;
    openedFor.current = studentKey;
    applyConsultState(savedFor(studentKey, student), student, store.courses);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentKey]);
  // 학생 탭에서 이름·학년을 고치면 따라간다
  useEffect(() => {
    if (!student) return;
    setInfo((i) => ({ ...i, studentName: student.name, grade: toRoadmapGrade(student.grade) ?? i.grade }));
  }, [student?.name, student?.grade]); // eslint-disable-line react-hooks/exhaustive-deps

  // 상담 상태가 바뀌면 (학생이 골라져 있을 때) 잠시 뒤 학생에 붙여 저장. 저장된 것과 같으면 쓰지 않는다
  const stateKey = JSON.stringify({ track, m: info.mathIdx, s: info.sciIdx, shifts, slotOverrides, schedules, ranges, hidden, mathLaneCount, unlinked, forced, g: ownGrade });
  /** 아직 저장하지 않은 변경. 화면을 떠날 때 저장한다 */
  const pendingSave = useRef<(() => void) | null>(null);
  const firstRun = useRef(true);
  useEffect(() => {
    // 처음 한 번은 저장된 상태를 펴기 전의 기본값이다. 이것으로 저장된 상태를 덮지 않는다
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    // 고등학생은 로드맵을 펴지 않는다. 중3 까지 짜 둔 것을 그대로 보관한다
    if (finished) return;
    const saved = savedFor(studentKey, student);
    const savedKey = saved
      ? JSON.stringify({
          track: saved.track,
          m: saved.mathIdx,
          s: saved.sciIdx,
          shifts: saved.shifts,
          slotOverrides: saved.slotOverrides,
          schedules: saved.schedules ?? {},
          ranges: saved.ranges ?? {},
          hidden: saved.hidden,
          mathLaneCount: saved.mathLaneCount,
          unlinked: saved.unlinked,
          forced: saved.forced,
          g: ownGrade && saved.grade,
        })
      : null;
    pendingSave.current = null;
    if (savedKey === stateKey) return;
    const save = () => {
      pendingSave.current = null;
      persistNow(studentKey, toConsultState());
    };
    pendingSave.current = save;
    const t = window.setTimeout(save, 400);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stateKey, studentKey]);
  // 고치자마자 다른 화면으로 가거나 새로고침해도 마지막 변경이 남게 한다
  useEffect(() => {
    const flush = () => pendingSave.current?.();
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, []);

  /** 초기화: 이 학생의 상담 상태만. 공통 과정·시간·단계는 로드맵 관리의 [기본값 복원]에서 되돌린다 */
  const resetStudent = () => {
    if (
      !confirm(
        `${student ? `${student.name} 학생의 로드맵을` : '학생을 고르지 않고 쓴 로드맵을'} 초기화할까요?\n\n목표 학교, 완료 진도, 블록 이동·기간·수업 시간, 추가하거나 뺀 과목이 처음 상태로 돌아갑니다.\n\n다른 학생의 로드맵과 [로드맵 관리]에서 고친 공통 과정·시간은 그대로 남습니다.`
      )
    )
      return;
    const consults = { ...(storeRef.current.consults ?? {}) };
    delete consults[studentKey];
    const nk = nameKey(student);
    if (nk) delete consults[nk];
    commitStore({ ...storeRef.current, consults });
    applyConsultState(undefined, student, storeRef.current.courses);
  };

  const atIdx = useMemo(() => nowIndex(info.grade, info.month), [info.grade, info.month]);
  const progress = useMemo(
    () => ({ mathCurrent: info.mathIdx + 1, sciCurrent: info.sciIdx + 1, forced }),
    [info.mathIdx, info.sciIdx, forced]
  );

  /** 이 학생의 시간·기간을 얹은 과정. store.courses(공통)는 로드맵 관리에서만 고친다 */
  const studentCourses = useMemo(
    () => withStudentEdits(store.courses, { schedules, ranges, slotOverrides }),
    [store.courses, schedules, ranges, slotOverrides]
  );
  const visibleCourses = useMemo(() => studentCourses.filter((c) => !hidden.includes(c.id)), [studentCourses, hidden]);

  // ── 이 학생의 수업 시간·기간 ─────────────────────────────────
  // 이 화면에서 고친 시각과 기간은 이 학생에게만 적용한다(2026-12-22 원장님 말씀).
  // 전에는 과정 데이터를 고쳐 그 과정을 듣는 모든 학생의 것이 바뀌었다.
  const setSessionSlot = (courseId: string, sessionIdx: number, slot: TimeSlot) =>
    setSchedules((own) => {
      const cur = own[courseId] ?? visibleCourses.find((c) => c.id === courseId)?.schedule;
      return cur ? { ...own, [courseId]: cur.map((s, i) => (i === sessionIdx ? { ...slot } : s)) } : own;
    });
  /** 팝업 저장: 수업 시간은 이 학생에게만, 담당 선생님은 과정 데이터에 */
  const saveCourseEdit = (course: Course) => {
    const before = visibleCourses.find((c) => c.id === course.id);
    if (!before) return;
    if (!sameSchedule(before.schedule, course.schedule)) setSchedules((own) => ({ ...own, [course.id]: course.schedule }));
    if (before.teacher !== course.teacher) updateCourses((cs) => cs.map((c) => (c.id === course.id ? { ...c, teacher: course.teacher } : c)));
  };
  /** 이 학생만의 시간이나 기간을 지우고 공통을 따르게 한다 */
  const followCommon = (courseId: string, what: 'time' | 'range') => {
    if (what === 'range') {
      setRanges(({ [courseId]: _own, ...rest }) => rest);
      return;
    }
    setSchedules(({ [courseId]: _own, ...rest }) => rest);
    // 예전 상담 파일의 이동값이 남아 있으면 함께 지운다
    const keys = (store.courses.find((c) => c.id === courseId)?.schedule ?? []).map((_, i) => sessionKey(courseId, i));
    setSlotOverrides((s) => (keys.some((k) => k in s) ? Object.fromEntries(Object.entries(s).filter(([k]) => !keys.includes(k))) : s));
  };
  /** 공통과 다르게 쓰는 과정이면 그 공통 값. 같은 것은 비운다 */
  const commonOf = (courseId: string): { time?: TimeSlot[]; range?: CourseRange } => {
    const common = store.courses.find((c) => c.id === courseId);
    const mine = studentCourses.find((c) => c.id === courseId);
    if (!common || !mine) return {};
    return {
      time: sameSchedule(common.schedule, mine.schedule) ? undefined : common.schedule,
      range: sameRange(common, mine) ? undefined : { start: common.start, end: common.end },
    };
  };
  const plan = store.plans[track];
  const journey = useMemo(
    () => journeySummary(visibleCourses, plan, track, atIdx, shifts, progress),
    [visibleCourses, plan, track, atIdx, shifts, progress]
  );

  const exportRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const mathProgress = info.mathIdx < 0 ? '없음' : MATH_GYO_SEQUENCE[info.mathIdx];
  const sciProgress = info.sciIdx < 0 ? '없음' : SCI_GYO_SEQUENCE[info.sciIdx];
  const today = new Date().toLocaleDateString('ko-KR');
  const remaining = remainingCourses(visibleCourses, track, atIdx, shifts, forced);
  const firstExam = journey.milestones[0];

  // ── 불러오기 (예전 academy-schedule-generator 상담 JSON 파일 호환) ─────────────
  // 저장은 버튼 없이 자동(학생별 상담 상태 → store.consults). 과정·여정 데이터는 로드맵 관리의 JSON 내보내기로 백업한다.
  /**
   * 예전 상담 파일 열기(여러 개 가능). 파일마다 이름이 같은 학생에게 붙이고, 파일에 있던 과정·기간·시간은
   * 그 학생에게만 적용한다. 공통 과정과 다른 학생은 바뀌지 않는다.
   */
  const loadFiles = async (files: File[]) => {
    const found: (ImportedConsult & { key: string; registered: boolean })[] = [];
    const failed: string[] = [];
    for (const f of files) {
      try {
        const got = consultFromFile(parseConsultFile(await f.text()), storeRef.current.courses);
        const same = students.filter((s) => s.name.trim() === got.name);
        const target = same.find((s) => s.id === studentId) ?? (same.length === 1 ? same[0] : undefined);
        if (!target && same.length > 1) throw new Error(`이름이 같은 학생이 ${same.length}명입니다. 그 학생을 먼저 고른 뒤 이 파일만 다시 여세요`);
        const key = target?.id ?? (got.name ? `name:${got.name}` : studentKey);
        if (found.some((x) => x.key === key)) throw new Error('같은 학생의 파일을 두 개 골랐습니다. 하나만 고르세요');
        found.push({ ...got, key, registered: !!target });
      } catch (e) {
        failed.push(`· ${f.name}: ${(e as Error).message}`);
      }
    }
    const failedText = failed.length ? `\n\n열지 못한 파일\n${failed.join('\n')}` : '';
    if (!found.length) {
      alert(`불러오지 못했습니다.${failedText}`);
      return;
    }
    const line = (x: (typeof found)[number]) => {
      const at = storeRef.current.consults?.[x.key]?.updatedAt;
      const notes = [
        at ? `지금 로드맵은 ${new Date(at).toLocaleDateString('ko-KR')}에 저장된 것` : '',
        x.registered || !x.name ? '' : '학생 탭에 아직 없음. 같은 이름으로 등록하면 붙습니다',
        x.missing.length ? `지금 과정 목록에 없어 빠지는 과목: ${x.missing.join(', ')}` : '',
      ].filter(Boolean);
      return `· ${x.name || '이름 없음'}${notes.length ? ` (${notes.join(' / ')})` : ''}`;
    };
    if (
      !confirm(
        `${found.length}명의 로드맵을 파일 내용으로 바꿀까요?\n\n${found.map(line).join('\n')}\n\n파일에 있던 과목·기간·수업 시간이 그 학생에게만 적용되고, 그 뒤에 생긴 과목은 '추가 과목'에 접어 둡니다. 이 학생들의 지금 로드맵은 파일 내용으로 덮입니다. 다른 학생과 공통 과정은 바뀌지 않습니다.${failedText}`
      )
    )
      return;
    const consults = { ...(storeRef.current.consults ?? {}) };
    for (const x of found) {
      if (x.registered) delete consults[`name:${x.name}`];
      consults[x.key] = x.state;
    }
    commitStore({ ...storeRef.current, consults });
    const here = found.find((x) => x.key === studentKey);
    if (here) applyConsultState(here.state, student, storeRef.current.courses);
    else if (found.length === 1 && found[0].registered) pickStudent(found[0].key);
    alert(`${found.length}명의 로드맵을 불러왔습니다.`);
  };

  const studentOptions = [
    { value: '', label: '학생 미선택' },
    ...sortStudents(students).map((s) => ({ value: s.id, label: s.name, note: [s.school, s.grade].filter(Boolean).join(' ') })),
  ];
  const savedAt = savedFor(studentKey, student)?.updatedAt;

  const studentPick = (
    <div className="chip student-pick" title="학생 탭에 등록된 학생">
      <span className="k">학생</span>
      <Select value={studentId} onChange={pickStudent} options={studentOptions} label="학생 선택" searchable placeholder="학생 선택" />
    </div>
  );

  if (finished && student) {
    return (
      <div className="rm rm-page">
        <section className="hero no-print">
          <div className="hero-l">
            <div className="eyebrow">Roadmap · {student.grade}</div>
            <h2>{student.name} 학생 · 중학교 과정 마침</h2>
            <div className="chip-bar">{studentPick}</div>
            <p className="muted">
              로드맵은 중3까지 다룹니다. 이 학생의 학년은 {student.grade}입니다. 중학교 때 짜 둔 로드맵은 지우지 않고 보관합니다.
            </p>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="rm rm-page">
      <input
        ref={fileRef}
        type="file"
        multiple
        accept="application/json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) loadFiles(files);
        }}
      />

      {/* 히어로: 큰 제목 + 입력 칩 + 버튼 */}
      <section className="hero no-print">
        <div className="hero-l">
          <div className="eyebrow">Roadmap · {track}</div>
          <h2>
            {info.studentName ? `${info.studentName} 학생의 ` : ''}
            {track} 로드맵
          </h2>
          <div className="chip-bar">
            {/* 학생 탭의 학생 고르기 — 고르면 이름·학년이 채워지고 상담 상태가 학생에 붙어 저장된다 */}
            {studentPick}
            <ConsultForm value={info} onChange={setInfo} />
            <div className="seg" role="radiogroup" aria-label="목표 학교">
              <span className="k">목표</span>
              {TRACKS.map((t) => (
                <button key={t} type="button" role="radio" aria-checked={track === t} className={track === t ? 'on' : ''} onClick={() => setTrack(t)}>
                  {t}
                </button>
              ))}
            </div>
          </div>
          {gradeStale && (
            <p className="grade-stale">
              학년이 아직 지난 학년도({info.grade})라 로드맵이 1년 전으로 나옵니다. [학생] 화면 맨 위의 [새 학년으로 올리기]를 눌러 주세요.
            </p>
          )}
          {journey.milestones.length > 0 && (
            <div className="chip-bar exam-bar">
              {journey.milestones.map((m) => (
                <span key={m.name} className="chip stat" title={`${m.name}까지`}>
                  ◆ {m.name} · {ymLabel(Math.floor(m.pos))} {m.half ? '중순' : '초'} · <b>{m.monthsLeft < 1 ? '이번 달' : `${m.monthsLeft}개월`}</b>
                </span>
              ))}
              <span className="chip ghost" title="상담 상태는 자동 저장됩니다(학생별 · 로그인 시 기기 간 동기화)">
                {savedAt ? `자동 저장됨 · ${new Date(savedAt).toLocaleString('ko-KR')}` : '상담 상태는 자동 저장됩니다'}
              </span>
            </div>
          )}
        </div>
        <div className="hero-r">
          <button onClick={() => fileRef.current?.click()} title="예전에 저장한 상담 파일을 엽니다. 여러 학생을 한꺼번에 고를 수 있고, 파일의 학생에게만 적용됩니다">
            📂 불러오기
          </button>
          <button onClick={resetStudent} title="이 학생의 로드맵만 처음 상태로">
            ↺ 초기화
          </button>
          <ExportBar targetRef={exportRef} />
        </div>
      </section>

      <div className="export-region" ref={exportRef}>
        {/* 인쇄/PNG용 요약 헤더 */}
        <div className="export-summary">
          <h2>
            {info.studentName && (
              <>
                <b>{info.studentName}</b> 학생 ·{' '}
              </>
            )}
            {track} 준비 로드맵
          </h2>
          {/* 적어 두지 않은 칸은 밑줄로 남겨 손으로 적는다(리포트의 상담 카드와 같다) */}
          {student && (
            <dl className="es-student">
              {[
                ['학교', student.school],
                ['학년', student.grade],
                ['학생 전화번호', student.contact],
                ['학부모 전화번호', student.parentContact],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd className={value?.trim() ? undefined : 'blank'}>{value?.trim()}</dd>
                </div>
              ))}
            </dl>
          )}
          <p>
            현재 {info.grade} {info.month}월 · 수학 진도 {mathProgress} 완료 · 과학 진도 {sciProgress} 완료
            {firstExam ? ` · ${firstExam.name}까지 ${firstExam.monthsLeft}개월` : ''}
            <span className="gen-date"> · 상담일 {today}</span>
          </p>
        </div>

        <section className="card hero-card">
          <div className="card-head">
            <span className="eyebrow">Roadmap</span>
            <h2>
              {track} 합격까지 남은 과목
              <span className="muted">
                · {remaining.length}개 과정 · {plan.phases.length}단계
              </span>
            </h2>
          </div>
          <div className="roadmap-scroll">
            <RemainingRoadmap
              courses={visibleCourses}
              form={info}
              track={track}
              plan={plan}
              atIdx={atIdx}
              shifts={shifts}
              onShiftChange={(id, shift) => setShifts((s) => ({ ...s, [id]: shift }))}
              onCourseRange={(id, r) => setRanges((own) => ({ ...own, [id]: { start: posToStartYM(r.startPos), end: posToEndYM(r.endPos) } }))}
              onCourseChange={saveCourseEdit}
              commonOf={commonOf}
              onFollowCommon={followCommon}
              onHide={(id) => {
                setHidden((h) => (h.includes(id) ? h : [...h, id]));
                setForcedFor(id, false);
              }}
              hiddenCourses={studentCourses.filter((c) => hidden.includes(c.id))}
              onShow={(id) => setHidden((h) => h.filter((x) => x !== id))}
              forced={forced}
              onForcedChange={setForcedFor}
              mathLaneCount={mathLaneCount}
              onMathLaneCountChange={setMathLaneCount}
              unlinked={unlinked}
              onUnlinkedChange={setUnlinkedFor}
            />
          </div>
          <JourneySummary summary={journey} />
        </section>

        <section className="card">
          <div className="card-head">
            <span className="eyebrow">Timetable</span>
            <h2>월별 시간표</h2>
          </div>
          <MonthlyTimetable
            courses={visibleCourses}
            progress={progress}
            track={track}
            atIdx={atIdx}
            shifts={shifts}
            onSessionSlot={setSessionSlot}
            onCourseChange={saveCourseEdit}
            commonOf={commonOf}
            onFollowCommon={followCommon}
            onHideCourse={(id) => setHidden((h) => (h.includes(id) ? h : [...h, id]))}
            unlinked={unlinked}
            onUnlinkedChange={setUnlinkedFor}
          />
        </section>
      </div>

      <footer className="app-footer no-print">
        <small>
          목표 학교 1곳 기준 · 남은 과목만 표시 · 블록 클릭 = 선택(시작·종료월 표시), 선택된 블록 다시 클릭 = 편집 팝업 · 이 화면에서 고친 것은 그 학생에게만 적용되고 자동 저장됩니다
          · 모든 학생의 공통 과정·시간·단계·시험은 [로드맵 관리]에서 수정
        </small>
      </footer>
    </div>
  );
}
