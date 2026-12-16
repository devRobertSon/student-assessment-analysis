// src/lib/cloud.ts: 구글 로그인 + Firestore 문서 실시간 동기화 훅
import { useEffect, useRef, useState } from 'react';
import {
  GoogleAuthProvider,
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, firebaseEnabled } from './firebase';
import { shouldTakeRemote } from './cloudSync';

export function signInWithGoogle(): Promise<unknown> {
  if (!auth) return Promise.reject(new Error('cloud disabled'));
  return signInWithPopup(auth, new GoogleAuthProvider());
}
export function signOutCloud(): Promise<void> {
  if (!auth) return Promise.resolve();
  return signOut(auth);
}

export function useAuthUser(): { user: User | null; ready: boolean; enabled: boolean } {
  const [user, setUser] = useState<User | null>(auth?.currentUser ?? null);
  const [ready, setReady] = useState(!firebaseEnabled);
  useEffect(() => {
    if (!firebaseEnabled || !auth) {
      setReady(true);
      return;
    }
    return onAuthStateChanged(auth, (u) => {
      setUser(u);
      setReady(true);
    });
  }, []);
  return { user, ready, enabled: firebaseEnabled };
}

export type CloudStatus = 'off' | 'signedout' | 'syncing' | 'synced' | 'denied' | 'error';

// 기존 시간표 앱과 같은 도메인에 배포되므로 문서 이름을 분리해 데이터가 섞이지 않게 한다.
// 인쇄물은 저장소의 papers/ 에 두므로 여기로 오지 않는다.
export const CLOUD_DOC = 'diagnostic-assessment';

/** 이 탭의 이름. 클라우드에 쓸 때 함께 적어, 내가 쓴 것이 되돌아온 것을 가려낸다. */
const CLIENT = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// 로컬(localStorage)을 즉시 쓰되, 로그인하면 Firestore의 sync/<name> 문서와 실시간 동기화.
// - 원격 스냅샷이 오면 로컬 상태를 갱신(쓰기 안 함). 무엇을 받는지는 shouldTakeRemote()
// - 사용자가 값을 바꾸면 로컬 저장 + 디바운스 후 원격 저장
// - 원격 문서가 없으면 현재 로컬 값으로 최초 시딩
export function useCloudDoc<T>(
  name: string,
  loadLocal: () => T,
  saveLocal: (v: T) => void
): { value: T; setValue: (v: T) => void; status: CloudStatus } {
  const [value, setValueState] = useState<T>(() => loadLocal());
  const [status, setStatus] = useState<CloudStatus>(firebaseEnabled ? 'signedout' : 'off');
  const valueRef = useRef(value);
  valueRef.current = value;
  const writeTimer = useRef<number | undefined>(undefined);
  /** 고쳤는데 아직 클라우드에 올리지 않았는가(디바운스 기다리는 중). */
  const unsent = useRef(false);
  const { user } = useAuthUser();

  useEffect(() => {
    if (!firebaseEnabled || !db || !user) {
      setStatus(firebaseEnabled ? 'signedout' : 'off');
      return;
    }
    setStatus('syncing');
    const ref = doc(db, 'sync', name);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          // 최초 시딩: 현재 로컬 값을 클라우드에 올림
          setDoc(ref, { json: JSON.stringify(valueRef.current), by: CLIENT, updatedAt: serverTimestamp() }).catch(() => {});
          setStatus('synced');
          return;
        }
        const d = snap.data();
        if (shouldTakeRemote(d, CLIENT, unsent.current, JSON.stringify(valueRef.current))) {
          try {
            const parsed = JSON.parse(d.json as string) as T;
            setValueState(parsed);
            saveLocal(parsed);
          } catch {
            /* 파싱 실패 무시 */
          }
        }
        setStatus('synced');
      },
      (err) => {
        setStatus((err as { code?: string }).code === 'permission-denied' ? 'denied' : 'error');
      }
    );
    return () => {
      // 올리려던 것을 거두었으니 '안 올린 고침' 표시도 내린다. 남겨 두면 다시
      // 로그인했을 때 클라우드 문서를 하나도 받지 않는다.
      window.clearTimeout(writeTimer.current);
      unsent.current = false;
      unsub();
    };
  }, [user, name]);

  const setValue = (next: T) => {
    setValueState(next);
    saveLocal(next);
    if (firebaseEnabled && db && user) {
      unsent.current = true;
      window.clearTimeout(writeTimer.current);
      writeTimer.current = window.setTimeout(() => {
        unsent.current = false;
        setDoc(doc(db!, 'sync', name), { json: JSON.stringify(next), by: CLIENT, updatedAt: serverTimestamp() }).catch(() => {});
      }, 500);
    }
  };

  return { value, setValue, status };
}
