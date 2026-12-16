import { CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import { ask, notify } from '../lib/notice';
import { setLeaveGuard } from '../lib/leaveGuard';
import {
  AssessmentData,
  Axis,
  Mark,
  Result,
  fmtPoints,
  halfOf,
  hasAxis,
  isEssay,
  makeMark,
  newId,
  pointsOf,
  DEFAULT_RETAKE_SCALE,
  advancedGap,
  basicGap,
  retakeCheck,
  scaleOf,
  scoreOf,
  showsVerdicts,
  statsForResult,
  todayStr,
} from '../lib/assessment';
import { sortExams } from '../lib/examOrder';
import { useSessionState } from '../lib/sessionState';
import { sortStudents } from '../lib/studentOrder';
import { rateTag } from './TypeRadar';
import ConfirmDialog from './ConfirmDialog';
import Select from './Select';
import DatePicker from './DatePicker';

interface Props {
  data: AssessmentData;
  setData: (d: AssessmentData) => void;
  /** 고른 학생. [학생] · [리포트] 와 함께 쓴다(App 이 들고 있다). */
  studentId: string;
  setStudentId: (id: string) => void;
}

// 칸에 담기는 값은 '득점'이다. 객관식은 0 아니면 배점,
// 주관식은 그 사이 아무 값이나 올 수 있다. null은 미입력.
type Cell = number | null;

// 한 시험에서 읽어 내는 세 가지 축
const AXES: { key: Axis; label: string }[] = [
  { key: 'type', label: '유형' },
  { key: 'unit', label: '단원' },
  { key: 'level', label: '난이도' },
];
const AXIS_LABEL: Record<Axis, string> = { type: '유형', unit: '단원', level: '난이도' };

/**
 * 채점 칸에 함께 적는 정답(2026-12-16 원장님 말씀). 채점하면서 해설지를 따로 펴지
 * 않게 한다.
 *
 * 칸이 좁아(넓을 때 111px) 객관식은 선지 번호만 적는다. 학생이 고른 번호와 견주면
 * 되기 때문이다. 주관식은 답을 그대로 적고, 칸을 넘으면 '…' 로 줄인다. 눌러서
 * 온전한 답을 본다. 과학 영재성평가는 답이 문단이라 거의 늘 눌러 보게 된다.
 */
function answerOf(q: { answer?: string; format?: string }): { short: string; full: string } | null {
  const full = (q.answer ?? '').replace(/`/g, '').trim();
  if (!full) return null;
  const choice = full.match(/^[①②③④⑤](?:\s*,\s*[①②③④⑤])*/);
  return { short: q.format !== '주관식' && choice ? choice[0] : full, full };
}

/** 문항 번호를 읽기 좋게 잇는다. 너무 길면 뒤를 접어 창이 길어지지 않게 한다. */
function listNos(nos: number[], max = 24): string {
  if (nos.length <= max) return nos.join(', ') + '번';
  return nos.slice(0, max).join(', ') + `번 외 ${nos.length - max}문항`;
}

export default function GradingPanel({ data, setData, studentId, setStudentId }: Props) {
  // 학생은 [학생] · [리포트] 와 같은 학생이다. [학생]에서 고르고 [채점]으로 오면
  // 그 학생이 잡혀 있어 시험지만 고르면 된다(2026-10-14 원장님 말씀).
  //
  // 시험지는 그 학생에게 고른 것만 남긴다. 학생이 바뀌면(여기서든 다른 화면에서든)
  // 처음처럼 비운다. 고른 학생 · 시험지는 F5 로 새로 불러와도 남는다. 입력하던
  // 칸은 남지 않는다(저장하기 전에는 새로고침할 때 한 번 묻는다).
  const [examPick, setExamPick] = useSessionState('grading.examFor', { examId: '', studentId: '' });
  const examId = examPick.studentId === studentId ? examPick.examId : '';
  const setExamId = (id: string) => setExamPick({ examId: id, studentId });
  const [cells, setCells] = useState<Record<number, Cell>>({});
  const [date, setDate] = useState(todayStr());
  const [axis, setAxis] = useState<Axis>('type');
  const [askDelete, setAskDelete] = useState(false);
  /** 온전한 정답을 펼쳐 보는 문항 번호. 칸의 정답을 누르면 열린다. */
  const [ansOpen, setAnsOpen] = useState<number | null>(null);
  /** 정답 창을 화면 위에 띄우나. 누른 칸이 화면 아래쪽이면 위에 띄워 그 칸을 가리지 않는다. */
  const [ansTop, setAnsTop] = useState(false);

  const exam = data.exams.find((e) => e.id === examId);

  const existing = useMemo(
    () => data.results.find((r) => r.studentId === studentId && r.examId === examId),
    [data.results, studentId, examId]
  );

  // 학생·시험이 바뀌면 기존 채점을 불러오고, 없으면 빈칸으로 시작한다.
  //
  // 클라우드에서 자료가 새로 오면(다른 선생님이 다른 학생을 저장해도) 시험지와 채점
  // 객체가 내용은 같아도 새 객체로 바뀐다. 객체로 지켜보면 그때마다 칸을 다시 불러와
  // 입력하던 O · X 가 지워졌다(2026-12-16 고침). 이 학생 · 이 시험지의 저장된 채점
  // 내용이 실제로 바뀔 때만 다시 불러온다.
  const examKey = exam ? `${exam.id}|${exam.questions.map((q) => q.no).join(',')}` : '';
  const savedKey = existing ? `${existing.date}|${JSON.stringify(existing.marks)}` : '';
  useEffect(() => {
    if (!exam) {
      setCells({});
      return;
    }
    const map: Record<number, Cell> = {};
    exam.questions.forEach((q) => (map[q.no] = null));
    if (existing) {
      existing.marks.forEach((m) => (map[m.no] = m.earned));
      setDate(existing.date);
    } else {
      setDate(todayStr());
    }
    setCells(map);
    setAnsOpen(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentId, examKey, savedKey]);

  // 펼친 정답은 Esc 로도 닫는다
  useEffect(() => {
    if (ansOpen === null) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setAnsOpen(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ansOpen]);

  // 같은 값을 다시 누르면 미입력으로 되돌린다(O를 잘못 눌렀을 때 지우는 길).
  const setCell = (no: number, v: number) => setCells((c) => ({ ...c, [no]: c[no] === v ? null : v }));

  /** 저장된 채점(없으면 빈칸)을 지금 칸과 같은 모양으로 펼친 것. */
  const savedCells = useMemo(() => {
    const map: Record<number, Cell> = {};
    if (!exam) return map;
    exam.questions.forEach((q) => (map[q.no] = null));
    existing?.marks.forEach((m) => (map[m.no] = m.earned));
    return map;
  }, [exam, existing]);

  /** 저장한 것과 다른 입력이 있는가. 이것이 있으면 화면을 떠나기 전에 묻는다. */
  const dirty = !!exam && exam.questions.some((q) => (cells[q.no] ?? null) !== (savedCells[q.no] ?? null));
  const entered = exam ? exam.questions.filter((q) => cells[q.no] !== null && cells[q.no] !== undefined).length : 0;

  /**
   * 입력을 버려도 되는지 묻는다. 저장을 누르지 않으면 아무 데도 남지 않으므로
   * 칸을 바꾸는 길, 지우는 단추, 화면을 떠나는 길 모두 여기를 지난다.
   */
  const okToDiscard = async () => {
    if (!dirty) return true;
    return ask('저장하지 않은 채점이 있습니다', `${entered}문항을 입력했고 아직 저장하지 않았습니다.`, {
      detail: '지금 옮기면 입력한 것이 사라집니다. 남기려면 [아니요]를 누르고 [채점 저장]을 먼저 누르세요.',
      yesLabel: '예, 버립니다',
    });
  };

  // 위 메뉴로 다른 화면에 갈 때 App 이 이 함수를 먼저 부른다.
  useEffect(() => {
    setLeaveGuard(dirty ? okToDiscard : null);
    return () => setLeaveGuard(null);
  });

  /*
   * 새로고침과 탭 닫기도 못 하게 한다.
   *
   * 이 창만은 앱이 그릴 수 없다. 브라우저가 직접 띄우고 글귀도 브라우저가
   * 정해서, 우리가 적은 말은 나오지 않는다. 그래도 30문항이 말없이 날아가는
   * 것보다는 낫다. 크롬은 preventDefault 와 returnValue 를 둘 다 봐야 띄운다.
   */
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const setAll = async (v: 'full' | 'zero' | 'clear') => {
    if (!exam) return;
    if (entered > 0) {
      const ok = await ask(
        v === 'clear' ? '입력한 채점을 지웁니다' : '입력한 채점을 덮어씁니다',
        v === 'clear'
          ? `${entered}문항을 지웁니다.`
          : `${entered}문항에 넣은 것을 모두 ${v === 'full' ? 'O' : 'X'} 로 바꿉니다.`,
        { yesLabel: '예' }
      );
      if (!ok) return;
    }
    const map: Record<number, Cell> = {};
    exam.questions.forEach((q) => {
      map[q.no] = v === 'clear' ? null : v === 'full' ? pointsOf(q) : 0;
    });
    setCells(map);
  };

  const marks: Mark[] = exam
    ? exam.questions
        .filter((q) => cells[q.no] !== null && cells[q.no] !== undefined)
        .map((q) => makeMark(q, cells[q.no] as number))
    : [];
  const answered = marks.length;
  // 아직 O도 X도 누르지 않은 문항. 화면에도 표시하고 저장할 때도 묻는다.
  const blankNos = exam
    ? exam.questions.filter((q) => cells[q.no] === null || cells[q.no] === undefined).map((q) => q.no)
    : [];
  const score = scoreOf(marks);
  const stats = exam ? statsForResult(exam, marks, axis) : [];
  // 학원 기준 판정. 리포트에는 안 들어가고 이 화면에서만 본다.
  const retakeScale = data.retakeScale ?? DEFAULT_RETAKE_SCALE;
  // 영재성평가에는 세 판정을 쓰지 않는다. 까닭은 showsVerdicts() 에 적어 두었다.
  const 판정있음 = !!exam && showsVerdicts(exam);
  const retake = 판정있음 ? retakeCheck(exam!, marks, retakeScale) : null;
  // 재수강 판정은 난이도를 둘로만 가른다. 양 끝을 얼마나 놓쳤는지는 따로 본다.
  const basic = 판정있음 ? basicGap(exam!, marks) : null;
  const gap = 판정있음 ? advancedGap(exam!, marks) : null;
  const fullPoints = exam ? exam.questions.reduce((a, q) => a + pointsOf(q), 0) : 0;
  // 세 칸 채점 시험지인가. 과학 영재성평가처럼 전부 서술형인 시험지가 이것을 쓴다.
  const threeWay = exam?.grading === 'half';
  // 채점 격자. 번호를 세로로 매기고 한 세로줄에 넣을 문항 수를 정해 둔다
  // (2026-10-06 원장님 말씀). 넓을 때는 두 칸 채점 5문항(30문항이면 여섯 줄),
  // 세 칸 채점 8문항(32문항이면 네 줄), 휴대폰처럼 좁을 때는 10문항이다.
  // 넓고 좁음은 styles.css 의 .ox-wrap 이 칸이 놓인 자리의 폭으로 가른다.
  const oxCount = exam?.questions.length ?? 0;
  const oxPerWide = threeWay ? 8 : 5;
  const oxPerNarrow = 10;
  const oxVars = {
    '--rows-w': oxPerWide,
    '--cols-w': Math.max(1, Math.ceil(oxCount / oxPerWide)),
    '--rows-n': oxPerNarrow,
    '--cols-n': Math.max(1, Math.ceil(oxCount / oxPerNarrow)),
  } as CSSProperties;

  const save = async () => {
    if (!studentId || !exam) {
      notify('채점 저장', '학생과 시험지를 모두 고르세요.');
      return;
    }
    // 빈 문항이 있으면 어느 문항인지 보여주고 한 번 묻는다. 빈 채로 저장하면
    // 그 문항은 없는 셈이 되어 정답률이 실제보다 높게 나온다.
    if (blankNos.length > 0) {
      const ok = await ask('채점이 덜 되었습니다', `${blankNos.length}문항이 비어 있습니다. 그래도 저장할까요?`, {
        detail: `비어 있는 문항
${listNos(blankNos)}

빈 문항은 저장되지 않고, 입력한 문항만으로 점수를 냅니다.`,
        yesLabel: '예, 저장합니다',
      });
      if (!ok) return;
    }
    const res: Result = { id: existing?.id ?? newId('res'), studentId, examId, date, marks };
    const others = data.results.filter((r) => !(r.studentId === studentId && r.examId === examId));
    setData({ ...data, results: [...others, res] });
    notify('채점 저장', '채점을 저장했습니다.');
  };

  /** 불러온 채점 결과를 지운다. 화면의 입력칸도 같이 비워 다시 저장되지 않게 한다. */
  const removeSaved = () => {
    if (!existing || !exam) return;
    setData({ ...data, results: data.results.filter((r) => r.id !== existing.id) });
    const map: Record<number, Cell> = {};
    exam.questions.forEach((q) => (map[q.no] = null));
    setCells(map);
    setDate(todayStr());
    setAskDelete(false);
  };

  // 저장된 채점을 불러왔는데 빈 문항이 있으면 한 번 알려 준다. 같은 학생·시험지를
  // 보고 있는 동안에는 다시 뜨지 않는다. 저장할 때마다 또 뜨면 성가시다.
  const toldFor = useRef('');
  useEffect(() => {
    if (!exam || !existing) return;
    const key = `${studentId}|${examId}`;
    if (toldFor.current === key) return;
    toldFor.current = key;
    const done = new Set(existing.marks.map((m) => m.no));
    const left = exam.questions.filter((q) => !done.has(q.no)).map((q) => q.no);
    if (left.length === 0) return;
    notify(
      '채점이 덜 된 시험지입니다',
      `${exam.title} · ${existing.date} 채점에 ${left.length}문항이 비어 있습니다.`,
      `비어 있는 문항
${listNos(left)}`
    );
  }, [exam, existing, studentId, examId]);

  const canGrade = data.students.length > 0 && data.exams.length > 0;

  return (
    <div className="assess-pane">
      {askDelete && existing && exam && (
        <ConfirmDialog
          title="채점 결과 삭제"
          message={`${exam.title} · ${existing.date} 채점 결과를 삭제할까요?`}
          detail="화면의 입력칸도 같이 비워집니다. 되돌릴 수 없습니다."
          onYes={removeSaved}
          onNo={() => setAskDelete(false)}
        />
      )}
      <div className="screen-head">
        <div>
          <h1>채점 입력</h1>
          <p className="muted">
            {threeWay
              ? '문항마다 O · △ · X 중 하나를 누르면 됩니다. △ 는 배점의 절반입니다.'
              : '문항마다 O나 X만 누르면 됩니다. 주관식도 같습니다. 배점을 다 받으면 O, 답이 틀렸으면 X입니다.'}
          </p>
        </div>
      </div>

      {!canGrade ? (
        <p className="muted">
          먼저 [학생]과 [시험지]를 등록하세요.
          {data.students.length === 0 && ' 등록된 학생이 없습니다.'}
          {data.exams.length === 0 && ' 등록된 시험지가 없습니다.'}
        </p>
      ) : (
        <div className="grade-layout">
          <div className="assess-card">
            <div className="assess-row wrap">
              <label className="assess-field">
                학생
                {/* 이름을 쳐서 찾는다. 목록은 가나다 차례이고, 동명이인을 가리도록
                    학교와 학년을 곁에 적는다. 학생이 바뀌면 시험지는 저절로 비워진다. */}
                <Select
                  label="학생"
                  searchable
                  placeholder="이름을 입력하세요"
                  value={studentId}
                  onChange={async (v) => {
                    if (await okToDiscard()) setStudentId(v);
                  }}
                  options={sortStudents(data.students).map((s) => ({
                    value: s.id,
                    label: s.name,
                    note: [s.school, s.grade].filter(Boolean).join(' '),
                  }))}
                />
              </label>
              <label className="assess-field">
                시험지
                <Select
                  label="시험지"
                  value={examId}
                  onChange={async (v) => {
                    if (await okToDiscard()) setExamId(v);
                  }}
                  disabled={!studentId}
                  options={sortExams(data.exams).map((ex) => ({
                    value: ex.id,
                    label: ex.title,
                    note: `${ex.questions.length}문항`,
                  }))}
                />
              </label>
              <label className="assess-field">
                응시일
                <DatePicker label="응시일" value={date} onChange={setDate} />
              </label>
              {existing && (
                <span className="assess-row" style={{ alignSelf: 'flex-end', gap: 8 }}>
                  <span className="assess-badge">저장된 채점</span>
                  <button className="del-btn mini" onClick={() => setAskDelete(true)}>
                    채점 결과 삭제
                  </button>
                </span>
              )}
            </div>

            {/* 두 칸 다 고르기 전에는 어느 차례인지 말해 준다. */}
            {!studentId && <p className="muted" style={{ marginTop: 12 }}>먼저 학생을 선택하세요.</p>}
            {studentId && !exam && (
              <p className="muted" style={{ marginTop: 12 }}>
                채점할 시험지를 선택하세요.
              </p>
            )}

            {exam && (
              <>
                <div className="assess-row grade-tools">
                  <button className="mini" onClick={() => setAll('full')}>
                    전체 O
                  </button>
                  <button className="mini" onClick={() => setAll('zero')}>
                    전체 X
                  </button>
                  <button className="mini ghost" onClick={() => setAll('clear')}>
                    초기화
                  </button>
                  {threeWay && <span className="muted ox-hint">△ 는 배점의 절반입니다</span>}
                  <span style={{ marginLeft: 'auto' }} />
                  <button className="primary mini" onClick={save} disabled={answered === 0}>
                    채점 저장
                  </button>
                </div>

                {/* 번호는 세로로 매긴다. 한 세로줄의 문항 수와 줄 수를 넘겨 주면
                    CSS 가 줄마다 위에서 아래로 채운다(oxVars). */}
                <div className="ox-wrap">
                <div className={`ox-grid ${threeWay ? 'three' : ''}`} style={oxVars}>
                  {exam.questions.map((q, i) => {
                    const v = cells[q.no];
                    const pts = pointsOf(q);
                    const ans = answerOf(q);
                    return (
                      <div
                        key={q.no}
                        /* 한 문항도 안 누른 처음에는 표시하지 않는다. 서른 개가
                           모두 켜지면 '안 누른 것'을 짚어 주는 뜻이 사라진다.
                           band-w · band-n 은 넓을 때 · 좁을 때 짝수째 세로줄이다
                           (6~10, 16~20 / 11~20). 바탕을 깔아 세는 자리를 잃지
                           않게 한다. */
                        className={`ox-item ${isEssay(q) ? 'essay' : ''} ${
                          entered > 0 && (v === null || v === undefined) ? 'blank' : ''
                        } ${Math.floor(i / oxPerWide) % 2 === 1 ? 'band-w' : ''} ${
                          Math.floor(i / oxPerNarrow) % 2 === 1 ? 'band-n' : ''
                        }`}
                      >
                        <span className="ox-no">{q.no}</span>
                        <span className="ox-btns">
                          <button
                            className={`ox-o ${v === pts ? 'on' : ''}`}
                            onClick={() => setCell(q.no, pts)}
                            aria-label={`${q.no}번 ${q.type} 맞음`}
                            aria-pressed={v === pts}
                          >
                            O
                          </button>
                          {threeWay && (
                            <button
                              className={`ox-h ${v === halfOf(q) ? 'on' : ''}`}
                              onClick={() => setCell(q.no, halfOf(q))}
                              aria-label={`${q.no}번 ${q.type} 절반`}
                              aria-pressed={v === halfOf(q)}
                            >
                              △
                            </button>
                          )}
                          <button
                            className={`ox-x ${v === 0 ? 'on' : ''}`}
                            onClick={() => setCell(q.no, 0)}
                            aria-label={`${q.no}번 ${q.type} 틀림`}
                            aria-pressed={v === 0}
                          >
                            X
                          </button>
                        </span>
                        {ans && (
                          <button
                            type="button"
                            className={`ox-ans ${ansOpen === q.no ? 'on' : ''}`}
                            title={ans.full}
                            aria-label={`${q.no}번 정답 ${ans.full}`}
                            onClick={(e) => {
                              setAnsTop(e.clientY > window.innerHeight / 2);
                              setAnsOpen(ansOpen === q.no ? null : q.no);
                            }}
                          >
                            {ans.short}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                </div>

                {/* 누른 칸의 온전한 정답. 화면에 붙여 띄워 30번을 눌러도 보인다. 누른 칸과
                    반대쪽(위 · 아래)에 띄워 그 칸의 O · X 를 가리지 않는다. */}
                {ansOpen !== null &&
                  (() => {
                    const q = exam.questions.find((x) => x.no === ansOpen);
                    const ans = q && answerOf(q);
                    if (!ans) return null;
                    return (
                      <div className={`ans-panel ${ansTop ? 'top' : ''}`} role="dialog" aria-label={`${ansOpen}번 정답`}>
                        <div className="ans-head">
                          <b>{ansOpen}번 정답</b>
                          <button className="del" onClick={() => setAnsOpen(null)} title="닫기 (Esc)">
                            ✕
                          </button>
                        </div>
                        <p>{ans.full}</p>
                      </div>
                    );
                  })()}
              </>
            )}
          </div>

          {exam && (
            <aside className="grade-side">
              <div className="assess-scorebar">
                <div className="lbl">입력 중인 점수</div>
                {/* 큰 숫자는 시험지 만점을 기준으로 한 득점이다. 퍼센트는 적지 않는다.
                    아직 안 누른 문항이 있으면 그만큼 낮게 나오는데, 아래 '남음' 줄이 그것을 말해 준다.
                    한 문항도 안 눌렀을 때는 0 이 아니라 — 로 둔다. 0 은 다 틀렸다는 뜻으로 읽힌다. */}
                <div className="assess-row" style={{ alignItems: 'baseline', gap: 6 }}>
                  <span className="big">{entered === 0 ? '—' : fmtPoints(score.earned)}</span>
                  <span style={{ fontSize: 17, fontWeight: 500, color: 'var(--navy-pale)' }}>
                    / {fmtPoints(fullPoints)}점
                  </span>
                </div>
                {entered === 0 ? (
                  <div style={{ fontSize: 13, color: 'var(--navy-soft)', marginTop: 5 }}>
                    아직 입력한 문항이 없습니다
                  </div>
                ) : (
                  <>
                    <div style={{ fontSize: 13, color: 'var(--navy-soft)', marginTop: 5 }}>
                      맞은 문제 수 {score.correct}/{exam.questions.length}
                    </div>
                    {blankNos.length === 0 ? (
                      <div style={{ fontSize: 13, color: 'var(--navy-soft)', marginTop: 3 }}>
                        {exam.questions.length}문항 모두 입력 완료
                      </div>
                    ) : (
                      <div className="sb-blank">
                        <b>{blankNos.length}문항 남음</b>
                        <span>{listNos(blankNos, 12)}</span>
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="assess-card grow">
                <div className="tally-head">
                  <h3>집계</h3>
                  {/* 단원·난이도를 적어 둔 시험지에서만 그 축이 나온다 */}
                  <span className="axis-tabs">
                    {AXES.filter((a) => a.key === 'type' || hasAxis(exam, a.key)).map((a) => (
                      <button
                        key={a.key}
                        className={axis === a.key ? 'on' : ''}
                        onClick={() => setAxis(a.key)}
                        aria-pressed={axis === a.key}
                      >
                        {a.label}
                      </button>
                    ))}
                  </span>
                </div>
                {stats.length === 0 ? (
                  <p className="hint">O/X를 입력하면 {AXIS_LABEL[axis]}별로 집계됩니다.</p>
                ) : (
                  <div className="tally">
                    {stats.map((s) => (
                      <div key={s.type} className="tally-row">
                        <span className="t">{s.type}</span>
                        {/* 옆의 %는 문항 개수로 잰 정답률, 여기는 배점까지 반영한 득점이다. */}
                        <span className="c">
                          {fmtPoints(s.earned)}/{fmtPoints(s.points)}점
                        </span>
                        <span className="p">{Math.round(s.rate * 100)}%</span>
                        {/* 강점·보완 선은 시험지마다 다르다. 영재성평가는 70·30 이다. */}
                        <span className="g">{rateTag(s.rate, scaleOf(exam)).label}</span>
                      </div>
                    ))}
                  </div>
                )}
                {/* 판정은 켜짐·꺼짐만 보여준다. 점수를 적어 두면 바로 위 점수 상자의
                    점수와 서로 다른 값이라 어느 쪽이 학생 점수인지 헷갈린다. */}
                {(retake || basic || gap) && (
                  <div className="verdicts">
                    {retake && <span className={`verdict ${!retake.pass ? 'on' : ''}`}>재수강 권장</span>}
                    {basic && <span className={`verdict ${basic.short ? 'on' : ''}`}>기초 미흡</span>}
                    {gap && <span className={`verdict ${gap.short ? 'on' : ''}`}>심화 미흡</span>}
                  </div>
                )}
              </div>

            </aside>
          )}
        </div>
      )}
    </div>
  );
}
