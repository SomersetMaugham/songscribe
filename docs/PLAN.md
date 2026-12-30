# Songscribe 현대화 계획

작성: 2026-12-30 · 기준 커밋: `c46a942` (v1.2.1, 2024-11-18)

## 1. 현재 상태

| 영역 | 상태 |
| --- | --- |
| 업스트림 | 프론트엔드·백엔드 모두 2024-11-18 이후 푸시 없음. 보관 처리는 안 됨 |
| 프론트엔드 | `tsc`와 `next build`는 통과. 테스트·CI·린트 없음 |
| 보안 | `npm audit` 14건(심각 2, 높음 9, 보통 3). Next 14.2.16에는 원격 코드 실행 권고도 포함 |
| 백엔드 | Python 3.11, TensorFlow 2.14, torch 2.0.1, FastAPI 0.100, yt-dlp 2024.11.4로 고정. Docker 이미지는 amd64만 있고 약 4.3GB |

주요 버전 차이(npm 기준):

| 패키지 | 현재 | 최신 |
| --- | --- | --- |
| next | 14.2.16 | 16.5.3 |
| react / react-dom | 18.2.0 | 19.3.1 |
| tailwindcss | 3.4.1 | 4.3.5 |
| typescript | 5.6.3 | 7.1.2 |
| wavesurfer.js | 7.8.7 | 8.1.7 |
| motion | 11.11.15 | 15.0.3 |
| zod / @hookform/resolvers | 3.23.8 / 3.9.0 | 4.6.7 / 7.1.0 |
| lucide-react | 0.436.0 | 1.96.0 |

### 코드에서 확인한 결함

| # | 결함 | 위치 |
| --- | --- | --- |
| F1 | Flat API 키가 브라우저 번들에 노출됨 | `utils/flat.ts` |
| F2 | 악보 한도에 걸리면 앱의 **모든** 악보를 삭제함. 다른 사용자의 악보도 포함 | `app/api/cron/route.ts`, `utils/clearScores.ts` |
| F3 | MIDI 변환이 HTTP 오류여도 응답 본문을 MIDI로 저장함 | `utils/getMidi.ts` |
| F4 | 스템이 저장될 때마다 effect가 돌아, 같은 스템을 중복 변환할 수 있는 구조. 53MB zip으로도 재현되지는 않음 | `app/audio/page.tsx`, `utils/isolateAudio.ts` |
| F5 | zip 해제를 기다리지 않고 2초 지연으로 가림. 늦거나 실패하면 `MidiEditor`가 빈 저장소를 읽어 죽을 수 있음 | `utils/isolateAudio.ts`, `app/audio/AudioForm.tsx` |
| F6 | 재생성 요청이 예외를 던지면 변환 잠금이 풀리지 않음 | `app/audio/MidiEditor.tsx` |
| F7 | Flat이 402 외의 오류를 돌려줘도 성공으로 처리함 | `utils/flat.ts` |
| F8 | 조표가 있는 MIDI가 하나도 없으면 병합이 실패함 | `utils/mergeMidi.ts` |
| F9 | 타입은 `others`, 백엔드와 나머지 코드는 `other` | `utils/types.ts` |
| F10 | YouTube 입력에서 템포를 비우면 받은 원본 음원을 상태에서 덮어써 "Original Audio" 내려받기가 실패함 | `app/audio/AudioForm.tsx` |
| B1 | 모든 요청이 `data/temp`를 공유하고 정리할 때 폴더 전체를 지움. 동시 사용자끼리 파일이 섞이거나 지워질 수 있음 | 백엔드 `main.py` |
| B2 | 업로드 파일 이름을 검증 없이 경로에 씀 | 백엔드 `main.py` |
| B4 | YouTube 다운로드 실패(400). 이미지의 yt-dlp가 2024.11.4로 오래됨. 영상 1개로 확인 | 백엔드 `youtube.py` |
| B5 | 거의 무음인 스템(-84dB)에서도 음이 만들어짐. 기타만 있는 데모에서 베이스 31음, 피아노 22음 | 백엔드 `/audio-to-midi` |
| B6 | 끝 시각이 첫 강박에 너무 가까우면 오류 없이 무시하고 음원 끝까지 처리함 | 백엔드 `align_audio.py` |
| B3 | CORS 목록에 쉼표가 빠져 Vercel 주소와 API 주소가 한 문자열로 붙음 | 백엔드 `main.py` |

## 2. 원칙

