#!/bin/zsh
# 产出两个包：基础版（全机型）与 Worker 版（实际创建 Worker，标记高消耗）
set -e
cd "$(dirname "$0")"
SKILL="$HOME/.claude/skills/way-minitool-zip-builder/scripts"

rm -rf dist dist-worker 3D探针.zip 3D探针-worker.zip
mkdir dist dist-worker

cp src/* dist/
sed -i '' '/<!--extra-->/d' dist/index.html

cp src/* worker-src/* dist-worker/
sed -i '' 's#<!--extra-->#<script src="./worker-test.js"></script>#' dist-worker/index.html

node "$SKILL/write_manifest.mjs" dist false
node "$SKILL/write_manifest.mjs" dist-worker true

node "$SKILL/audit_artifact.mjs" dist
node "$SKILL/audit_artifact.mjs" dist-worker

(cd dist && zip -qr ../3D探针.zip . -x '*.DS_Store')
(cd dist-worker && zip -qr ../3D探针-worker.zip . -x '*.DS_Store')

python3 "$SKILL/audit_artifact.py" 3D探针.zip
python3 "$SKILL/audit_artifact.py" 3D探针-worker.zip
