#!/usr/bin/env bash
# 실제 백엔드 응답을 픽스처로 저장한다. 사용법: tests/fixtures/backend/generate.sh [백엔드 주소]
set -euo pipefail
API="${1:-http://127.0.0.1:8010}"
HERE="$(cd "$(dirname "$0")" && pwd)"
AUDIO="$HERE/../../../public/audio"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

post() { # <저장할 파일> <curl 인자...>
  local out="$1"
  shift
  curl -sS --fail-with-body -m 600 -o "$out" "$@"
  echo "saved $(basename "$out")"
}

# 분리 응답: 저장소 크기를 줄이려고 3초만 쓴다
post "$HERE/align-solo.wav" -F "audio_file=@$AUDIO/rude_alpha_guitar.wav" -F tempo=120 -F start_time=0 -F end_time=3 "$API/align-audio"
for mode in "Duet" "Small Band" "Full Band"; do
  name="$(echo "$mode" | tr 'A-Z ' 'a-z-')"
  post "$HERE/split-$name.zip" -F "audio_file=@$AUDIO/demo.mp3" -F "separation_mode=$mode" -F tempo=120 -F start_time=0 -F end_time=3 "$API/split-audio"
done

# MIDI 응답: 음이 충분하도록 15초 구간의 Full Band 스템을 변환한다
post "$TMP/full.zip" -F "audio_file=@$AUDIO/demo.mp3" -F "separation_mode=Full Band" -F tempo=120 -F start_time=0 -F end_time=15 "$API/split-audio"
unzip -q "$TMP/full.zip" -d "$TMP/stems"
for stem in vocals bass guitar piano other; do
  post "$HERE/midi-$stem.mid" -F "audio_file=@$TMP/stems/$stem.mp3" -F tempo=120 "$API/audio-to-midi"
done

# 데모 음원에는 드럼이 없어 빈 MIDI가 온다. 드럼이 있는 경우는 샘플로 만든 비트를 쓴다
post "$HERE/midi-drums-empty.mid" -F "audio_file=@$TMP/stems/drums.mp3" -F tempo=120 -F percussion=true "$API/audio-to-midi"
ffmpeg -v error -i "$AUDIO/kick-sample.mp3" -i "$AUDIO/snare-sample.mp3" -i "$AUDIO/hihat-sample.mp3" -filter_complex \
  "[0]aresample=44100,aformat=channel_layouts=mono,apad,atrim=0:1,asetpts=N/SR/TB[k];[1]aresample=44100,aformat=channel_layouts=mono,adelay=500,apad,atrim=0:1,asetpts=N/SR/TB[s];[2]aresample=44100,aformat=channel_layouts=mono,asplit=2[h1][h2];[h1]adelay=250,apad,atrim=0:1[a];[h2]adelay=750,apad,atrim=0:1[b];[k][s][a][b]amix=inputs=4:normalize=0,aloop=loop=11:size=44100[o]" \
  -map "[o]" -t 12 "$TMP/beat.wav"
post "$HERE/midi-drums.mid" -F "audio_file=@$TMP/beat.wav" -F tempo=120 -F percussion=true "$API/audio-to-midi"
