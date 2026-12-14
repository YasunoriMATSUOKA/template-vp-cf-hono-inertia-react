#!/usr/bin/env bash
# Stop hook: Claude が turn を終えるたびに vp check と vp test (unit project) が
# pass することを確認する。失敗があれば JSON `decision:block` を出力 + exit 2 で
# asyncRewake が Claude を起こす。pnpm wrapper は経由せず node_modules/.bin を
# 直接呼び、verify-deps drift の影響を受けない。
#
# Storybook test (`pnpm test-storybook`) と Playwright e2e (`pnpm e2e`) はここでは
# 強制しない。フォント差による画像比較の差分や外部サービス (Mailosaur) の停止など、
# エージェントには直せない失敗で毎ターン block されてループするため。両者は CI の
# verify job で検証される。
set -u

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$SCRIPT_DIR/../.." && pwd)
cd "$ROOT" || exit 0

VP=./node_modules/.bin/vp
# install 前の worktree では検証できないので何もしない (block するとループする)
[ -x "$VP" ] || exit 0

# asyncRewake: true で並走しないよう flock で直列化する。先行 hook が走って
# いる間は黙ってスキップし、次の turn の Stop hook で再度検証する。
exec 200>"/tmp/claude-stop-verify-${ROOT//\//_}.lock"
flock -n 200 || exit 0

# 出力を tail で truncate して Claude の context を圧迫しない
trunc() { tail -n 200; }

failures=()

if ! out=$("$VP" check 2>&1); then
  failures+=("=== vp check failed ===
$(printf '%s' "$out" | trunc)")
fi

# --project unit: 指定しないと storybook project まで走る
if ! out=$("$VP" test run --project unit 2>&1); then
  failures+=("=== vp test failed ===
$(printf '%s' "$out" | trunc)")
fi

[ "${#failures[@]}" -eq 0 ] && exit 0

reason="完了前の検証で失敗が出ました。下記をすべて pass するまで修正してください。

"
for f in "${failures[@]}"; do
  reason+="$f

"
done

jq -n --arg r "$reason" '{decision: "block", reason: $r}'
exit 2
