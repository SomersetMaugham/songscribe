# 로컬 악보 명세

Flat.io를 없애고 악보 만들기·표시·재생·내려받기를 모두 브라우저 안에서 한다. 아래에서 "확인함"은 2026-12-30에 실제로 실행해 본 사실이다.

## 1. 완료 조건

1. 앱이 `flat.io`, `jsdelivr.net`, `unpkg.com`을 포함해 백엔드와 자기 자신 외의 주소에 요청하지 않는다.
2. 내보내기 화면에서 악보를 쪽 단위로 보고, 재생·정지하고, PDF와 MusicXML을 받을 수 있다.
3. 악보 만들기에 실패해도 MIDI와 음원은 받을 수 있다.
4. `npm run typecheck`, `npm test`, `npm run test:e2e`가 통과한다.

## 2. 처리 순서

```
스템 MIDI + 박 ─(mergeMidi)→ 합친 MIDI ─(quantizeMidi)→ 정리한 MIDI ─(webmscore Worker 1)→ MusicXML
  ─(correctMusicXml)→ 고친 MusicXML ─(webmscore Worker 2)→ 임시표가 붙은 MusicXML
  ─(removePercussionKeys)→ 최종 MusicXML ─┬(Verovio Worker)→ 쪽별 SVG + 타임라인
                                          └(webmscore Worker 3, 누를 때만)→ PDF
```

내려받는 MIDI와 재생에 쓰는 MIDI는 격자에 맞추지 않은 원래 합친 MIDI다.

### 확인한 사실과 그에 따른 규칙

| 확인한 사실                                                                                                                                                             | 규칙                                                                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `webmscore`의 `browser` 진입점(`webmscore.cdn.mjs`)은 jsDelivr에서 엔진을 받는다                                                                                        | `webmscore.mjs`와 엔진 파일을 `public/vendor/`로 복사해 직접 제공한다. 번들러로 `import "webmscore"` 하지 않는다 |
| 한 인스턴스에서 MIDI를 연 뒤 `destroy()`하고 MusicXML을 열면 `memory access out of bounds`로 죽는다                                                                     | 작업마다 새 Worker를 만들고 끝나면(실패해도) `terminate()` 한다                                                  |
| 음이 격자에서 벗어나면 MuseScore가 템포를 다시 추정한다(97 → 145)                                                                                                       | 넘기기 전에 16분음표 격자에 맞춘다. 맞추면 97, 120, 143이 그대로 유지된다                                        |
| MuseScore가 MIDI의 조표를 무시하고 추정한다(Eb minor → 샵 3개)                                                                                                          | MusicXML에서 조표와 음이름 표기를 고친다                                                                         |
| 고친 MusicXML을 바로 Verovio에 넣으면 필요한 임시표가 빠진다                                                                                                            | webmscore로 한 번 더 열고 저장해 임시표를 만들게 한다                                                            |
| 파트 이름이 `Mallet Synthesizer, vocals`, 둘째 단 약칭이 `Mal. Syn.`으로 나온다. 쉼표 뒤가 MIDI 트랙 이름(스템 이름)이다                                                | 이름과 약칭을 모두 `lib/stems.ts`의 `title`로 바꾼다                                                             |
| 음이 없는 트랙은 악보에서 파트가 통째로 빠진다. 모든 트랙이 비면 파트가 없는 XML이 나온다                                                                               | 파트는 순서가 아니라 트랙 이름으로 찾는다. 파트가 하나도 없으면 오류로 처리한다                                  |
| MuseScore는 두 단으로 나눌 음과 성부를 스스로 정해 쉼표가 많고 한 가락이 여러 성부로 쪼개진다. 이름과 채널이 같은 이웃한 피아노 트랙 둘은 한 악기의 두 단 보표로 읽는다 | 보표를 미리 나눠 이웃한 트랙 둘로 넘긴다                                                                         |
| MuseScore가 짧게 끊긴 음마다 스타카토를 붙이고, 음역에 따라 가온음자리표를 고른다                                                                                       | 스타카토를 지우고, 가온음자리표는 음역에 맞춰 높은음·낮은음자리표로 바꾼다                                       |
| 드럼 보표에도 조표가 그려진다                                                                                                                                           | 드럼 파트의 `<key>`를 지운다                                                                                     |
| Verovio는 마디 중간의 음자리표 변경을 엉뚱한 곳에 그려 음이 다르게 읽힌다(낮은 F♯이 높은 D♯으로 보임)                                                                   | 파트마다 음자리표를 처음 한 번만 쓰고 바꾸지 않는다. 두 단 보표는 높은음·낮은음자리표로 고정한다                 |
| 기본 글꼴에 한글이 없어 PDF에서 한글 제목이 사라진다. `WebMscore.load(형식, 데이터, [글꼴])`에 Pretendard OTF를 주면 한글과 가나가 나온다. 한자는 나오지 않는다         | PDF를 만들 때 Pretendard를 함께 넘긴다. 한자는 알려진 한계로 둔다                                                |

