// src/roadmap/lib/timetable.ts — 시간표 격자의 크기와, 블록을 끌어 놓은 자리 계산
import type { TimeSlot, Weekday } from '../data/roadmap';

export const DAYS: Weekday[] = ['월', '화', '수', '목', '금', '토', '일'];
export const START_HOUR = 9;
export const END_HOUR = 22;
export const SLOT_MIN = 30;
export const SLOT_COUNT = ((END_HOUR - START_HOUR) * 60) / SLOT_MIN;
export const DAY_W = 96;
export const SLOT_H = 22;

export const toMin = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
};
export const toHHMM = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
export const slotToMin = (slot: number) => START_HOUR * 60 + slot * SLOT_MIN;
export const minToSlot = (min: number) => Math.round((min - START_HOUR * 60) / SLOT_MIN);

/** 수업을 (dayIdx, startMin)으로 옮긴 결과. 길이는 그대로 두고 시간표 범위 안으로 맞춘다 */
export function movedSlot(slot: TimeSlot, dayIdx: number, startMin: number): TimeSlot {
  const dur = toMin(slot.end) - toMin(slot.start);
  const d = Math.max(0, Math.min(DAYS.length - 1, dayIdx));
  const s = Math.max(START_HOUR * 60, Math.min(END_HOUR * 60 - dur, startMin));
  return { day: DAYS[d], start: toHHMM(s), end: toHHMM(s + dur) };
}

/**
 * 블록을 (dx, dy)px 끌어 놓았을 때 들어갈 자리. 끌어간 거리를 칸 수로 바꾼다.
 *
 * 2026-12-22 에 고쳤다. 전에는 '블록 한가운데에서 가장 가까운 칸'을 찾아 그 칸을 시작
 * 시각으로 썼다. 가운데는 위쪽 끝보다 수업 길이의 절반만큼 아래라서, 놓은 자리보다 늘
 * 30분~1시간 늦게 들어갔다. 거리로 재면 블록 길이와 상관없이 보이는 자리에 들어간다.
 *
 * 요일만 바꾸면(세로로 안 움직이면) 17:20 같은 30분 단위가 아닌 시각도 그대로 둔다.
 */
export function dropSlot(slot: TimeSlot, dx: number, dy: number): TimeSlot {
  const dDay = Math.round(dx / DAY_W);
  const dSlots = Math.round(dy / SLOT_H);
  const from = toMin(slot.start);
  return movedSlot(slot, DAYS.indexOf(slot.day) + dDay, dSlots === 0 ? from : slotToMin(minToSlot(from) + dSlots));
}

/**
 * 짝 세션이 같은 만큼 따라간 자리. 요일은 한 주를 이어서 센다(월·수에서 월을 일로 옮기면 일·화).
 * 끝 요일에 맞추면 두 수업이 같은 날에 겹치고, 되돌려도 간격이 돌아오지 않는다.
 */
export function followSlot(slot: TimeSlot, from: TimeSlot, to: TimeSlot): TimeSlot {
  const n = DAYS.length;
  const day = DAYS.indexOf(slot.day) + DAYS.indexOf(to.day) - DAYS.indexOf(from.day);
  return movedSlot(slot, (day + n) % n, toMin(slot.start) + toMin(to.start) - toMin(from.start));
}
