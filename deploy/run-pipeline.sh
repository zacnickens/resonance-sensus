#!/bin/sh
# Rebuild the Sensus corpus snapshot inside the pipeline container.
# Writes to /out (mounted by docker compose from app/public/snapshot on the host).
set -e
mkdir -p /out
rm -rf /work/app/public/snapshot
mkdir -p /work/app/public
ln -s /out /work/app/public/snapshot

cd /work/pipeline
python -m sensus_pipeline.adapters.openbible_xrefs
python -m sensus_pipeline.adapters.vulgate
python -m sensus_pipeline.adapters.douay_rheims
python -m sensus_pipeline.adapters.douay_rheims_patch
python -m sensus_pipeline.adapters.sblgnt
python -m sensus_pipeline.adapters.catena_aurea
python -m sensus_pipeline.validate
python -m sensus_pipeline.export_snapshot
