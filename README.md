# student-assessment-analysis

진단평가를 학생별로 채점하고, **유형별 강점·약점 리포트**를 만드는 웹앱입니다. 여기에 **입시 상담 로드맵**(목표 학교까지 남은 과목 로드맵 + 이번 달 시간표)이 탭으로 들어 있습니다.

`alpha-sodam-academy-schedule`의 평가 기능만 떼어내 만들었고, 로드맵·시간표 기능은 `academy-schedule-generator`에서 그대로 옮겨 왔습니다(`app/src/roadmap/`).

- 배포: https://devrobertson.github.io/student-assessment-analysis/
- 방식: GitHub Pages `Deploy from a branch` → `main` / `docs` (GitHub Actions 사용 안 함)

## 구조

```
app/          소스 (Vite + React + TypeScript)
  src/
    App.tsx           탭: 홈 · 학생 · 리포트 · 로드맵 · 채점 · 시험지 · 유형 분석 · 로드맵 관리 · 사용법
    components/       화면 컴포넌트
    lib/
      assessment.ts   데이터 모델 · CSV 파싱 · 유형별 집계
      cloud.ts        구글 로그인 + Firestore 동기화
      firebase.ts     Firebase 초기화
    roadmap/          입시 상담 로드맵(academy-schedule-generator 에서 통합)
      RoadmapPage.tsx 로드맵 탭(상담 화면)
      data/roadmap.ts 과정·입시 단계 기본 데이터 (학교별 특화·교과·특강)
      lib/logic.ts    남은 과목·교과 배치·시간표 계산
      lib/store.ts    과정·여정 데이터 저장(localStorage) + JSON
      components/     로드맵 SVG · 시간표 · 관리 화면 등
      roadmap.css     로드맵 전용 스타일(.rm 아래로 범위 한정)
docs/         빌드 결과물 (GitHub Pages가 서빙. 직접 편집하지 말 것)
```

`vite.config.ts`의 `outDir`이 `../docs`라서 `npm run build` 하면 `docs/`가 갱신됩니다.

## 개발

```
cd app
npm install
npm run dev      # 로컬 미리보기
npm test         # 단위 테스트
npm run build    # docs/ 에 빌드 → 커밋 후 push 하면 배포됨
```

Node.js 20 이상이 필요합니다.

## 데이터

| 저장소 | 위치 | 비고 |
| --- | --- | --- |
| 브라우저 | `localStorage` 키 `sda.assess.v1` (평가) · `sda.roadmap.v1` (로드맵 과정·여정) | 로그인 없이도 동작 |
| 클라우드 | Firestore `sync/diagnostic-assessment` (평가) · `sync/roadmap` (로드맵) | 구글 로그인 시 기기 간 동기화 |

로드맵 탭에서 **학생 탭의 학생을 고르면** 이름·학년이 채워지고, 그 학생의 **상담 상태**(목표 학교, 진도, 블록 이동, 추가/제거, 레인, 분리, 다시 듣기)는 `sync/roadmap` 문서의 `consults[학생 id]`에 자동 저장됩니다(로그인 시 기기 간 동기화). 학생을 고르지 않았을 때의 상태는 `consults["_"]`에 저장됩니다. 이 화면에서 고친 **수업 시간과 기간**도 상담 상태(`schedules`·`ranges`)에 들어가 그 학생에게만 적용되고, 공통 과정은 로드맵 관리에서만 바뀝니다. 예전 상담 앱에서 저장한 학생 파일은 로드맵 화면의 **불러오기**로 엽니다(여러 개 가능). 이름이 같은 학생에게 붙고, 파일에 있던 과정·기간·시간은 그 학생에게만 적용되며, 그 뒤에 생긴 과목은 '추가 과목'에 접힙니다(`lib/consultFile.ts`). 아직 등록하지 않은 이름이면 `consults["name:학생이름"]`에 두었다가 로드맵 탭에서 그 이름의 학생을 고르는 순간 불러옵니다. 로드맵 관리의 **JSON 가져오기**는 과정·여정은 파일 것으로 바꾸고 `consults`는 기존 것과 합칩니다(같은 키는 파일 것이 우선).

**학년**은 [학생]에 적은 값을 그대로 쓰고 저절로 바뀌지 않습니다. 학년을 적은 날(`gradeAt`)의 학년도가 지금보다 앞이면 3월부터 [학생] 맨 위에 **새 학년으로 올리기**가 나오고, 명단에서 고른 학생만 올라갑니다(`lib/gradeUp.ts`).

Firebase는 **이 앱 전용 프로젝트**를 씁니다 (`alpha-sodam-academy-schedule`의 `sodam-alpha`와 분리).

