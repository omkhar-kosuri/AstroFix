#!/bin/bash
# scripts/render.sh <out.mp4> <scale> <every nth frame> : 4 parallel segments, joined without re-encoding
set -e; D=$(mktemp -d out/seg.XXXX)
for i in 0 1 2 3; do (sleep $((i*4)); node scripts/segment.mjs $D/$i.mp4 $2 $3 $i 4 > $D/$i.log 2>&1) & done; wait
for i in 0 1 2 3; do echo "file '$i.mp4'"; done > $D/list.txt
ffmpeg -v error -y -f concat -safe 0 -i $D/list.txt -c copy -movflags +faststart $1; ffprobe -v error -show_entries stream=width,height,r_frame_rate,duration -of csv $1
