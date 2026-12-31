#!/bin/sh
# Makes dist/install-pata.sh: the installer with the source and the built web part inside it.
set -e
cd "$(dirname "$0")/.."
node tools/build.mjs
tar --sort=name --owner=0 --group=0 --mtime='2026-12-28' --anchored --exclude=web/vendor -czf /tmp/pata.tgz LICENSE NOTICE licenses README.md package.json package-lock.json mac tools test web dist/web dist/preview
{ cat mac/install.sh; echo __PATA__; base64 -w 100 /tmp/pata.tgz; } > dist/install-pata.sh
rm /tmp/pata.tgz
ls -la dist/install-pata.sh
