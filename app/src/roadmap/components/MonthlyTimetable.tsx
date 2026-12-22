import { useEffect, useMemo, useRef, useState } from 'react';
import CourseEditPopup from './CourseEditPopup';
import {
  DndContext,
  DragEndEvent,
  DragMoveEvent,
  DragStartEvent,
  PointerSensor,
  useDraggable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  COLORS,
  Course,
  CourseRange,
  TimeSlot,
  Track,
  courseColor,
  gradeOfIndex,
  monthOfIndex,
} from '../data/roadmap';
import { GyoProgress, TimetableBlock, buildMonthlyTimetable } from '../lib/logic';
import {
  DAYS,
  DAY_W,
  END_HOUR,
  SLOT_COUNT,
  SLOT_H,
  SLOT_MIN,
  START_HOUR,
  dropSlot,
  followSlot,
  minToSlot,
  slotToMin,
  toHHMM,
  toMin,
} from '../lib/timetable';

/** 블록 색: 교과 수학은 레인(교과/기본심화/심화)별 색, 교과 과학은 교과 과학 색, 그 외는 과목 색 */
const colorOf = (b: TimetableBlock) =>
  b.gyo === 'math'
    ? courseColor({ track: '공통', subject: '수학', lane: b.lane })
    : b.gyo === 'sci'
      ? COLORS.교과과학
      : COLORS[b.subject];

interface Props {
  courses: Course[];
  track: Track;
  /** 상담 월(= 오늘) 인덱스 — 시간표는 이 달 한 장만 만든다 */
  atIdx: number;
  shifts: Record<string, number>;
  /** 블록을 끌어 옮기거나 위/아래 가장자리로 시간을 늘리고 줄임 → 이 학생의 수업 시간에만 반영 */
  onSessionSlot: (courseId: string, sessionIdx: number, slot: TimeSlot) => void;
  /** 선택된 블록을 다시 클릭하면 뜨는 편집 팝업의 저장 → 요일·시간은 이 학생에게만, 선생님은 과정 데이터에 */
  onCourseChange: (course: Course) => void;
  /** 이 학생만의 시간·기간을 쓰는 과정이면 모든 학생의 공통 값 */
  commonOf: (courseId: string) => { time?: TimeSlot[]; range?: CourseRange };
  onFollowCommon: (courseId: string, what: 'time' | 'range') => void;
  /** 팝업의 '제거' → 이 학생 로드맵·시간표에서 과정 숨김 */
  onHideCourse: (courseId: string) => void;
  /** 세션을 따로 움직이기로 한(분리된) 교과 수학 과정 id — 학생별. 기본은 함께 움직임 */
  unlinked: string[];
  onUnlinkedChange: (courseId: string, unlinked: boolean) => void;
  progress: GyoProgress;
}

/** 월·수 / 화·목 세션을 함께 움직이는 대상: 교과 수학(교과·기본심화·심화)만 */
const isLinkable = (b: TimetableBlock) => b.gyo === 'math' && b.courseId !== undefined;

/** 시간 조절 중인 블록의 임시 시각 */
interface ResizeState {
  key: string;
  edge: 'top' | 'bottom';
  startY: number;
  origStart: number; // 분
  origEnd: number;
  start: number;
  end: number;
}

const TIME_COL_W = 50;
const HEAD_H = 28;

