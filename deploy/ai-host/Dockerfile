FROM python:3.11-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PATH=/opt/main/bin:$PATH AI_GESTURESIGN_PYTHON=/opt/word/bin/python \
    AI_MAX_SESSIONS=1 AI_TF_THREADS=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 \
    AI_TRACE_DIR="" HOME=/home/app
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates libgl1 libglib2.0-0 libportaudio2 libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --uid 10001 --create-home app
COPY ai_service/requirements*.txt ai_service/
COPY ai_service/gesturesign_runtime/requirements*.txt ai_service/gesturesign_runtime/
COPY deploy/ai-host/install-dependencies.py /tmp/install-dependencies.py
RUN python /tmp/install-dependencies.py && rm /tmp/install-dependencies.py
COPY ai_service ai_service
# Extract only letter/digit and tracking assets from the shared archive.
RUN python -m ai_service.install_model \
    && /opt/word/bin/python -c "from ai_service.gesturesign_word import WordRecognizer; WordRecognizer('ai_service/models/gesturesign_208')" \
    && rm -rf ai_service/.cache \
    && chmod -R a+rX /app
ENV MPLCONFIGDIR=/tmp/matplotlib
USER 10001:10001
EXPOSE 8001
HEALTHCHECK --interval=30s --timeout=5s --start-period=180s --retries=3 \
    CMD ["python", "-c", "import json,urllib.request; r=json.load(urllib.request.urlopen('http://127.0.0.1:8001/health',timeout=3)); raise SystemExit(0 if r.get('ready') is True else 1)"]
CMD ["python", "-m", "uvicorn", "ai_service.server:app", "--host", "0.0.0.0", "--port", "8001", "--workers", "1", "--loop", "asyncio", "--limit-concurrency", "8", "--backlog", "16", "--ws-max-size", "4194304", "--ws-max-queue", "2", "--no-access-log"]