## 3. 파일별 명세

### `scripts/copy-score-engines.mjs`

`node_modules`에서 아래 파일을 복사한다. 원본이 없으면 0이 아닌 코드로 끝난다. `package.json`의 `predev`와 `prebuild`가 부른다. `/public/vendor/`는 `.gitignore`에 넣는다.

- `public/vendor/webmscore/`: `webmscore.mjs`, `webmscore.lib.wasm`, `webmscore.lib.mem.wasm`, `webmscore.lib.data`
- `public/vendor/verovio/`: `dist/verovio.mjs`, `dist/verovio-module.mjs`
- `public/vendor/fonts/`: `pretendard/dist/public/static/Pretendard-Regular.otf`

### `lib/score/quantizeMidi.ts`

`quantizeMidi(midi: ArrayBuffer): ArrayBuffer`. 연주를 읽기 쉬운 악보로 정리한다. 한 칸은 16분음표(`ppq / 4` 틱)다.

- 반 칸 안에서 함께 시작한 음은 화음으로 묶고 시작과 길이를 같게 한다.
- 시작은 8분음표 자리를 먼저 쓰고, 0.7칸 넘게 벗어났을 때만 16분음표 엇박에 적는다. 두 화음이 한 자리를 다투면 각각 가장 가까운 칸으로 옮긴다.
- 다음 음까지 두 칸 이하로 비면 앞 음을 늘이고, 겹치면 앞 음을 끊는다. 그래서 한 보표에는 성부가 하나만 나온다. 북소리는 다음 소리까지, 길어도 4분음표다.
- 두 단으로 적는 스템(`lib/stems.ts`의 `twoStaves`)은 트랙을 둘로 나눈다. 악기는 가온다가 기준이고, 노래는 함께 부르면 위아래로, 혼자 부르면 앞 음과 가까운 쪽으로 나눈다.
- 템포, 박자표, 조표, 트랙 이름, 채널은 유지한다. MIDI 파싱은 `tonejs-midi-fix`를 쓴다.

### `lib/score/beatGrid.ts`

`createBeatGrid(beats, firstSound)`: 음원의 시각을 악보의 박으로 바꾸는 `toBeats`와 한 마디의 박 수를 준다. 박과 박 사이를 나눠 재므로 연주가 빨라지거나 느려져도 마디가 밀리지 않는다. 첫 박보다 앞선 음이 있으면 마디를 앞에 더한다. 박이 없는 옛 저장 작업은 `steadyBeats(tempo)`로 연다.

### `lib/score/musicXml.ts` (순수 함수, React·브라우저 API 없음)

입력은 webmscore가 만든 XML뿐이므로 문자열 처리로 충분하다.

- `fifthsOf(key: string): number | null`: `"Eb minor"` → -6, `"C major"` → 0, `"F# minor"` → 3. 읽을 수 없으면(`"Unknown key"`) `null`.
- `correctMusicXml(xml, { title, key, parts })`: `parts`는 `{ name, title, percussion }[]`이다.
  1. 파트 이름과 약칭을 `title`로 바꾼다.
  2. 곡 제목을 `<work><work-title>`로 넣고 기존 `work`와 `movement-title`은 지운다. 제목은 XML 이스케이프한다.
  3. 조를 알면 모든 `<fifths>`를 그 값으로 바꾸고, 기존 `<accidental>`을 지우고, 음이름을 다시 쓴다. **울리는 음높이는 하나도 바뀌지 않아야 한다.** 조를 모르면 이 단계를 건너뛴다.
     - 음이름은 5도권 위치 `k`(F=-1, C=0, G=1, … B♭=-2)로 정한다. `lo = clamp(fifths - 3, -7, 1)`이고 `lo`부터 `lo + 11`까지에서 음높이가 같은 `k`를 고른다. `step = "FCGDAEB"[(k + 1) mod 7]`, `alter = floor((k + 1) / 7)`. 옥타브는 음높이가 유지되도록 다시 계산한다(B♯, C♭ 주의).
  4. 음자리표를 고정한다(조를 몰라도 한다). 파트의 첫 `<attributes>`에 있는 `<clef>`만 남기고 나머지는 지운다. 첫 `<attributes>`에 `<staves>2</staves>`가 있으면 1번 보표는 G2, 2번 보표는 F4로 쓴다. 비게 된 `<attributes>`는 지운다.
- `removePercussionKeys(xml, parts)`: 드럼 파트의 `<key>`를 지운다. 이때 파트 이름은 이미 `title`이다.

### `lib/score/engine.worker.ts`, `lib/score/engraver.ts`