function Block({
  block,
  conflict,
  selected: selectedProp,
  preview,
  onSelect,
  onResizeStart,
  linkedHighlight,
  unlinkedBadge,
}: {
  block: TimetableBlock;
  conflict: boolean;
  selected: boolean;
  /** 시간 조절 중이면 임시 시각(분) */
  preview?: { start: number; end: number };
  onSelect: () => void;
  onResizeStart: (edge: 'top' | 'bottom', ev: React.PointerEvent) => void;
  /** 짝 세션이 드래그 중 → 같이 움직인다는 뜻으로 선택 표시 */
  linkedHighlight?: boolean;
  /** 세션을 따로 움직이기로 한 과정 → 분리 표시 */
  unlinkedBadge?: boolean;
}) {
  const selected = selectedProp || !!linkedHighlight;
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: block.key });
  const dayIdx = DAYS.indexOf(block.slot.day);
  const startMin = preview ? preview.start : toMin(block.slot.start);
  const endMin = preview ? preview.end : toMin(block.slot.end);
  const top = HEAD_H + minToSlot(startMin) * SLOT_H;
  const height = ((endMin - startMin) / SLOT_MIN) * SLOT_H;
  const left = dayIdx * DAY_W; // 요일 영역(.tt-days) 기준
  const c = colorOf(block);
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      data-block="1"
      title={`${block.label} — 드래그: 요일/시간 이동 · 클릭 후 위/아래 가장자리: 시간 늘리기/줄이기`}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      style={{
        position: 'absolute',
        left: left + 1,
        top: top + 1,
        width: DAY_W - 3,
        height: height - 3,
        background: c.fill,
        color: c.text,
        // 드래그 중에도 로드맵처럼 선택 표시(붉은 테두리)
        border: selected || isDragging ? '2px solid #E2574C' : conflict ? '2px solid #E2574C' : '1px solid rgba(0,0,0,0.12)',
        outline: selected || isDragging ? '2px solid rgba(226,87,76,0.25)' : 'none',
        borderRadius: 7,
        boxSizing: 'border-box',
        padding: '3px 6px',
        fontSize: 11,
        lineHeight: 1.25,
        cursor: 'grab',
        overflow: 'hidden',
        zIndex: isDragging ? 50 : selected ? 20 : 10,
        opacity: isDragging ? 0.85 : 1,
        boxShadow: isDragging ? '0 6px 16px rgba(29,34,96,0.25)' : 'none',
        transform: transform ? `translate(${transform.x}px, ${transform.y}px)` : undefined,
        touchAction: 'none',
      }}
    >
      <strong>{block.label}</strong>
      <div style={{ fontSize: 10 }}>
        {toHHMM(startMin)}~{toHHMM(endMin)}
      </div>
      {unlinkedBadge && (
        <span className="tt-unlinked" title="세션을 따로 움직이는 중 (팝업에서 '세션 함께 움직이기'로 다시 묶기)">
          분리
        </span>
      )}
      {selectedProp && (
        <>
          <div
            className="tt-resize top"
            title="위로 끌어 시작 시각 조절"
            onPointerDown={(ev) => {
              ev.stopPropagation();
              ev.preventDefault();
              onResizeStart('top', ev);
            }}
          />
          <div
            className="tt-resize bottom"
            title="아래로 끌어 종료 시각 조절"
            onPointerDown={(ev) => {
              ev.stopPropagation();
              ev.preventDefault();
              onResizeStart('bottom', ev);
            }}
          />
        </>
      )}
    </div>
  );
}

/** 격자 한 칸(그림만). 놓을 자리는 칸이 아니라 끌어간 거리로 정한다 — lib/timetable.ts dropSlot */
function Cell({ dayIdx, slot }: { dayIdx: number; slot: number }) {
  return (
    <div
      style={{
        position: 'absolute',
        left: dayIdx * DAY_W, // 요일 영역(.tt-days) 기준
        top: HEAD_H + slot * SLOT_H,
        width: DAY_W,
        height: SLOT_H,
        boxSizing: 'border-box',
        borderRight: '1px solid #E6EDF6',
        borderBottom: slot % 2 === 1 ? '1px solid #D9E3F0' : '1px dashed #EEF3F9',
      }}
    />
  );
}

/** 끄는 동안 놓으면 들어갈 자리를 점선 상자와 시각으로 미리 보여준다 */
function DropGhost({ slot }: { slot: TimeSlot }) {
  const s = toMin(slot.start);
  const e = toMin(slot.end);
  return (
    <div
      className="tt-drop"
      style={{
        left: DAYS.indexOf(slot.day) * DAY_W + 1,
        top: HEAD_H + minToSlot(s) * SLOT_H + 1,
        width: DAY_W - 3,
        height: ((e - s) / SLOT_MIN) * SLOT_H - 3,
      }}
    >
      <span>
        {slot.day} {slot.start}~{slot.end}
      </span>
    </div>
  );
}

