#!/bin/sh
# Run on the server to get the latest code from GitHub and restart. Photos and history are kept.
set -e
cd /opt/astrofix
git pull --ff-only
cd deploy/azure
docker compose up -d --build
docker image prune -f
