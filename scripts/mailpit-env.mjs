// Mailpit (compose.yaml) の compose プロジェクト名とポートを worktree ごとに決める。
//
// 既定の compose プロジェクト名はディレクトリ名から決まるため、同じリポの別 worktree
// (ディレクトリ名が同じ) とコンテナを共有してしまい、ポートも衝突する。そこでリポの
// ルートの絶対パスから短いハッシュを作り、プロジェクト名とポートをそこから導く。
// 同じ worktree では毎回同じ値になるので、pnpm dev と pnpm e2e は同じ Mailpit を使う。
//
//   COMPOSE_PROJECT_NAME : mailpit-<ディレクトリ名>-<hash8>
//   MAILPIT_SMTP_PORT    : 51000-51999 (ハッシュから決定)
//   MAILPIT_HTTP_PORT    : 58000-58999 (SMTP と同じオフセット)
//
// どれも env (.env 可) で明示すればそちらが優先される。ハッシュ由来のポートが他と
// 衝突した場合は .env で上書きする。
//
// 使い方:
//   - scripts/dev.mjs / playwright.config.ts が applyMailpitEnv() で process.env に入れ、
//     子プロセス (docker compose / mail-relay / Playwright ワーカー) が継承する
//   - 手で compose を操作するときは `node scripts/mailpit-env.mjs` で値を表示できる
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** env の上書きを反映した Mailpit 用の値を返す (process.env は変更しない)。 */
export function mailpitEnv(env = process.env) {
  const hash = createHash("sha256").update(repoRoot).digest("hex");
  const offset = parseInt(hash.slice(0, 8), 16) % 1000;
  // compose のプロジェクト名は小文字英数字・`-`・`_` のみ。
  const base = path
    .basename(repoRoot)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-");
  return {
    COMPOSE_PROJECT_NAME: env.COMPOSE_PROJECT_NAME || `mailpit-${base}-${hash.slice(0, 8)}`,
    MAILPIT_SMTP_PORT: env.MAILPIT_SMTP_PORT || String(51000 + offset),
    MAILPIT_HTTP_PORT: env.MAILPIT_HTTP_PORT || String(58000 + offset),
  };
}

/** mailpitEnv() の値を process.env に入れて返す (既に設定済みのキーはそのまま)。 */
export function applyMailpitEnv() {
  const values = mailpitEnv();
  Object.assign(process.env, values);
  return values;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const [key, value] of Object.entries(mailpitEnv())) console.log(`${key}=${value}`);
}
