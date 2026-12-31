"""원본 백엔드에 덧씌우는 박자 찾기와 음 인식.

원본은 템포가 끝까지 일정하다고 보고 음을 정수 템포의 격자에 맞춘다. 사람이 연주한 곡은
빠르기가 흔들려서 뒤로 갈수록 마디가 어긋난다. 여기서는 실제 박의 위치를 따로 알려 주고,
음은 연주된 시각 그대로 돌려준다. 박에 맞추는 일은 앱이 한다(lib/score/).

분리(Demucs)와 YouTube 다운로드는 원본 코드를 그대로 부른다.
"""

import os
import tempfile
from concurrent.futures import Executor, ProcessPoolExecutor
from multiprocessing import get_context
from pathlib import Path
from typing import Optional

# TensorFlow(adtof, basic_pitch)보다 먼저 불러야 한다. 순서가 바뀌면 프로세스가 죽는다
import torch  # noqa: F401, I001

import librosa
import numpy as np
import pretty_midi
import soundfile as sf
from adtof.model.model import Model
from basic_pitch.inference import predict
from fastapi import BackgroundTasks, File, Form, Request, UploadFile
from fastapi.responses import JSONResponse, Response
from madmom.features.downbeats import (
    DBNDownBeatTrackingProcessor,
    RNNDownBeatProcessor,
)

from moseca.api import main as backend
from songscribe_separator import separate

app = backend.app

# 이보다 작은 스템에는 연주가 없다. 다른 악기가 새어 든 소리에서 없는 음이 만들어진다
SILENT_STEM_DB = -50
# 스템의 큰 소리보다 이만큼 작은 곳에서 나온 음은 버린다
QUIET_NOTE_DB = -30
# 첫 박의 어택이 잘리지 않도록 조금 앞에서 자른다
LEAD_IN_SECONDS = 0.05
FALLBACK_TEMPO = 120


def replace_route(path: str):
    """원본의 같은 주소를 지우고 새 함수를 연결한다."""
    app.router.routes[:] = [
        route for route in app.router.routes if getattr(route, "path", None) != path
    ]
    return app.post(path)


# --- 박자 -----------------------------------------------------------------


def track_beats(path: str, tempo: Optional[float]) -> list[tuple[float, int]]:
    """박의 시각과 마디 안의 순서(1이 첫 박)를 찾는다."""
    limits = (
        {"min_bpm": tempo * 0.85, "max_bpm": tempo * 1.18}
        if tempo
        else {"min_bpm": 55, "max_bpm": 215}
    )
    tracker = DBNDownBeatTrackingProcessor(beats_per_bar=[3, 4], fps=100, **limits)
    found = tracker(RNNDownBeatProcessor()(path))
    return [(float(time), int(position)) for time, position in found]


def even_beats(duration: float, tempo: Optional[float]) -> list[tuple[float, int]]:
    interval = 60 / (tempo or FALLBACK_TEMPO)
    count = max(2, int(duration / interval) + 1)
    return [(index * interval, index % 4 + 1) for index in range(count)]


def choose_section(
    beats: list[tuple[float, int]],
    duration: float,
    start_time: Optional[float],
    end_time: Optional[float],
) -> tuple[float, float]:
    """요청한 구간을 다 담으면서 마디의 처음에서 시작하고 끝나게 넓힌다."""
    downbeats = [time for time, position in beats if position == 1]
    start, end = 0.0, duration
    if start_time:
        before = [time for time in downbeats if time <= start_time + LEAD_IN_SECONDS]
        start = max(0.0, before[-1] - LEAD_IN_SECONDS) if before else 0.0
    if end_time:
        after = [time for time in downbeats if time >= end_time - LEAD_IN_SECONDS]
        end = after[0] if after else duration
    return start, end


@app.post("/beats")
def find_beats(
    audio_file: UploadFile = File(...),
    tempo: Optional[float] = Form(None),
    start_time: Optional[float] = Form(None),
    end_time: Optional[float] = Form(None),
):
    with tempfile.TemporaryDirectory() as folder:
        path = save_upload(audio_file, folder)
        duration = librosa.get_duration(path=path)
        beats = track_beats(path, tempo)
    if len(beats) < 2:
        beats = even_beats(duration, tempo)
    start, end = choose_section(beats, duration, start_time, end_time)
    return {
        "start": round(start, 3),
        "end": round(end, 3),
        "beats": [
            {"time": round(time - start, 3), "position": position}
            for time, position in beats
            if start <= time <= end
        ],
    }


# --- 자르기와 분리 --------------------------------------------------------


def cut_audio(audio_file, _tempo, output_dir, start_time=None, end_time=None):
    """원본의 align_audio를 대신한다. 받은 시각에서 그대로 자르고 스테레오를 유지한다."""
    start = start_time or 0
    samples, rate = librosa.load(
        audio_file,
        sr=None,
        mono=False,
        offset=start,
        duration=end_time - start if end_time else None,
    )
    output = Path(output_dir) / f"processed_{os.path.basename(audio_file)}"
    sf.write(output, samples.T, rate)
    return start


class FreshProcessExecutor(Executor):
    """작업마다 새 프로세스를 띄우고 끝나면 없앤다.

    원본은 끝난 프로세스를 살려 두어, 짧은 곡도 아홉 번쯤 나누면 메모리가 모자라 서버가 꺼진다.
    """

    def submit(self, fn, /, *args, **kwargs):
        pool = ProcessPoolExecutor(max_workers=1, mp_context=get_context("spawn"))
        future = pool.submit(fn, *args, **kwargs)
        pool.shutdown(wait=False)
        return future


