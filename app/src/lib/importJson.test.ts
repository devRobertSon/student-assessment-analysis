import { describe, expect, it } from 'vitest';
import { parseAssessmentJson } from './assessment';
import { defaultStore } from '../roadmap/lib/store';

describe('parseAssessmentJson — 가져오기', () => {
  it('내보낸 파일은 그대로 읽는다', () => {
    const d = { students: [{ id: 's1', name: '시험', grade: '중1' }], exams: [], results: [] };
    expect(parseAssessmentJson(JSON.stringify(d))).toEqual(d);
  });

  it('로드맵 파일이나 다른 파일은 거절한다. 읽으면 학생과 채점 기록이 비워진다', () => {
    expect(() => parseAssessmentJson(JSON.stringify(defaultStore()))).toThrow('로드맵 파일');
    for (const t of ['{}', '[]', 'null', '1']) expect(() => parseAssessmentJson(t)).toThrow('학생 평가 파일이 아닙니다');
  });
});
