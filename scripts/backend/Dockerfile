# 원본 백엔드에서 YouTube를 받는 도구만 새것으로 바꾼다. 시험한 판에 고정한다.
# YouTube가 다시 막히면 yt-dlp와 deno의 버전을 올린다. local.mjs가 알아서 새로 만든다.
FROM gabeserna/songscribe-api@sha256:68336acb9e3b75b6874ee10a7d1f224bb8c96ca1ec56a90ed651540f39961e76

# yt-dlp는 PATH의 deno로 YouTube의 JavaScript를 풀어 음원 주소를 얻는다
RUN /app/venv/bin/python -m pip install --no-cache-dir \
    "yt-dlp[default]==2026.12.12" "deno==2.9.10" \
  && ln -s /app/venv/bin/deno /usr/local/bin/deno