localStorage 키도 분리돼 있습니다. GitHub Pages 프로젝트 페이지는 모두 `devrobertson.github.io`
한 도메인을 쓰기 때문에, 키가 같으면 두 앱이 서로의 데이터를 덮어씁니다.

기존 앱의 평가 데이터를 옮기려면 기존 앱에서 **JSON 내보내기** → 이 앱에서 **JSON 가져오기** 하세요.

### Firebase

프로젝트 `student-assessment-analysis` (Spark 무료 요금제)를 씁니다. 설정은 완료되어 있습니다.

| 항목 | 값 |
| --- | --- |
| 로그인 | 구글 계정만 |
| 승인된 도메인 | `devrobertson.github.io`, `localhost` |
| Firestore 위치 | `asia-northeast3` (서울) |
| 접근 허용 | [`firestore.rules`](firestore.rules)의 이메일 목록 |

[`app/src/lib/firebase.ts`](app/src/lib/firebase.ts)의 `firebaseConfig`는 공개 식별자라 저장소에
그대로 두어도 됩니다. **실질적인 접근 통제는 전적으로 보안 규칙이 담당합니다.**

#### 시험지와 인쇄물은 저장소에서만 들어옵니다

앱에는 올리는 길이 없습니다. 시험지도 문제지·해설·출제표도 `app/public/papers/`
에 넣고 push 합니다. 그러면 어느 기기에서 열어도 같은 시험지가 보입니다.

1. `app/public/papers/` 에 파일을 넣는다. 이름은 `<시험지이름>_<종류>.<확장자>`
   (종류: `시험지` `문제지` `해설` `출제표` `채점표`)
2. `npm run build` 후 커밋 · push (약 1분 뒤 배포)
3. `_시험지.csv` 는 목록에 **저절로** 나타난다. 인쇄물은 [시험지] 탭에서
   **[＋문제지]** 를 눌러 고른다

CSV를 고쳐 push 하면 같은 이름의 시험지가 그 내용으로 바뀝니다. 시험지 id는
그대로라 **이미 저장된 채점 결과가 끊기지 않습니다.**

앱에서 시험지를 지우면 저장소에 CSV가 남아 있어도 다시 들어오지 않습니다.

목록은 빌드할 때 폴더를 훑어 만듭니다([`app/scripts/papers-manifest.mjs`](app/scripts/papers-manifest.mjs)).

`papers/` 는 공개 사이트로 그대로 나갑니다. 학생 이름이 든 파일을 두지 마세요.

#### 그 시험지를 만드는 자리

조판 규칙과 문항 배정 순서, 시험지를 찍는 파이썬 코드가
[`진단평가/`](진단평가/) 에 있습니다. 시험지를 고칠 일이 생기면 거기
[`README`](진단평가/README.md) 부터 읽으세요.

**교재 원문은 저장소에 없습니다.** 저장소가 공개라 원본 PDF 와 문항 조각,
문항 본문이 적힌 분석 문서는 원장님 컴퓨터에만 둡니다. 그래서 저장소만
받아서는 시험지를 찍을 수 없습니다. 무엇이 어디 있는지는
[`진단평가/설명.md`](진단평가/설명.md) 에 적혀 있습니다.

새 컴퓨터나 새 폴더에서 다시 시작하려면 자료 폴더를 옮겨 놓고 그 자리를
`SDA_PAPERS` 에 적은 뒤 `python 진단평가/생성기/doctor.py` 를 돌리세요. 모자란
것을 하나씩 짚어 줍니다.

#### 쓰는 사람이 바뀌면

1. [`firestore.rules`](firestore.rules)의 이메일 목록을 고친다
2. Firebase 콘솔 → Firestore Database → 규칙 에 같은 내용을 붙여넣고 **게시**
3. 두 곳이 어긋나면 콘솔 쪽이 실제로 적용되는 값이다

목록에 없는 계정은 로그인에 성공해도 앱에 `⚠ 접근 권한 없음`이 표시되고 데이터를 읽지 못합니다.

## CSV 형식

**시험지**: CSV 한 개 = 시험지 한 개

```
시험지,과목,문항번호,유형,정답,배점
중2 1차 진단,과학,1,자료 해석,3,3.5
중2 1차 진단,과학,2,분석·추론,①,4
```

필수는 `문항번호`, `유형`입니다. `유형`이 강점·약점 분석의 기준이 됩니다.

**학생 목록**은 `이름`, `학년` 열을 사용합니다. 같은 이름이 있으면 학년만 갱신하고 채점 결과는 보존합니다.
