import { ReactNode, useEffect, useState } from 'react';
import { AssessmentData, Student, todayStr } from '../lib/assessment';
import { GRADES, GradeChange, applyGradeUp, gradeChanges, raisedCount, schoolToFix, schoolYear, undoGradeUp } from '../lib/gradeUp';
import { ask } from '../lib/notice';
import { compareStudents, sortStudents } from '../lib/studentOrder';

/**
 * [학생] 맨 위의 '새 학년으로 올리기' 띠와 창.
 *
 * 3월이 되어 학년이 지난 학년도에 머문 학생이 있을 때만 나온다. 학부모님과 같이 보는
 * 화면이라 띠에는 몇 명인지만 적고, 이름은 단추를 눌러 연 창에서만 보인다.
 */
export default function GradeUp({
  data,
  setData,
  onPick,
}: {
  data: AssessmentData;
  setData: (d: AssessmentData) => void;
  onPick: (id: string) => void;
}) {
  const [open, setOpen] = useState<'raise' | 'schools' | null>(null);
  const today = todayStr();
  const changes = gradeChanges(data.students, today);
  const log = data.gradeUp;
  const schools = schoolToFix(data);

  const undo = async () => {
    if (
      await ask('학년 되돌리기', '학년을 올리기 전으로 되돌릴까요?', {
        detail: '그 뒤에 학년을 따로 고친 학생은 그대로 둡니다.',
        yesLabel: '예, 되돌립니다',
      })
    ) {
      setData(undoGradeUp(data));
    }
  };

  return (
    <>
      {changes.length > 0 ? (
        <div className="grade-up" role="status">
          <p>
            <b>{schoolYear(today)}학년도가 되었습니다.</b> 학생 {changes.length}명의 학년이 아직 지난 학년도입니다.
          </p>
          <button className="primary mini" onClick={() => setOpen('raise')}>
            새 학년으로 올리기
          </button>
        </div>
      ) : (
        log && (
          <div className="grade-up done" role="status">
            <p>
              {log.at.split('-').slice(1).map(Number).join('월 ')}일에 학생 {raisedCount(log)}명을 새 학년으로 올렸습니다.
            </p>
            {schools.length > 0 && (
              <button className="mini" onClick={() => setOpen('schools')}>
                학교를 고칠 학생 {schools.length}명
              </button>
            )}
            <button className="mini ghost" onClick={() => void undo()}>
              되돌리기
            </button>
            <button className="mini ghost" onClick={() => setData({ ...data, gradeUp: undefined })} title="이 안내를 지웁니다. 지우면 한꺼번에 되돌릴 수 없습니다">
              안내 닫기
            </button>
          </div>
        )
      )}

      {open === 'raise' && changes.length > 0 && (
        <RaiseBox
          changes={changes}
          year={schoolYear(today)}
          onClose={() => setOpen(null)}
          onRaise={(ids) => {
            const next = applyGradeUp(data, ids, today);
            setData(next);
            setOpen(schoolToFix(next).length ? 'schools' : null);
          }}
        />
      )}
      {open === 'schools' && schools.length > 0 && (
        <Box title="학교를 고칠 학생" hint={`${schools.length}명`} onClose={() => setOpen(null)}>
          <p className="hint counsel-guide">
            중학교나 고등학교에 새로 들어간 학생입니다. 이름을 누르면 그 학생으로 갑니다. [학생 정보]에서 학교를 고치면 이
            명단에서 빠집니다.
          </p>
          <div className="gu-list">
            <div className="gu-names">
              {sortStudents(schools).map((s) => (
                <button
                  key={s.id}
                  className="gu-name"
                  onClick={() => {
                    setOpen(null);
                    onPick(s.id);
                  }}
                >
                  <NameOf s={s} />
                  <i>{s.grade}</i>
                </button>
              ))}
            </div>
          </div>
        </Box>
      )}
    </>
  );
}

function NameOf({ s }: { s: Student }) {
  return (
    <span>
      <b>{s.name}</b>
      {s.school && <em>{s.school}</em>}
    </span>
  );
}

function Box({ title, hint, onClose, children }: { title: string; hint: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  // 바깥을 눌러서는 닫지 않는다. 명단에서 고른 것이 잘못 누른 한 번에 사라진다
  return (
    <div className="pick-back">
      <div className="counsel-box gu-box" role="dialog" aria-label={title}>
        <div className="pick-head">
          <b>{title}</b>
          <span className="hint">{hint}</span>
          <span style={{ marginLeft: 'auto' }} />
          <button className="del" onClick={onClose} title="닫기 (Esc)">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function RaiseBox({
  changes,
  year,
  onRaise,
  onClose,
}: {
  changes: GradeChange[];
  year: number;
  onRaise: (ids: Set<string>) => void;
  onClose: () => void;
}) {
  const [ids, setIds] = useState(() => new Set(changes.filter((c) => !c.unsure && c.from !== c.to).map((c) => c.student.id)));
  const toggle = (id: string) =>
    setIds((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const sorted = [...changes].sort((a, b) => compareStudents(a.student, b.student));
  const graduates = sorted.filter((c) => c.from === c.to);
  const unsure = sorted.filter((c) => c.unsure && c.from !== c.to);
  const groups = GRADES.map((g) => sorted.filter((c) => c.from === g && c.from !== c.to && !c.unsure)).filter((l) => l.length);
  const count = changes.filter((c) => ids.has(c.student.id)).length;

  const names = (list: GradeChange[], withGrade = false) => (
    <div className="gu-names">
      {list.map((c) => (
        <label key={c.student.id} className="gu-name">
          <input type="checkbox" checked={ids.has(c.student.id)} onChange={() => toggle(c.student.id)} />
          <NameOf s={c.student} />
          {withGrade && (
            <i>
              {c.from} → {c.to}
            </i>
          )}
        </label>
      ))}
    </div>
  );

  return (
    <Box title="새 학년으로 올리기" hint={`${year}학년도`} onClose={onClose}>
      <p className="hint counsel-guide">
        표시한 학생만 올립니다. 이미 새 학년으로 적어 둔 학생은 표시를 지우세요. 표시를 지운 학생은 지금 학년을 그대로 둡니다.
      </p>
      <div className="gu-list">
        {unsure.length > 0 && (
          <section className="gu-unsure">
            <h4>
              확인해 주세요 <span className="hint">{unsure.length}명</span>
            </h4>
            <p className="hint">올해 1~2월에 학년을 적은 학생입니다. 그때 적은 학년이 지난 학년이면 표시해 주세요.</p>
            {names(unsure, true)}
          </section>
        )}
        {groups.map((list) => (
          <section key={list[0].from}>
            <h4>
              {list[0].from} → {list[0].to} <span className="hint">{list.length}명</span>
            </h4>
            {names(list)}
          </section>
        ))}
        {graduates.length > 0 && (
          <section>
            <h4>
              고3 <span className="hint">{graduates.length}명 · 더 올릴 학년이 없어 그대로 둡니다</span>
            </h4>
            <p className="hint">{graduates.map((c) => c.student.name).join(', ')}</p>
          </section>
        )}
      </div>
      <div className="counsel-foot">
        <span className="hint">
          올림 {count}명 · 그대로 {changes.length - count}명
        </span>
        <button className="mini ghost" style={{ marginLeft: 'auto' }} onClick={onClose}>
          취소
        </button>
        <button className="primary" style={{ marginLeft: 0 }} onClick={() => onRaise(ids)}>
          {count > 0 ? `${count}명 올리기` : '모두 그대로 두기'}
        </button>
      </div>
    </Box>
  );
}