- Worker는 `new Worker(new URL("./engine.worker.ts", import.meta.url))`로 만들고, 엔진은 Worker 안에서 `/vendor/…` 주소를 `import(/* webpackIgnore: true */ url)`로 불러온다.
- `createMusicXml(midi, { title, key, stems: StemName[] }): Promise<string>`: 최종 MusicXML. 파트가 없으면 던진다.
- `renderScore(xml): Promise<{ pages: string[]; timeline: TimelineEntry[] }>`: `TimelineEntry`는 `{ ms, on: string[], off: string[], page }`(`page`는 0부터). Verovio의 `renderToTimemap({ includeMeasures: true })`와 `getPageWithElement`로 만든다. Verovio 옵션은 A4(`pageWidth: 2100, pageHeight: 2970, scale: 50, footer: "none"`).
- `createPdf(xml): Promise<Blob>`.
- 작업 하나가 60초를 넘으면 오류로 끝낸다. `onerror`와 `messageerror`도 오류로 돌려준다.

### `utils/triggerNote.ts`, `utils/scorePlayer.ts`

- `PianoRoll.tsx`에 있는 드럼 음 대응(`B3` 킥, `D2` 스네어, `B2` 탐, `F#2` 하이햇, `C#3` 크래시, 그 외 킥)과 소리 내기 `switch`를 `utils/triggerNote.ts`로 옮겨 둘이 함께 쓴다. `PianoRoll`의 동작은 바꾸지 않는다.
- `createScorePlayer(midi: ArrayBuffer, { onEnd })` → `{ play(), pause(), stop(), dispose(), readonly seconds }`. 트랙 이름(스템 이름)으로 음색을 고른다. 첫 `play()`는 `Tone.start()`와 `Tone.loaded()`를 기다린 뒤 시작한다. 기다리는 동안 `dispose()`되면 시작하지 않는다. `dispose()`는 예약을 모두 취소하고 만든 노드를 정리한다.

### `components/SheetMusic.tsx`

- props: `{ musicXml: string; midi: ArrayBuffer }`.
- 상자 크기는 지금 악보 칸(`h-[400px] max-w-[800px] xl:h-[565.6px]`)과 같다. 종이는 어두운 테마에서도 흰색이다. 쪽은 폭에 맞추고 세로로 스크롤한다.
- 조작: 이전 쪽, 다음 쪽, `1 / 3` 형식의 쪽 번호, 재생/일시정지, 처음으로. 아이콘 단추에는 `aria-label`(`Previous page`, `Next page`, `Play`, `Pause`, `Back to start`)을 단다.
- 재생 중에는 울리는 음을 `#ca8a04`로 표시하고, 쪽이 바뀌면 따라 넘긴다. 매 프레임 React 상태를 바꾸지 않는다.
- SVG는 `DOMParser`(`image/svg+xml`)로 읽어 넣는다. 화면에서 사라지면 재생을 멈추고 정리한다.

### `app/audio/`

- `mergeMidi`가 끝나면 `MidiEditor`는 바로 `onExport()`를 부른다. `PublishedScore`와 게시 코드는 없앤다.
- `ExportView`가 열리면 `createMusicXml`을 부른다. 만드는 동안 `Creating sheet music...`, 실패하면 지금 문구 `Sheet music viewer unavailable. You can still download your files.`를 보여 준다.
- `Export` 목록에 `Sheet Music PDF`(`<곡 이름>.pdf`)와 `MusicXML`(`<곡 이름>.musicxml`)을 더한다. 악보가 준비됐을 때만 보인다. PDF 만들기에 실패하면 토스트로 알리고, 만드는 동안 두 번 누를 수 없다.

### 삭제

`lib/api/flat.ts`, `lib/server/`, `app/api/`, `vercel.json`, `tests/unit/flat.test.ts`, 모의 백엔드와 E2E의 Flat 코드, `.env.example`과 `playwright.config.ts`의 Flat·cron 변수.

## 4. 테스트

- 단위: `createBeatGrid`(흔들리는 박, 마디 중간 시작, 못갖춘마디), `quantizeMidi`(격자, 화음, 틈과 겹침, 보표 나누기, 템포·조표·이름 유지), `fifthsOf`, `correctMusicXml`(모든 조표 -7~7에서 음높이 보존, 이름, 이스케이프, 모르는 조), `removePercussionKeys`.
- E2E: Full Band로 내보내 악보가 보이고, 받은 MusicXML의 `<fifths>`가 -6, 템포가 120, 파트 이름과 약칭이 `title`이며, PDF가 `%PDF`로 시작한다. 재생하면 음이 표시된다. 엔진 파일 요청을 막으면 안내 문구가 나오고 MIDI는 받을 수 있다. 모든 테스트에서 127.0.0.1 외의 요청이 없어야 한다.

## 5. 라이선스

`webmscore`는 GPL, Verovio는 LGPL-3.0, Pretendard는 OFL-1.1이다. 혼자 쓸 때는 제약이 없지만 앱을 공개 배포하면 GPL 조건을 따라야 한다.
