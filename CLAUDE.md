# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 개요

Songscribe는 노래(파일 또는 YouTube 링크)를 악기별로 분리하고 MIDI와 악보로 바꾸는 Next.js 16(App Router) 웹 앱이다. 음원 분리는 별도 Python 백엔드([songscribe-api](https://github.com/gabe-serna/songscribe-api))가 하고, 악보는 브라우저 안에서 만든다. 이 저장소는 프론트엔드와, 그 백엔드에 덧씌우는 박자 찾기·음 인식(`scripts/backend/songscribe_local.py`)을 담는다. 원본 백엔드에는 라이선스가 없으므로 그 코드를 이 저장소로 옮기지 않고 불러 쓰기만 한다. 실행 중에는 백엔드 외의 외부 서비스를 쓰지 않는다(빌드할 때만 `next/font`가 Google Fonts에서 글꼴을 받는다).

## 명령

```bash
npm ci                # 의존성 설치 (package-lock.json 기준)
npm run local         # 백엔드(Docker)와 프로덕션 빌드를 함께 켠다. Ctrl+C로 함께 끈다 (scripts/local.mjs)
npm run dev           # 개발 서버 (localhost:3000)
npm run build         # 프로덕션 빌드 (타입 검사 포함)
npm run typecheck     # 타입 검사만
npm run lint          # ESLint
npm test              # 단위 테스트 (Vitest). 하나만: npx vitest run tests/unit/mergeMidi.test.ts
npm run test:e2e      # 화면 전체 흐름 (Playwright, 모의 백엔드). 하나만: npm run test:e2e -- -g "Solo"
npm run format        # 포맷 고치기 (Tailwind 클래스 정렬 포함). 검사만: npm run format:check
```

`.github/workflows/ci.yml`이 푸시할 때마다 포맷·린트·타입 검사, 단위 테스트, E2E(빌드 포함)를 돌린다.

린트는 경고도 실패로 친다. 예외로 둔 지적은 없다.

## 환경 변수 (`.env.local`)

`.env.example`을 복사해 만든다. 빌드는 없어도 되지만 `/audio` 흐름은 아래 값과 실행 중인 백엔드가 있어야 동작한다. 백엔드는 `npm run local`이 만드는 이미지(`scripts/backend/Dockerfile`)여야 한다. 원본 이미지에는 `/beats`가 없어 분리 단계에서 실패한다. YouTube 링크가 다시 막히면 그 파일의 버전을 올린다. `tests/fixtures/backend/`는 실제 백엔드 응답이므로 손으로 고치지 않고 `generate.sh`로 다시 만든다.

- `NEXT_PUBLIC_API_BASE_URL`: Python 백엔드 주소

## 아키텍처: `/audio` 파이프라인

핵심 기능은 모두 `app/audio/`의 한 페이지에서 일어난다. 단계(`upload → mode → options → separating → editing → exported`)와 폼 값은 `app/audio/audioFlow.ts`의 reducer 하나가 정하고, 그 단계에서 일어날 수 없는 이벤트는 무시한다. 페이드는 `page.tsx`의 `SwitchTransition`이 `step`만 보고 처리하며 흐름에는 영향을 주지 않는다. 사라지는 0.7초 동안에도 이전 화면은 살아 있으므로, 화면 안에서 지금 단계를 알아야 하면 `useTranscription()`이 아니라 prop으로 받는다.

의존 방향은 `app` → `components` → `utils` → `lib` 한쪽이다(`hooks`와 `components/ui`의 토스트만 예외). `lib`은 React와 화면을 모르며 다른 폴더를 가져오지 않는다.

- `lib/stems.ts`: 스템에 관한 모든 사실(이름, 표시 제목, 재생 음색, 병합 악기, 타악기 여부). 스템을 더하거나 바꿀 때는 이 파일만 고친다
- `lib/api/`: 백엔드 호출. 실패는 모두 `ApiError`(`status`, 서버에 닿지 못하면 `unreachable`)로 던지고, 사용자 문구는 호출한 화면이 정한다
- `lib/score/`: 합친 MIDI를 MusicXML, SVG, PDF로 바꾼다
- `lib/savedWork.ts`: 마지막 작업의 저장과 복구(IndexedDB)
- `lib/conversionQueue.ts`: 스템을 한 번에 하나씩 변환하는 큐

공유 상태는 `AudioProvider`의 `useTranscription()`으로 읽는다. `stems`는 `{ name, audioBlob, midi }` 배열이고 `midi.status`는 `pending`(차례 기다림)·`converting`·`ready`·`failed` 중 하나다. 분리가 끝나면 `lib/savedWork.ts`가 마지막 작업 하나를 IndexedDB에 저장하고, 업로드 화면이 이어 할지 묻는다. 이어 하면 편집 단계로 가고 끝나지 않은 변환만 다시 보낸다. 저장하는 모양을 바꾸면 그 파일의 `VERSION`을 올린다.

1. **입력** (`AudioForm` → `AudioPart1~3`, 제출은 `AudioProvider`의 `transcribe()`): 음원, 분리 모드, 시작·끝 시각과 템포를 받는다. YouTube 링크는 `POST /yt-to-mp3`로 파일을 받고, `app/audio/optionsSchema.ts`가 범위를 벗어난 값을 막는다.
2. **박자 찾기와 분리** (`findBeats()` → `separate()`): `POST /beats`가 박마다 시각과 마디 안의 순서를 돌려주고, 고른 구간을 마디의 처음과 끝까지 넓힌다. 분리는 그 구간으로 한다. 입력한 템포는 박을 찾을 범위를 좁히는 데만 쓰고, 화면과 악보에는 찾은 박의 평균을 적는다. Solo는 `POST /align-audio`의 결과를 `no_vocals` 스템 하나로 쓴다. 나머지 모드는 `POST /split-audio`가 돌려준 zip을 모두 읽은 뒤 돌려준다. zip 안의 파일 이름이 스템 이름이며, 모르는 이름이면 오류다.
3. **MIDI 변환** (`AudioProvider`의 `startConversion()`): 큐가 `POST /audio-to-midi`를 차례로 부른다. 음은 연주된 시각 그대로 오며 박에 맞춰져 있지 않다. 백엔드가 임시 폴더를 공유하므로 동시에 보내지 않고, 파일 이름도 요청마다 다르게 보낸다(새로고침으로 버려진 요청의 정리가 다음 요청과 겹친다). 재생성과 재시도(`regenerate()`)는 큐의 맨 앞에 들어가고, 그 사이 도착한 같은 스템의 옛 결과는 버린다.
4. **편집** (`MidiEditor` → `AudioMidiVisualizer` → `PianoRoll`): 원본은 wavesurfer.js, MIDI는 Tone.js Transport로 따로 재생한다. wavesurfer의 진행률이 피아노 롤 스크롤과 건반 표시를 움직인다. `pageUpdate`는 값에 의미가 없고, 토글되면 MIDI 재생을 멈추는 신호다. `PianoRoll`은 화면만 맡고, 그리기는 `utils/drawPianoRoll.ts`, 소리는 `hooks/use-roll-player.ts`(→ `utils/rollPlayer.ts`)가 맡는다. Transport는 악보 재생과 함께 쓰는 전역 하나라서, 자기가 시작한 재생만 멈춰야 한다.
5. **내보내기** (`MidiEditor.startMerge` → `utils/mergeMidi.ts` → `ExportView` → `lib/score/engraver.ts` → `SheetMusic`): `beats`를 따라 음을 일정한 템포의 자리로 옮기며 스템 MIDI를 합치고(`lib/score/beatGrid.ts`), 악보를 만들어 보여 준다. 그래서 합친 MIDI는 원본 음원과 나란히 재생하면 조금씩 어긋난다. 재생, PDF, MusicXML도 여기서 나온다. 악보 만들기에 실패해도 MIDI와 음원은 받을 수 있다.

### 악보 만들기

`webmscore`(MuseScore의 WebAssembly판)가 MIDI를 MusicXML과 PDF로 바꾸고, Verovio가 화면에 그린다. 각 단계가 필요한 이유는 `docs/LOCAL_SCORE.md`에 있다. 고치기 전에 읽는다.

- 엔진 파일은 `predev`·`prebuild`가 `public/vendor/`로 복사한다. `import "webmscore"`를 쓰면 CDN에서 엔진을 받으므로 쓰지 않는다
- 작업마다 Worker를 새로 만든다. 한 인스턴스로 파일을 두 번 열면 메모리 오류가 날 수 있다
- 내려받는 MIDI는 원래 합친 MIDI이고, 읽기 쉽게 정리한 MIDI(`quantizeMidi`)는 악보에만 쓴다
- `webmscore`는 GPL이다. 앱을 공개 배포하면 GPL 조건을 따라야 한다

## 주의할 점

- 누르는 것은 `div`나 아이콘의 `onClick`이 아니라 `button`으로 만들고, 아이콘뿐이면 `aria-label`을 붙인다. E2E가 두 테마의 모든 화면을 axe로 검사하고, 키보드만으로 업로드부터 내려받기까지 간다. 화면이 바뀌면 `page.tsx`가 새 화면의 `h1`(없으면 `role="status"`)로 초점을 옮기므로 새 화면에도 둘 중 하나가 있어야 한다.
- `tests/e2e/`는 프로덕션 빌드를 띄우고 `tests/fixtures/backend/`로 답하는 모의 백엔드(4010번)를 쓴다. 실제 백엔드는 필요 없다. 127.0.0.1 외의 주소에 요청하면 실패한다.
- `utils/triggerNote.ts`는 드럼 음 이름(`D2` = 스네어 등)을 샘플에 직접 연결하고, 모르는 음은 킥으로 친다.
- `MidiSlider`의 `name`은 `MidiEditor`가 읽는 FormData 키(`note_segmentation` 등)로 이어진다. 주파수 슬라이더의 값은 Hz가 아니라 `utils/sliderFrequencyScaling.ts` 배열의 인덱스다.
- MIDI 파싱에는 `@tonejs/midi`가 아니라 `tonejs-midi-fix`를 쓴다.
- Tailwind 4라서 설정 파일이 없다. 테마와 직접 만든 클래스는 `app/globals.css`에 있다. `space-y-*`를 쓰는 부모의 자식에 `mt-*`를 주면 두 간격이 더해진다.
