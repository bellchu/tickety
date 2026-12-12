#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

node --version | grep -Fx "v$(node -p 'require("./manifest.json").engines.node')"
npm --version | grep -Fx "$(node -p 'require("./package.json").packageManager.split("@")[1]')"
fdk version | grep -Fw "$(node -p 'require("./manifest.json").engines.fdk')"
npm ci
npm ls --all
npm audit --audit-level=high
fdk unit-test
fdk validate
git diff --exit-code -- manifest.json package.json
rm -f dist/freshworks-app.zip
npm run fdk-package