- 기능을 바꾸기 전에 테스트로 현재 동작을 고정한다.
- 버전 업그레이드와 리팩토링을 같은 PR에 섞지 않는다.
- 단계마다 브랜치 하나, 작은 PR 여러 개로 진행하고 완료 조건을 통과해야 다음으로 간다.
- 메이저 업그레이드는 한 묶음씩 하고, 문제가 생기면 그 PR만 되돌린다.

## 3. 단계

### 0단계. 요구사항 확정과 기준선
- [ ] 4절의 결정 사항 확정
- [x] `gabe-serna/songscribe`를 포크하고 `origin`(포크)과 `upstream`(원본)으로 정리
- [x] 기존 Docker 백엔드를 로컬에서 실행(2026-12-30, Apple Silicon 에뮬레이션에서 동작). oMLX의 8000번과 겹치지 않게 8010번 사용:
  `docker run -d --name songscribe-api --platform linux/amd64 -e LIMIT_CPU=1 -p 127.0.0.1:8010:8000 gabeserna/songscribe-api:latest`
  - 15초 구간 분리: Duet 23초, Small Band 22초(둘 다 `LIMIT_CPU` 없이), Full Band 115초(`LIMIT_CPU=1`, 메모리 최대 3.5GiB). 스템당 MIDI 변환 약 4초
  - `LIMIT_CPU` 없이 Full Band를 돌리면 Docker 메모리 7.65GiB에서 메모리 부족으로 500 오류
- [x] 짧은 음원으로 Solo·Duet·Small Band·Full Band를 돌려 응답(zip, MIDI)을 테스트 픽스처로 저장: `tests/fixtures/backend/`
- [x] `.env.example` 작성, Node 버전 고정(22 이상. `flat-embed` 최신판 요구 사항)

**완료 조건:** 네 모드의 결과가 저장돼 있고, 되는 기능과 안 되는 기능의 목록이 있다.

### 1단계. 안전망
- [x] Vitest: 병합, 백엔드 호출, 변환 큐, Flat 게시
- [x] Playwright: 백엔드와 Flat을 모킹해 전체 흐름 2개, 오류 흐름 4개
- [ ] ESLint와 `typecheck`·`lint`·`test`·`format` 스크립트
- [ ] GitHub Actions: 타입 검사, 린트, 테스트, 빌드

**완료 조건:** PR마다 CI가 돌고 현재 동작이 테스트로 고정돼 있다. F3~F10은 아래 6절의 구조 개편에서 고쳤다.

### 2단계. 보안과 결함 수정
- [x] F1: Flat 호출을 서버 Route Handler(`/api/scores`)로 옮기고 키 이름을 `FLAT_API_KEY`로 변경
- [ ] F1: 예전 방식으로 배포한 적이 있는 Flat 키는 폐기하고 새로 발급
- [ ] `/api/scores` 요청 횟수 제한. 지금은 출처와 파일만 검사하므로 공개 배포 전에 필요
- [x] F2: 전체 삭제 대신 만든 지 1시간이 지난 악보만 삭제. 공식 OpenAPI 명세의 `creationDate` 사용. 실제 Flat 계정으로는 미확인
- [x] F3~F10 수정(6절)
- [ ] 새 Route Handler에 크기 제한과 호출 제한 추가

**완료 조건:** 빌드 결과물에 Flat 키가 없고, 1단계에서 실패로 적어 둔 테스트가 모두 통과한다.

### 3단계. 플랫폼 업그레이드 (PR 순서)
1. [ ] 쓰지 않는 의존성 제거: `midi-file`, `geist`, `@types/formidable`, `@types/wavesurfer.js`(wavesurfer 7은 타입 내장)
2. [ ] 마이너·패치 업데이트 일괄 적용
3. [ ] Next 16 + React 19: 공식 codemod 사용. 이 앱은 `cookies`, `params`, 미들웨어를 쓰지 않아 15를 거치지 않고 바로 올린다
4. [ ] TypeScript 6. 7은 컴파일러 API를 쓰는 도구(`typescript-eslint` 등)의 지원을 확인한 뒤 결정
5. [ ] Tailwind 4 + `tailwind-merge` 3. `autoprefixer`는 제거하고 화면별 스크린샷 비교
6. [ ] zod 4 + `@hookform/resolvers` 7
7. [ ] wavesurfer 8: `normalize` 동작이 바뀌었다는 보고가 있으니 공식 릴리스 노트와 파형 모양 확인
8. [ ] motion 15, lucide-react 1, `@studio-freight/lenis` → `lenis`

