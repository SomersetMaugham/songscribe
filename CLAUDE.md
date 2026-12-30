# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 개요

Songscribe는 노래(파일 또는 YouTube 링크)를 악기별로 분리하고 MIDI와 악보로 바꾸는 Next.js 14(App Router) 웹 앱이다. 이 저장소는 **프론트엔드만** 담는다. 음원 분리·MIDI 변환은 별도 Python 백엔드([songscribe-api](https://github.com/gabe-serna/songscribe-api))가 하고, 악보 표시는 Flat.io API를 쓴다.

## 명령

```bash
npm ci                # 의존성 설치 (package-lock.json 기준)
npm run dev           # 개발 서버 (localhost:3000)
npm run build         # 프로덕션 빌드 (타입 검사 포함)
npx tsc --noEmit      # 타입 검사만
npx prettier --check app components utils hooks lib   # 포맷 검사 (Tailwind 클래스 정렬 플러그인 포함)
```

테스트 프레임워크와 ESLint 설정은 없다. `components/ui/form.tsx`, `components/ui/skeleton.tsx`, `hooks/use-toast.ts`는 원래부터 Prettier 검사에 걸린다.

## 환경 변수 (`.env.local`)

`.env.example`을 복사해 만든다. 빌드는 없어도 되지만 `/audio` 흐름은 아래 값과 실행 중인 백엔드가 있어야 동작한다. 로컬 백엔드 실행 명령은 `docs/PLAN.md`의 0단계에 있다. `tests/fixtures/backend/`는 실제 백엔드 응답이므로 손으로 고치지 않고 `generate.sh`로 다시 만든다.

- `NEXT_PUBLIC_API_BASE_URL`: Python 백엔드 주소
- `NEXT_PUBLIC_FLAT_APP_ID`: Flat 임베드용 앱 ID
- `NEXT_PUBLIC_FLAT_API_KEY`: Flat REST API 키. 브라우저에서 직접 호출하므로 클라이언트 번들에 노출된다
- `CRON_SECRET`: `/api/cron` 인증용 (서버 전용)

## 아키텍처: `/audio` 파이프라인

핵심 기능은 모두 `app/audio/`의 한 페이지에서 일어난다. 단계 전환은 라우팅이 아니라 `CSSTransition`과 로컬 상태로 하며, 다음 단계가 이전 단계의 `onExited` 콜백에서 시작되는 곳이 많다. 전환을 고치면 제출 흐름도 깨질 수 있다.

공유 상태는 `AudioProvider`의 `AudioContext`에 있다(Web Audio의 전역 `AudioContext`와 이름이 같으니 주의). `audioForm`은 입력값, `audioStorage`는 스템 이름 → `{ name, audioBlob, midiBlob }` 맵이다. 전부 메모리에만 있어 새로고침하면 사라진다.

1. **입력** (`AudioForm` → `AudioPart1~3`): 음원, 분리 모드, 시작·끝 시각과 템포를 받는다. YouTube 링크는 `POST /yt-to-mp3`로 파일을 받고, 템포가 비어 있으면 브라우저에서 감지한다(`utils/getTempo.ts`, 실패 시 120).
2. **분리** (`utils/isolateAudio.ts`): Solo는 `POST /align-audio`를 호출해 결과를 `no_vocals` 스템 하나로 저장한다. 나머지 모드는 `POST /split-audio`가 돌려준 zip을 풀며, **zip 안의 파일 이름이 스템 키가 된다**.
3. **MIDI 변환** (`app/audio/page.tsx` + `utils/getMidi.ts`): `audioStorage`가 바뀔 때마다 도는 effect가 `midiBlob`이 없는 스템 하나를 `POST /audio-to-midi`로 변환해 저장하고, 그 저장이 effect를 다시 돌려 다음 스템으로 넘어간다. 스템을 재생성할 때는 `midiBlob`을 `null`로 만들기 때문에, `MidiEditor`가 `conversionFlag(true)`로 이 루프를 막아 중복 변환을 피한다.
4. **편집** (`MidiEditor` → `AudioMidiVisualizer` → `PianoRoll`): 원본은 wavesurfer.js, MIDI는 Tone.js Transport로 따로 재생한다. wavesurfer의 진행률이 피아노 롤 스크롤과 건반 표시를 움직인다. `pageUpdate`는 값에 의미가 없고, 토글되면 MIDI 재생을 멈추는 신호다.
5. **내보내기** (`MidiEditor.startMerge` → `utils/mergeMidi.ts` → `utils/flat.ts` → `ExportView`): 스템 MIDI를 합쳐 Flat에 public 악보로 올리고 임베드한다.

### Flat.io 악보 한도

Flat이 402(악보 한도 초과)를 돌려주면 서버 액션 `utils/clearScores.ts`가 `/api/cron`을 호출해 비운 뒤 한 번 재시도한다. 그래도 실패하면 `flatScore`에 `"error-402"`를 넣어 악보 없이 내보내기 화면을 보여 준다. `/api/cron`은 **Flat 앱의 모든 악보를 삭제**하며 `vercel.json`에 따라 매일 05:00 UTC에도 돈다. 실제 키로 로컬에서 호출하면 운영 악보가 지워질 수 있다.

## 주의할 점

- 스템을 추가하거나 이름을 바꿀 때는 `utils/types.ts`(`Tracks`, `AudioStorage`), `utils/mergeMidi.ts`(`instrumentMap`), `utils/synthInit.ts`(`"No Vocals"`처럼 표시용 제목으로 분기)를 함께 고친다. 현재 타입에는 `others`, 나머지 두 곳에는 `other`/`Other`로 적혀 있고, zip 키는 캐스팅되므로 타입 검사가 이 불일치를 잡지 못한다.
- `"drums"`는 특별 취급된다: 요청에 `percussion=true`를 붙이고, MIDI 조정 패널을 숨기며, 합칠 때 채널 9를 쓴다. `PianoRoll`은 특정 노트 이름(`B3` = 킥 등)을 드럼 샘플에 연결한다.
- API 유틸은 HTTP 상태 코드를 `Error.message` 문자열로 던지고(`"402"`, `"401"`), 호출하는 쪽이 이 문자열로 분기해 토스트 문구를 고른다. 메시지 형식을 바꾸면 양쪽을 함께 고친다.
- `MidiSlider`의 `name`은 `MidiEditor`가 읽는 FormData 키(`note_segmentation` 등)로 이어진다. 주파수 슬라이더의 값은 Hz가 아니라 `utils/sliderFrequencyScaling.ts` 배열의 인덱스다.
- MIDI 파싱에는 `@tonejs/midi`가 아니라 `tonejs-midi-fix`를 쓴다.
- `cn`은 `@/lib/utils`에서 가져온다(shadcn/ui 설정 기준). `utils/cn.ts`는 쓰이지 않는 중복이다.
