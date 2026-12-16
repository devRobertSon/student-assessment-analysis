// src/lib/cloudSync.ts: 클라우드 문서를 받을지 가르는 규칙
//
// cloud.ts 의 useCloudDoc 이 쓴다. Firebase 를 부르지 않는 순수한 함수라 따로 두고
// 시험한다(cloudSync.test.ts).

/**
 * 받은 클라우드 문서를 화면에 덮을지 정한다.
 *
 * 2026-12-16 에 고쳤다. 글자를 치면 500ms 뒤에 문서 전체를 올리는데, 올린 것이
 * 서버를 돌아 스냅숏으로 다시 온다(serverTimestamp 가 서버 값으로 바뀌며 한 번 더
 * 온다). 그사이 더 친 글자가 있으면 그 옛 글이 화면을 덮어 글자가 사라졌고, 한글을
 * 조합하는 중이면 조합 중인 글자가 한 번 더 들어가 같은 글자가 여러 번 찍혔다.
 *
 * - 내가 쓴 것(by 가 이 탭)이 되돌아온 것이면 덮지 않는다. 화면이 늘 그보다 새것이다
 * - 아직 올리지 않은 고침이 있으면 덮지 않는다. 곧 올라가며 이쪽이 이긴다
 * - 지금 화면과 같은 글이면 덮을 까닭이 없다
 * - 그 밖에(다른 기기 · 다른 탭에서 고친 것) 덮는다
 */
export function shouldTakeRemote(
  d: { json?: unknown; by?: unknown } | undefined,
  me: string,
  unsent: boolean,
  current: string
): boolean {
  if (!d || typeof d.json !== 'string') return false;
  if (d.by === me) return false;
  if (unsent) return false;
  return d.json !== current;
}
