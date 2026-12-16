import { describe, expect, it } from 'vitest';
import { shouldTakeRemote } from './cloudSync';

const ME = 'tab-a';

describe('shouldTakeRemote', () => {
  it('내가 올린 것이 서버를 돌아온 것이면 덮지 않는다. 그사이 더 친 글자가 지워지지 않는다', () => {
    // '홍길' 에서 멈춰 올렸고, 그사이 '홍길동' 까지 쳤다
    const echo = { json: JSON.stringify({ name: '홍길' }), by: ME };
    expect(shouldTakeRemote(echo, ME, false, JSON.stringify({ name: '홍길동' }))).toBe(false);
  });

  it('아직 올리지 않은 고침이 있으면 다른 기기 것도 덮지 않는다', () => {
    const other = { json: JSON.stringify({ name: '김민수' }), by: 'tab-b' };
    expect(shouldTakeRemote(other, ME, true, JSON.stringify({ name: '홍길동' }))).toBe(false);
  });

  it('다른 기기에서 고친 것은 받는다', () => {
    const other = { json: JSON.stringify({ name: '김민수' }), by: 'tab-b' };
    expect(shouldTakeRemote(other, ME, false, JSON.stringify({ name: '홍길동' }))).toBe(true);
  });

  it('지금 화면과 같은 글이면 받지 않는다. 다시 그릴 까닭이 없다', () => {
    const same = JSON.stringify({ name: '홍길동' });
    expect(shouldTakeRemote({ json: same, by: 'tab-b' }, ME, false, same)).toBe(false);
  });

  it('이 고침 전에 쓴 문서(by 없음)는 다른 기기 것처럼 받는다', () => {
    expect(shouldTakeRemote({ json: '{"a":1}' }, ME, false, '{"a":2}')).toBe(true);
  });

  it('글이 없거나 깨진 문서는 받지 않는다', () => {
    expect(shouldTakeRemote(undefined, ME, false, '{}')).toBe(false);
    expect(shouldTakeRemote({ json: 3, by: 'tab-b' }, ME, false, '{}')).toBe(false);
  });
});
