#!/bin/sh
# Usage: scripts/package.sh <name>  → /mnt/user-data/outputs/circuitlab-<name>.zip and .html (run from app/)
set -e
N=$1; OUT=/mnt/user-data/outputs
cd ..
rm -f $OUT/circuitlab-$N.zip
zip -qr $OUT/circuitlab-$N.zip app/.env.example app/.gitignore app/.oxlintrc.json app/README.md app/docs app/firmware app/index.html app/package-lock.json app/package.json app/public app/server app/src app/supabase app/tests app/tsconfig.app.json app/tsconfig.json app/tsconfig.node.json app/vite.config.ts app/vitest.config.ts app/scripts -x "*/node_modules/*"
cp app/dist-single/index.html $OUT/circuitlab-$N.html
ls -la $OUT/circuitlab-$N.*
