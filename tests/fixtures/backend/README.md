# 백엔드 응답 픽스처

`gabeserna/songscribe-api:latest`(v1.2.1)가 돌려준 실제 응답이다. 손으로 고치지 말고 `generate.sh`로 다시 만든다. 백엔드 실행 방법은 `docs/PLAN.md`의 0단계에 있다. `curl`, `unzip`, `ffmpeg`가 필요하다.

| 파일 | 요청 | 입력 |
| --- | --- | --- |
| `align-solo.wav` | `/align-audio` | `rude_alpha_guitar.wav` 0~3초를 요청. 끝 시각이 첫 마디 안쪽이라 백엔드가 무시하고 끝까지(12.2초) 돌려준 응답이다 |
| `split-*.zip` | `/split-audio` | `demo.mp3` 0~3초, 모드별 |
| `midi-<스템>.mid` | `/audio-to-midi` | `demo.mp3` 0~15초의 Full Band 스템 |
| `midi-drums-empty.mid` | `/audio-to-midi` (`percussion=true`) | 위와 같은 음원의 드럼 스템. 드럼이 없어 음이 0개 |
| `midi-drums.mid` | `/audio-to-midi` (`percussion=true`) | 저장소의 드럼 샘플로 만든 12초 비트 |

`demo.mp3`에는 기타만 있다. 보컬·베이스·피아노·기타 악기(`other`) MIDI의 음은 거의 무음인 스템에서 잘못 만들어진 것이다(`docs/PLAN.md`의 B5).
