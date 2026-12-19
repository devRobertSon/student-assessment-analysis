// src/roadmap/RoadmapPage.tsx — 입시 상담 로드맵 화면(academy-schedule-generator 의 상담 페이지를 탭 하나로 옮긴 것)
// 과정·여정 데이터(store)는 App 이 Firestore 'sync/roadmap' 문서와 동기화해서 내려준다.
// 학생별 상담 상태(목표 학교·이동·추가/제거·레인·분리·다시 듣기)는 이 화면 안에만 있고 JSON 파일로 저장/불러오기 한다.
import { useMemo, useRef, useState } from 'react';
import ConsultForm, { ConsultInfo } from './components/ConsultForm';
import RemainingRoadmap from './components/RemainingRoadmap';
import MonthlyTimetable from './components/MonthlyTimetable';
import JourneySummary from './components/JourneySummary';
import ExportBar from './components/ExportBar';
import {
  Course,
  MATH_GYO_SEQUENCE,
  SCI_GYO_SEQUENCE,
  TimeSlot,
  Track,
  TRACKS,
  TrackPlan,
  defaultHiddenIds,
  posToEndYM,
  posToStartYM,
  ymLabel,
} from './data/roadmap';
import { journeySummary, nowIndex, remainingCourses } from './lib/logic';
import { StoreData, defaultStore, mergePlans } from './lib/store';

/** 상담 월 = 오늘의 실제 월(미래로 바꾸지 않음) */
const THIS_MONTH = new Date().getMonth() + 1;

const DEFAULT_CONSULT: ConsultInfo = {
  studentName: '',
  grade: '중1',
  month: THIS_MONTH,
  mathIdx: MATH_GYO_SEQUENCE.indexOf('중3-2학기'),
  sciIdx: SCI_GYO_SEQUENCE.indexOf('중2-2학기'),
};

/** 저장/불러오기 파일 형식: 과정·여정 데이터 + 이 학생의 상담 상태 (academy-schedule-generator 와 같은 형식) */
interface SavedFile {
  version: 1;
  courses: Course[];
  plans?: Record<Track, TrackPlan>;
  consult?: {
    info: ConsultInfo;
    track: Track;
    shifts: Record<string, number>;
    slotOverrides: Record<string, TimeSlot>;
    hidden: string[];
    mathLaneCount?: number;
    unlinked?: string[];
    forced?: string[];
    viewIdx?: number; // 구버전 호환용
  };
}

interface Props {
  store: StoreData;
  setStore: (next: StoreData) => void;
}

