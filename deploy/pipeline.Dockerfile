# syntax=docker/dockerfile:1
# Resonance Sensus corpus pipeline: rebuild the normalized corpus, validate, and export
# the app snapshot into a mounted volume.
#
# Build:  docker build -f deploy/pipeline.Dockerfile -t resonance-sensus-pipeline .
# Run:    docker run --rm -v "$PWD/app/public/snapshot:/out" sensus-pipeline
#         (runs every adapter, the validation gate, and export_snapshot → /out)
#
# Or via compose:  docker compose --profile corpus run --rm pipeline

FROM python:3.13-slim
WORKDIR /work

COPY canon/ ./canon/
COPY corpus/manifest.json corpus/LICENSES.md ./corpus/
COPY pipeline/ ./pipeline/
COPY deploy/run-pipeline.sh /work/run-pipeline.sh
RUN chmod +x /work/run-pipeline.sh

CMD ["/work/run-pipeline.sh"]
