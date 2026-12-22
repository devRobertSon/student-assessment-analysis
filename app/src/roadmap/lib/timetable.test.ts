import { describe, expect, it } from 'vitest';
import type { TimeSlot } from '../data/roadmap';
import { DAY_W, SLOT_H, dropSlot, followSlot } from './timetable';

const slot = (day: TimeSlot['day'], start: string, end: string): TimeSlot => ({ day, start, end });

describe('dropSlot — 끌어 놓은 자리', () => {
  it('수업 길이와 상관없이 끌어간 만큼만 옮긴다', () => {
    // 하루 오른쪽, 8칸(4시간) 위
    for (const [end, want] of [['18:30', '14:30'], ['19:30', '15:30'], ['20:00', '16:00'], ['21:00', '17:00']]) {
      expect(dropSlot(slot('월', '18:00', end), DAY_W, -8 * SLOT_H)).toEqual(slot('화', '14:00', want));
    }
  });

  it('제자리 가까이에 놓으면 그대로다', () => {
    expect(dropSlot(slot('수', '16:00', '17:30'), 20, -9)).toEqual(slot('수', '16:00', '17:30'));
  });

  it('반 칸을 넘으면 다음 칸으로 간다', () => {
    expect(dropSlot(slot('수', '16:00', '17:30'), DAY_W * 0.6, SLOT_H * 0.6)).toEqual(slot('목', '16:30', '18:00'));
  });

  it('시간표 밖으로 끌면 가장자리에 맞추고 길이는 지킨다', () => {
    expect(dropSlot(slot('토', '17:00', '19:30'), 5 * DAY_W, 40 * SLOT_H)).toEqual(slot('일', '19:30', '22:00'));
    expect(dropSlot(slot('화', '10:00', '12:00'), -5 * DAY_W, -40 * SLOT_H)).toEqual(slot('월', '09:00', '11:00'));
  });

  it('요일만 바꾸면 30분 단위가 아닌 시각도 지킨다. 세로로 옮기면 칸에 맞춘다', () => {
    expect(dropSlot(slot('월', '17:20', '18:50'), DAY_W, 0)).toEqual(slot('화', '17:20', '18:50'));
    expect(dropSlot(slot('월', '17:20', '18:50'), 0, SLOT_H)).toEqual(slot('월', '18:00', '19:30'));
  });
});

describe('followSlot — 짝 세션', () => {
  it('옮긴 블록과 같은 만큼 따라간다', () => {
    const from = slot('월', '16:00', '17:30');
    const to = slot('화', '17:00', '18:30');
    expect(followSlot(slot('수', '16:00', '17:30'), from, to)).toEqual(slot('목', '17:00', '18:30'));
    // 짝의 시각이 달라도 간격은 그대로다
    expect(followSlot(slot('수', '18:00', '19:30'), from, to)).toEqual(slot('목', '19:00', '20:30'));
  });

  it('주말 쪽 끝으로 옮겨도 짝과 겹치지 않고, 되돌리면 처음 간격으로 돌아온다', () => {
    const mon = slot('월', '16:00', '17:30');
    const wed = slot('수', '16:00', '17:30');
    const sun = slot('일', '16:00', '17:30');
    const moved = followSlot(wed, mon, sun);
    expect(moved).toEqual(slot('화', '16:00', '17:30'));
    expect(followSlot(moved, sun, mon)).toEqual(wed);
  });
});
