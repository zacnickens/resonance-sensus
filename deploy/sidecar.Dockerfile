# syntax=docker/dockerfile:1
# Resonance Sensus AI sidecar: typed local API over Kuzu + Ollama.
# The Kuzu database is mounted at runtime (graph/sensus.kuzu → /app/graph).
#
# Build:  docker build -f deploy/sidecar.Dockerfile -t resonance-sensus-sidecar .
# Run:    docker run --rm -p 8765:8765 -v "$PWD/graph:/app/graph:ro" \
#           -e OLLAMA_HOST=http://host.docker.internal:11434 resonance-sensus-sidecar
# Or via compose: docker compose --profile ai up -d

FROM python:3.13-slim
RUN pip install --no-cache-dir kuzu
COPY canon/ /app/canon/
COPY pipeline/ /app/pipeline/

ENV PYTHONPATH=/app/pipeline \
    SENSUS_DB=/app/graph/sensus.kuzu \
    OLLAMA_HOST=http://ollama:11434 \
    OLLAMA_MODEL=qwen3.6:27b

WORKDIR /app
EXPOSE 8765
CMD ["python", "-m", "sensus_pipeline.sidecar"]