export default function MonthlyTimetable({
  courses,
  track,
  atIdx,
  shifts,
  onSessionSlot,
  onCourseChange,
  commonOf,
  onFollowCommon,
  onHideCourse,
  unlinked,
  onUnlinkedChange,
  progress,
}: Props) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  // 드래그 중인 블록(짝 세션에도 선택 표시를 주기 위해)
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  // 지금 놓으면 들어갈 자리(끌던 블록 + 함께 움직이는 짝)
  const [ghosts, setGhosts] = useState<TimeSlot[]>([]);
  const isLinked = (b: TimetableBlock) => isLinkable(b) && !unlinked.includes(b.courseId!);
  // 선택된 블록을 한 번 더 클릭 → 과정 편집 팝업(로드맵과 동일)
  const [popupCourseId, setPopupCourseId] = useState<string | null>(null);
  const popupCourse = popupCourseId ? courses.find((c) => c.id === popupCourseId) : undefined;

  // 블록 선택(클릭) → 위/아래 가장자리 끌어서 시간 조절(30분 단위, 최소 30분)
  const [selected, setSelected] = useState<string | null>(null);
  const [resize, setResize] = useState<ResizeState | null>(null);
  const resizeRef = useRef<ResizeState | null>(null);
  resizeRef.current = resize;
  const blocksRef = useRef<TimetableBlock[]>([]);
  useEffect(() => {
    if (!resize) return;
    const onMove = (e: PointerEvent) => {
      const r = resizeRef.current;
      if (!r) return;
      const dSlots = Math.round((e.clientY - r.startY) / SLOT_H);
      let start = r.origStart;
      let end = r.origEnd;
      if (r.edge === 'top') start = Math.min(r.origEnd - SLOT_MIN, Math.max(START_HOUR * 60, r.origStart + dSlots * SLOT_MIN));
      else end = Math.max(r.origStart + SLOT_MIN, Math.min(END_HOUR * 60, r.origEnd + dSlots * SLOT_MIN));
      if (start !== r.start || end !== r.end) setResize({ ...r, start, end });
    };
    const onUp = () => {
      const r = resizeRef.current;
      setResize(null);
      if (!r) return;
      const b = blocksRef.current.find((x) => x.key === r.key);
      if (!b || b.courseId === undefined || b.sessionIdx === undefined) return;
      if (r.start === r.origStart && r.end === r.origEnd) return;
      onSessionSlot(b.courseId, b.sessionIdx, { day: b.slot.day, start: toHHMM(r.start), end: toHHMM(r.end) });
      // 함께 움직이는 교과 수학이면 짝 세션의 시간도 같은 만큼 늘리고 줄인다
      if (isLinkable(b) && !unlinked.includes(b.courseId)) {
        const dS = r.start - r.origStart;
        const dE = r.end - r.origEnd;
        for (const sib of blocksRef.current) {
          if (sib.courseId !== b.courseId || sib.key === b.key || sib.sessionIdx === undefined) continue;
          const s = Math.max(START_HOUR * 60, toMin(sib.slot.start) + dS);
          const en = Math.min(END_HOUR * 60, toMin(sib.slot.end) + dE);
          if (en - s < SLOT_MIN) continue;
          onSessionSlot(sib.courseId!, sib.sessionIdx, { day: sib.slot.day, start: toHHMM(s), end: toHHMM(en) });
        }
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resize !== null]);
  const startResize = (b: TimetableBlock, edge: 'top' | 'bottom', ev: React.PointerEvent) => {
    const s = toMin(b.slot.start);
    const e = toMin(b.slot.end);
    setResize({ key: b.key, edge, startY: ev.clientY, origStart: s, origEnd: e, start: s, end: e });
  };

  // 이번 달(상담 월) 한 장만 — 미래 월 시간표는 만들지 않음
  const viewIdx = atIdx;
  const tt = useMemo(
    () => buildMonthlyTimetable(courses, track, viewIdx, atIdx, shifts, progress),
    [courses, track, viewIdx, atIdx, shifts, progress]
  );

  blocksRef.current = tt.blocks;

  const conflictKeys = useMemo(() => {
    const s = new Set<string>();
    for (const { a, b } of tt.conflicts) {
      s.add(a.key);
      s.add(b.key);
    }
    return s;
  }, [tt]);

  /**
   * 끌어 놓은 결과. 첫 번째가 끌던 블록이고, 교과 수학이면 짝 세션(월·수 / 화·목)이 같은 만큼 따라간다.
   * Shift+드래그면 그 블록만 옮긴다. 미리보기와 실제 이동이 같은 계산을 쓰므로 보인 자리에 그대로 들어간다.
   */
  const movesOf = (e: DragMoveEvent | DragEndEvent): { block: TimetableBlock; slot: TimeSlot }[] => {
    const block = tt.blocks.find((b) => b.key === String(e.active.id));
    if (!block || block.courseId === undefined || block.sessionIdx === undefined) return [];
    const slot = dropSlot(block.slot, e.delta.x, e.delta.y);
    const alone = !isLinked(block) || !!(e.activatorEvent as MouseEvent | null)?.shiftKey;
    const sibs = alone
      ? []
      : tt.blocks.filter((b) => b.courseId === block.courseId && b.key !== block.key && b.sessionIdx !== undefined);
    return [{ block, slot }, ...sibs.map((b) => ({ block: b, slot: followSlot(b.slot, block.slot, slot) }))];
  };

  const handleDragMove = (e: DragMoveEvent) => {
    const next = movesOf(e).map((m) => m.slot);
    // 칸이 바뀔 때만 다시 그린다
    setGhosts((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  };

  const handleDragEnd = (e: DragEndEvent) => {
    setDraggingKey(null);
    setGhosts([]);
    const moves = movesOf(e);
    if (moves.length === 0) return;
    const { block, slot } = moves[0];
    if (slot.day === block.slot.day && slot.start === block.slot.start) return; // 제자리
    for (const m of moves) onSessionSlot(m.block.courseId!, m.block.sessionIdx!, m.slot);
    // Shift 로 따로 옮긴 교과 수학 과정은 '분리됨'으로 표시한다
    if (isLinked(block) && (e.activatorEvent as MouseEvent | null)?.shiftKey) onUnlinkedChange(block.courseId!, true);
  };

  const gridW = TIME_COL_W + DAYS.length * DAY_W;
  const gridH = HEAD_H + SLOT_COUNT * SLOT_H;
  const label = `${gradeOfIndex(viewIdx)} ${monthOfIndex(viewIdx)}월`;

  const lessons = [...tt.blocks].sort((a, b) => {
    const d = DAYS.indexOf(a.slot.day) - DAYS.indexOf(b.slot.day);
    return d !== 0 ? d : toMin(a.slot.start) - toMin(b.slot.start);
  });

  return (
    <div className="tt-layout">
      <div className="tt-main">
        <div className="month-nav">
          <span className="month-label">이번 달 시간표 · {label}</span>
        </div>

        <div className="tt-toolbar no-print">
          <span>
            <span className="swatch" style={{ background: COLORS.수학.fill }} /> 특화 수학
          </span>
          <span>
            <span className="swatch" style={{ background: COLORS.과학.fill }} /> 특화 과학
          </span>
          <span>
            <span className="swatch" style={{ background: COLORS.면접.fill }} /> 면접
          </span>
          <span>
            <span className="swatch" style={{ background: COLORS.교과수학기본심화.fill }} /> 수학 기본심화
          </span>
          <span>
            <span className="swatch" style={{ background: COLORS.교과수학심화.fill }} /> 수학 심화
          </span>
          <span>
            <span className="swatch" style={{ background: COLORS.교과수학.fill }} /> 교과 수학
          </span>
          <span>
            <span className="swatch" style={{ background: COLORS.교과과학.fill }} /> 교과 과학
          </span>
          <span className="hint">블록을 드래그해 요일·시간을 옮기세요 (이 학생에게만 적용)</span>
        </div>

        <div className="tt-scroll">
          <DndContext
            sensors={sensors}
            onDragStart={(e: DragStartEvent) => {
              setSelected(String(e.active.id));
              setDraggingKey(String(e.active.id));
            }}
            onDragMove={handleDragMove}
            onDragCancel={() => {
              setDraggingKey(null);
              setGhosts([]);
            }}
            onDragEnd={handleDragEnd}
          >
            <div className="tt-grid" style={{ position: 'relative', display: 'flex', alignItems: 'flex-start', width: gridW, height: gridH }}>
              {/* 왼쪽 시간 열: 가로 스크롤 시에도 항상 보이도록 sticky */}
              <div className="tt-timecol" style={{ position: 'sticky', left: 0, flex: `0 0 ${TIME_COL_W}px`, width: TIME_COL_W, height: gridH }}>
                {Array.from({ length: SLOT_COUNT }).map((_, s) =>
                  s % 2 === 0 ? (
                    <div
                      key={`tl-${s}`}
                      className="tt-time-label"
                      style={{ position: 'absolute', left: 0, top: HEAD_H + s * SLOT_H - 1, width: TIME_COL_W, height: SLOT_H }}
                    >
                      {toHHMM(slotToMin(s))}
                    </div>
                  ) : null
                )}
              </div>
              {/* 요일 영역: 헤더·칸·블록은 이 영역 기준 좌표 */}
              <div
                className="tt-days"
                style={{ position: 'relative', width: DAYS.length * DAY_W, height: gridH }}
                onClick={(e) => {
                  // 블록 밖(빈 칸)을 클릭하면 선택 해제
                  if (!(e.target as Element).closest('[data-block]')) setSelected(null);
                }}
              >
                {DAYS.map((d, i) => (
                  <div
                    key={d}
                    className="tt-day-head"
                    style={{ position: 'absolute', left: i * DAY_W, top: 0, width: DAY_W, height: HEAD_H }}
                  >
                    {d}
                  </div>
                ))}
                {DAYS.map((_, dayIdx) =>
                  Array.from({ length: SLOT_COUNT }).map((_, s) => <Cell key={`c-${dayIdx}-${s}`} dayIdx={dayIdx} slot={s} />)
                )}
                {ghosts.map((g, i) => (
                  <DropGhost key={i} slot={g} />
                ))}
                {tt.blocks.map((b) => (
                  <Block
                    key={b.key}
                    block={b}
                    conflict={conflictKeys.has(b.key)}
                    selected={selected === b.key}
                    preview={resize?.key === b.key ? { start: resize.start, end: resize.end } : undefined}
                    onSelect={() => {
                      // 처음 클릭 → 선택, 선택된 블록을 다시 클릭 → 편집 팝업
                      if (selected === b.key) {
                        if (b.courseId) setPopupCourseId(b.courseId);
                      } else {
                        setSelected(b.key);
                      }
                    }}
                    onResizeStart={(edge, ev) => startResize(b, edge, ev)}
                    linkedHighlight={
                      !!draggingKey &&
                      draggingKey !== b.key &&
                      isLinked(b) &&
                      tt.blocks.find((x) => x.key === draggingKey)?.courseId === b.courseId
                    }
                    unlinkedBadge={isLinkable(b) && unlinked.includes(b.courseId!)}
                  />
                ))}
              </div>
            </div>
          </DndContext>
        </div>
        {popupCourse && (
          <CourseEditPopup
            course={popupCourse}
            onSave={(c) => {
              onCourseChange(c);
              setPopupCourseId(null);
            }}
            onClose={() => setPopupCourseId(null)}
            common={commonOf(popupCourse.id)}
            onFollowCommon={(what) => {
              onFollowCommon(popupCourse.id, what);
              setPopupCourseId(null);
            }}
            onRemove={() => {
              onHideCourse(popupCourse.id);
              setPopupCourseId(null);
              setSelected(null);
            }}
            {...(popupCourse.track === '공통' && popupCourse.subject === '수학'
              ? {
                  linked: !unlinked.includes(popupCourse.id),
                  onLinkedChange: (v: boolean) => onUnlinkedChange(popupCourse.id, !v),
                }
              : {})}
          />
        )}
      </div>

      <aside className="tt-side">
        {tt.conflicts.length > 0 && (
          <div className="conflict-box">
            <strong>⚠ 시간 충돌 {tt.conflicts.length}건</strong>
            <ul>
              {tt.conflicts.map(({ a, b }, i) => (
                <li key={i}>
                  {a.slot.day} {a.slot.start}~{a.slot.end} · 「{a.label}」 ↔ 「{b.label}」
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="side-box lesson-list">
          <strong>{label} 수업 목록</strong>
          {lessons.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              이 달에 배정된 수업이 없습니다.
            </p>
          ) : (
            <ul>
              {lessons.map((b) => (
                <li key={b.key}>
                  <span className="dot" style={{ background: colorOf(b).fill }} />
                  <span>
                    <b>{b.slot.day}</b> {b.slot.start}~{b.slot.end} · {b.label}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {tt.conflicts.length === 0 && <p className="muted" style={{ margin: '8px 0 0' }}>✓ 시간 충돌 없음</p>}
        </div>
      </aside>
    </div>
  );
}