**완료 조건:** CI 통과, `npm audit`의 심각·높음 0건(남으면 사유 기록), 실제 음원으로 네 모드 수동 확인.

### 4단계. 리팩토링
- [x] API 계층: `lib/api/`에 백엔드·Flat 클라이언트를 모으고 문자열 오류(`"402"`)를 타입 있는 오류로 교체
- [x] 스템 정의를 한 파일로 통합(이름, 표시 제목, 악기, 신스, 타악기 여부)
- [ ] 화면 흐름: 흩어진 boolean과 `onExited` 연쇄를 `useReducer` 상태 기계로 교체(`upload → mode → options → separating → editing → exported`)
- [x] 변환 루프: `audioStorage` effect 대신 명시적인 큐로 교체. 스템별 `대기·완료·실패` 상태와 재시도
- [ ] `PianoRoll`(460줄)을 캔버스 그리기, 재생 훅, 화면으로 분리하고 Tone.js 노드 해제
- [x] 중복 다운로드 코드 정리, `AudioContext`를 `useTranscription()`으로 변경
- [ ] 쓰지 않는 `utils/cn.ts`, `utils/utils.ts` 삭제

**완료 조건:** E2E 테스트의 사용자 동작을 고치지 않고 통과한다.

### 5단계. 백엔드 현대화 (별도 저장소)
- [ ] 라이선스 확인: `songscribe-api`에는 라이선스가 없어 수정·배포 전에 저작자 허락이 필요하다. 드럼 변환용 ADTOF는 CC BY-NC-SA 4.0(비상업)이다
- [ ] B1~B3 수정: 요청별 임시 폴더, 서버가 만든 파일 이름, CORS 환경 변수화
- [ ] B5: 음량이 기준보다 작은 스템은 변환을 건너뛰고 "소리 없음"으로 표시
- [ ] yt-dlp 갱신과 JavaScript 런타임 추가. 서버 IP에서는 YouTube 봇 확인에 막힐 수 있어 파일 업로드를 기본 경로로 둔다
- [ ] 작업 큐: 업로드 → 작업 ID → 진행률 조회. 긴 요청의 타임아웃을 없앤다
- [ ] Demucs·torch 갱신. BS-RoFormer 6스템은 같은 곡으로 비교한 뒤 교체 여부 결정
- [ ] TensorFlow 의존(Basic Pitch, ADTOF)을 별도 프로세스로 분리하거나 대체

**완료 조건:** 동시 요청 2개의 결과가 섞이지 않고, 0단계 픽스처와 비교해 품질이 떨어지지 않는다.

### 6단계. 사용성
- [ ] 스템별 진행률, 오류, 재시도 표시
- [ ] 시작·끝 시각 검증, 파일 크기·길이 안내
- [ ] IndexedDB로 작업 복구(현재는 새로고침하면 사라짐)
- [ ] 키보드 조작과 접근성 점검

### 7단계. 출시
- [ ] 스테이징 배포와 실제 음원 확인
- [ ] 오류 수집 추가, README·CLAUDE.md 갱신
- [ ] v2.0.0 태그와 배포, 되돌리기 절차 확인

## 4. 먼저 정할 것

| 결정 | 추천 | 이유와 대안 |
| --- | --- | --- |
| 목적 | **확정(2026-12-30): 개인용·비상업** | 상업용으로 바꾸면 ADTOF를 교체해야 하고 백엔드 허락 범위도 달라진다 |
| 저장소 | **확정: 원본에 쓰기 권한 없음 → 포크해서 진행** | `origin`은 내 포크, `upstream`은 원본으로 둔다 |
| 백엔드 | 0~4단계는 기존 이미지 사용, 5단계에서 새로 작성할지 결정 | 허락을 못 받으면 같은 API를 처음부터 구현한다 |
| 악보 표시 | 로컬 렌더링으로 교체 + OpenKapell은 감상용으로 연동(5절) | OpenKapell은 오선 악보를 그리지 않아 Flat을 대신할 수 없다. 로컬 렌더링이 검증될 때까지 Flat을 남겨 둔다 |
| YouTube 입력 | 유지하되 보조 기능 | 자주 막히고 약관 문제도 있다 |

## 5. OpenKapell 연동 검토 (2026-12-30)

OpenKapell 커밋 `6025a4b`를 별도 폴더에 복사해 3999번 포트로 띄우고, `utils/mergeMidi.ts`로 만든 6스템 시험용 MIDI(실제 곡이 아닌 합성 음)를 넣어 확인했다. 화면은 눈으로 확인하지 않았다.