export default function RoadmapPage({ store, setStore }: Props) {
  const updateCourses = (fn: (courses: Course[]) => Course[]) => setStore({ ...store, courses: fn(store.courses) });

  const [info, setInfo] = useState<ConsultInfo>(DEFAULT_CONSULT);
  const [track, setTrack] = useState<Track>('영재학교');
  const [shifts, setShifts] = useState<Record<string, number>>({});
  const [slotOverrides, setSlotOverrides] = useState<Record<string, TimeSlot>>({});
  const [hidden, setHidden] = useState<string[]>(() => defaultHiddenIds(store.courses));
  const [mathLaneCount, setMathLaneCount] = useState(1);
  const [unlinked, setUnlinked] = useState<string[]>([]);
  const setUnlinkedFor = (id: string, v: boolean) =>
    setUnlinked((u) => (v ? (u.includes(id) ? u : [...u, id]) : u.filter((x) => x !== id)));
  const [forced, setForced] = useState<string[]>([]);
  const setForcedFor = (id: string, v: boolean) =>
    setForced((f) => (v ? (f.includes(id) ? f : [...f, id]) : f.filter((x) => x !== id)));

  const resetAll = () => {
    if (
      !confirm(
        '초기화할까요?\n\n· 학생 상담 상태(블록 이동, 추가/제거, 레인, 세션 분리, 다시 듣기)를 지웁니다\n· 과정·수업 시간·입시 단계 데이터를 앱 기본값으로 되돌립니다 (로드맵 관리에서 고친 내용도 지워지며, 로그인 중이면 다른 기기에도 반영됩니다)\n\n저장한 JSON 파일은 그대로 남습니다.'
      )
    )
      return;
    const def = defaultStore();
    setStore(def);
    setInfo(DEFAULT_CONSULT);
    setTrack('영재학교');
    setShifts({});
    setSlotOverrides({});
    setHidden(defaultHiddenIds(def.courses));
    setMathLaneCount(1);
    setUnlinked([]);
    setForced([]);
  };

  const atIdx = useMemo(() => nowIndex(info.grade, info.month), [info.grade, info.month]);
  const progress = useMemo(
    () => ({ mathCurrent: info.mathIdx + 1, sciCurrent: info.sciIdx + 1, forced }),
    [info.mathIdx, info.sciIdx, forced]
  );

  const visibleCourses = useMemo(() => store.courses.filter((c) => !hidden.includes(c.id)), [store.courses, hidden]);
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

  // ── 저장 / 불러오기 (JSON 파일) ─────────────────────────
  const saveFile = () => {
    const data: SavedFile = {
      version: 1,
      courses: store.courses,
      plans: store.plans,
      consult: { info, track, shifts, slotOverrides, hidden, mathLaneCount, unlinked, forced },
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `상담_${info.studentName || '학생'}_${track}_${stamp}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const loadFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as Partial<SavedFile>;
      if (!Array.isArray(parsed.courses)) throw new Error('courses 배열이 없습니다');
      setStore({ courses: parsed.courses, plans: mergePlans(parsed.plans) });
      const c = parsed.consult;
      if (c) {
        setInfo({ ...c.info, month: THIS_MONTH }); // 상담 월은 항상 오늘 기준
        setTrack(c.track);
        setShifts(c.shifts ?? {});
        setSlotOverrides(c.slotOverrides ?? {});
        setHidden(c.hidden ?? []);
        setMathLaneCount(c.mathLaneCount ?? 1);
        setUnlinked(c.unlinked ?? []);
        setForced(c.forced ?? []);
      }
      alert('불러왔습니다.');
    } catch (e) {
      alert('파일을 읽지 못했습니다: ' + (e as Error).message);
    }
  };

  return (
    <div className="rm rm-page">
      <input
        ref={fileRef}
        type="file"
        accept="application/json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) loadFile(f);
          e.target.value = '';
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
          {journey.milestones.length > 0 && (
            <div className="chip-bar exam-bar">
              {journey.milestones.map((m) => (
                <span key={m.name} className="chip stat" title={`${m.name}까지`}>
                  ◆ {m.name} · {ymLabel(Math.floor(m.pos))} {m.half ? '중순' : '초'} · <b>{m.monthsLeft < 1 ? '이번 달' : `${m.monthsLeft}개월`}</b>
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="hero-r">
          <button className="primary" onClick={saveFile}>
            💾 저장
          </button>
          <button onClick={() => fileRef.current?.click()}>📂 불러오기</button>
          <button onClick={resetAll} title="학생 상담 상태와 과정 데이터를 기본값으로">
            ↺ 초기화
          </button>
          <ExportBar targetRef={exportRef} />
        </div>
      </section>

      <div className="export-region" ref={exportRef}>
        {/* 인쇄/PNG용 요약 헤더 */}
        <div className="export-summary">
          <h2>
            {info.studentName ? `${info.studentName} 학생 · ` : ''}
            {track} 준비 로드맵
          </h2>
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
              onCourseRange={(id, r) =>
                updateCourses((cs) => cs.map((c) => (c.id === id ? { ...c, start: posToStartYM(r.startPos), end: posToEndYM(r.endPos) } : c)))
              }
              onCourseChange={(course) => updateCourses((cs) => cs.map((c) => (c.id === course.id ? course : c)))}
              onHide={(id) => {
                setHidden((h) => (h.includes(id) ? h : [...h, id]));
                setForcedFor(id, false);
              }}
              hiddenCourses={store.courses.filter((c) => hidden.includes(c.id))}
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
            slotOverrides={slotOverrides}
            onSessionMove={(key, courseId, sessionIdx, slot) => {
              updateCourses((cs) =>
                cs.map((c) => (c.id === courseId ? { ...c, schedule: c.schedule.map((s, i) => (i === sessionIdx ? { ...slot } : s)) } : c))
              );
              setSlotOverrides((s) => {
                if (!(key in s)) return s;
                const { [key]: _drop, ...rest } = s;
                return rest;
              });
            }}
            onSessionResize={(key, courseId, sessionIdx, slot) => {
              updateCourses((cs) =>
                cs.map((c) =>
                  c.id === courseId
                    ? { ...c, schedule: c.schedule.map((s, i) => (i === sessionIdx ? { ...s, start: slot.start, end: slot.end } : s)) }
                    : c
                )
              );
              setSlotOverrides((s) => (s[key] ? { ...s, [key]: { ...s[key], start: slot.start, end: slot.end } } : s));
            }}
            onCourseChange={(course) => updateCourses((cs) => cs.map((c) => (c.id === course.id ? course : c)))}
            onHideCourse={(id) => setHidden((h) => (h.includes(id) ? h : [...h, id]))}
            unlinked={unlinked}
            onUnlinkedChange={setUnlinkedFor}
          />
        </section>
      </div>

      <footer className="app-footer no-print">
        <small>목표 학교 1곳 기준 · 남은 과목만 표시 · 블록 클릭 = 선택(시작·종료월 표시), 선택된 블록 다시 클릭 = 편집 팝업 · 과정·단계·시험은 [로드맵 관리] 탭에서도 수정</small>
      </footer>
    </div>
  );
}