# process_audio_file이 이 이름들로 부른다
backend.align_audio = cut_audio
backend.separator = separate
backend.cpu_bound_executor = FreshProcessExecutor()


@replace_route("/split-audio")
async def split_audio(
    request: Request,
    background_tasks: BackgroundTasks,
    audio_file: UploadFile = File(...),
    separation_mode: backend.SeparationMode = Form(...),
    start_time: float = Form(0),
    end_time: Optional[float] = Form(None),
):
    folder = Path("data/temp")
    folder.mkdir(parents=True, exist_ok=True)
    return await backend.process_audio_file(
        request=request,
        input_file_path=Path(save_upload(audio_file, folder)),
        separation_mode=separation_mode,
        tempo=FALLBACK_TEMPO,
        start_time=start_time,
        end_time=end_time,
        background_tasks=background_tasks,
    )


@replace_route("/align-audio")
def align_audio(
    audio_file: UploadFile = File(...),
    start_time: float = Form(0),
    end_time: Optional[float] = Form(None),
):
    with tempfile.TemporaryDirectory() as folder:
        path = save_upload(audio_file, folder)
        cut_audio(path, None, folder, start_time, end_time)
        content = (Path(folder) / f"processed_{os.path.basename(path)}").read_bytes()
    return Response(content, media_type=audio_file.content_type or "audio/mpeg")


# --- 음 인식 --------------------------------------------------------------


@replace_route("/audio-to-midi")
def audio_to_midi(
    audio_file: UploadFile = File(...),
    onset_threshold: float = Form(0.5),
    frame_threshold: float = Form(0.3),
    minimum_note_length: float = Form(127.7),
    minimum_frequency: Optional[float] = Form(None),
    maximum_frequency: Optional[float] = Form(None),
    tempo: float = Form(FALLBACK_TEMPO),
    percussion: bool = Form(False),
):
    try:
        with tempfile.TemporaryDirectory() as folder:
            path = save_upload(audio_file, folder)
            samples, rate = librosa.load(path, sr=22050)
            midi = pretty_midi.PrettyMIDI(initial_tempo=tempo)
            instrument = pretty_midi.Instrument(program=0, is_drum=percussion)
            midi.instruments.append(instrument)

            if decibels(np.sqrt(np.mean(samples**2))) >= SILENT_STEM_DB:
                if percussion:
                    instrument.notes = transcribe_drums(path, folder)
                else:
                    _, _, events = predict(
                        path,
                        onset_threshold=onset_threshold,
                        frame_threshold=frame_threshold,
                        minimum_note_length=minimum_note_length,
                        minimum_frequency=minimum_frequency or None,
                        maximum_frequency=maximum_frequency or None,
                    )
                    notes = [
                        pretty_midi.Note(round(127 * amplitude), pitch, start, end)
                        for start, end, pitch, amplitude, _ in events
                    ]
                    instrument.notes = drop_false_notes(notes, samples, rate)
                    midi.key_signature_changes.append(find_key(path))

            output = Path(folder) / "output.mid"
            midi.write(str(output))
            return Response(output.read_bytes(), media_type="audio/midi")
    except Exception as error:
        print(f"Error: {error!r}")
        return JSONResponse({"error": "MIDI conversion failed"}, status_code=500)


def transcribe_drums(path: str, folder: str) -> list[pretty_midi.Note]:
    model, settings = Model.modelFactory(
        modelName="Frame_RNN", scenario="adtofAll", fold=0
    )
    output = Path(folder) / "drums"
    model.predictFolder(path, str(output), **settings)
    return [
        note
        for file in output.rglob("*.mid")
        for instrument in pretty_midi.PrettyMIDI(str(file)).instruments
        for note in instrument.notes
    ]


def find_key(path: str) -> pretty_midi.KeySignature:
    found = backend.detect_key(path)
    name = f"{found['key']} {found['mode'].lower()}"
    return pretty_midi.KeySignature(pretty_midi.key_name_to_key_number(name), 0)


def drop_false_notes(
    notes: list[pretty_midi.Note], samples: np.ndarray, rate: int
) -> list[pretty_midi.Note]:
    """소리가 거의 없는 곳의 음과, 더 센 음의 배음을 따로 적은 음을 뺀다."""
    hop = 512
    level = decibels(librosa.feature.rms(y=samples, hop_length=hop)[0])
    floor = np.percentile(level, 95) + QUIET_NOTE_DB

    def is_audible(note: pretty_midi.Note) -> bool:
        first = int(note.start * rate / hop)
        return level[first : max(first + 1, int(note.end * rate / hop))].max() >= floor

    def is_overtone(note: pretty_midi.Note) -> bool:
        return any(
            note.pitch - other.pitch in (12, 19, 24)
            and other.velocity > note.velocity * 1.3
            and min(note.end, other.end) - max(note.start, other.start)
            > (note.end - note.start) / 2
            for other in notes
        )

    return [note for note in notes if is_audible(note) and not is_overtone(note)]


def decibels(amplitude):
    return 20 * np.log10(np.maximum(amplitude, 1e-9))


def save_upload(upload: UploadFile, folder) -> str:
    """올라온 이름에서 폴더 부분을 떼어 정해진 폴더 밖에 쓰지 못하게 한다."""
    path = os.path.join(folder, os.path.basename(upload.filename or "audio"))
    with open(path, "wb") as file:
        file.write(upload.file.read())
    return path