| 항목 | 결과 |
| --- | --- |
| 오선 악보 표시·인쇄·PDF | **불가.** MusicXML이나 악보 조판 코드가 없다. 무대, 음 흐름, 악기 자리로 보여 주는 앱이다 |
| MIDI 넘기기 | 가능. 서버에서 `POST /api/scores/upload?name=….mid` (`Content-Type: application/octet-stream`) → 200 |
| 오케스트라 음원 만들기 | 가능. `POST /api/render-orchestra` → `/api/jobs/<id>`. 약 38초 곡이 4초쯤 걸림. `fluidsynth`, `ffmpeg`, Python 환경, SoundFont 필요 |
| 브라우저에서 직접 호출 | 불가(403). `gate.js`가 다른 출처의 요청을 막는다. Songscribe **서버**가 호출해야 한다 |
| iframe으로 넣기 | 불가(403). 새 탭 링크는 가능(200) |
| 악기 배치 | 지금 이름으로는 기타와 보컬이 '현악 합주' 하나로 합쳐지고 베이스는 콘트라베이스가 된다. 트랙 이름을 `Electric Guitar`, `Electric Bass`, `Drum Kit`으로 쓰면 각각 구분된다. 보컬은 독창 자리가 없어 `Choir`(합창)가 가장 가깝다 |
| 보낸 곡으로 바로 가는 링크 | 없음. 설치판에는 곡을 지정하는 주소가 없어 목록에서 직접 골라야 한다 |

### 결정안
- [ ] 악보: 백엔드에서 MIDI → MusicXML(`music21` 후보), 화면은 OpenSheetMusicDisplay 또는 Verovio. 먼저 0단계 픽스처로 박자·쉼표·드럼 표기 품질을 비교한다
- [ ] 감상: 내보내기 화면에 "OpenKapell에서 열기" 추가. Next Route Handler가 MIDI를 올리고 음원 생성을 요청한 뒤 새 탭 링크를 보여 준다
- [ ] `OPENKAPELL_URL`이 있을 때만 버튼을 보인다. 두 앱이 같은 컴퓨터에서 도는 로컬 전용 기능이다
- [ ] `mergeMidi`는 그대로 두고 OpenKapell로 보낼 때만 트랙 이름을 바꾼다
- [ ] 같은 이름의 다른 MIDI는 409로 거절되므로 파일 이름에 시각이나 해시를 붙인다
- [ ] OpenKapell의 보안 장치(`gate.js`)와 `data/`는 고치지 않는다

## 6. 아키텍처 평가와 개편 (2026-12-30)

archify Code Analysis와 코드 대조로 평가했다. 폴더 사이의 의존 방향은 건강했다(오류 0, 경고 2). 문제는 정적 분석에 거의 드러나지 않는 `/audio` 파이프라인의 실행 구조에 있었다.

| 판단 | 근거 | 조치 |
| --- | --- | --- |
| 유지: Next 프론트엔드와 Python 백엔드 분리 | 모델 실행은 분 단위에 메모리 수 GB가 들어 웹 서버와 섞을 이유가 없다 | - |
| 유지: 한 페이지 흐름과 메모리 상태 | 음원이 Blob이라 화면을 나누면 저장 문제부터 생긴다 | 복구는 6단계에서 IndexedDB로 |
| 변경: React effect가 변환 순서를 제어 | 상태 저장이 다음 변환을 부르고, 재생성할 때는 플래그로 막아야 했다 | `lib/conversionQueue.ts` |
| 변경: API 함수가 React 상태를 직접 바꿈 | 완료와 실패가 호출자에게 전달되지 않았다 | `lib/api/`가 값이나 `ApiError`를 돌려줌 |
| 변경: 스템 정보가 세 파일에 흩어짐 | `others`와 `other`가 어긋나도 타입 검사가 못 잡았다 | `lib/stems.ts` |
| 변경: 악보 게시 실패가 내보내기를 막음 | Flat 키가 없으면 결과 파일도 받을 수 없었다 | 악보 없이 내보내기 |

이 개편을 버전 업그레이드보다 앞당겼다. F3~F10이 구조에서 나온 결함이라, 옛 구조에서 고치면 4단계에서 다시 써야 했기 때문이다.

이어서 F1(키 노출)과 F2(전체 삭제)도 고쳤다. 남은 구조 과제: `onExited` 연쇄로 이어지는 화면 전환, 460줄짜리 `PianoRoll`, 백엔드의 임시 폴더 공유(B1).
