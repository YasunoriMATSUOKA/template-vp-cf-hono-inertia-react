// ローカル開発サーバ。常に「実メール送信 (Mailpit で受信)」モードで動かす方針:
//   - Mailpit (compose.yaml)・メールリレー (scripts/mail-relay.mjs)・vp dev を同時起動
//   - 届いたメールはこの worktree の Mailpit UI (起動時に URL を表示) で見る
//   - .dev.vars の MAIL_RELAY_URL は常設なので Worker はリレー送信モードになる
//     (= requireEmailVerification も有効。本番と同じ挙動でローカル確認できる)
//
// 本番ビルド (wrangler deploy) では email.ts の `import.meta.env.DEV` ガードにより
// リレー分岐ごと dead-code 除去されるため、本番が誤ってリレー送信になることはない。
//
// 注意: マイグレーション等は pnpm の `predev` フックが先に走る (この前段)。
import { spawn } from "node:child_process";
import fs from "node:fs";
import { applyMailpitEnv } from "./mailpit-env.mjs";

// .env を process.env に流し込む (MAILPIT_*_PORT 等の上書きをリレーと compose に渡すため)
if (fs.existsSync(".env")) {
  for (const line of fs.readFileSync(".env", "utf8").split("\n")) {
    const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

// Mailpit の compose プロジェクト名とポートを worktree ごとに決める (.env の明示値が優先)。
// 子プロセス (docker compose / リレー) は env を継承して同じ値を使う。
const mailpit = applyMailpitEnv();
console.log(
  `[dev] Mailpit: http://localhost:${mailpit.MAILPIT_HTTP_PORT} (compose project: ${mailpit.COMPOSE_PROJECT_NAME})`,
);

// 子は detached にしない (= 同じプロセスグループに留める)。こうすると人間の Ctrl+C で
// 端末がフォアグラウンドグループ全体 (この orchestrator + リレー + vp dev + workerd) に
// SIGINT を送るので、全部まとめて止まる。detached にすると CI 等で親ツリーから外れて
// 生き残り、stdio を握ったまま親が終了できずハングするので避ける。
const children = [];
let exiting = false;
function shutdown(code) {
  if (exiting) return;
  exiting = true;
  for (const child of children) {
    try {
      child.kill("SIGTERM");
    } catch {
      // already exited
    }
  }
  process.exit(code ?? 0);
}

// optional な子 (Mailpit) は落ちても dev 全体は止めず、警告だけ出す
// (docker が無い環境でも画面の確認はできるように)。
function run(cmd, args, { optional = false } = {}) {
  const child = spawn(cmd, args, { stdio: "inherit", env: process.env });
  children.push(child);
  const onFail = () =>
    console.warn(
      `[dev] 警告: ${cmd} ${args.join(" ")} が終了しました。認証メールは届きません (docker が必要)。`,
    );
  child.on("error", () => (optional ? onFail() : shutdown(1)));
  child.on("exit", (code) => {
    if (optional && !exiting) onFail();
    else shutdown(code ?? 0);
  });
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

run("docker", ["compose", "up", "mailpit"], { optional: true });
run("node", ["scripts/mail-relay.mjs"]);
run("vp", ["dev"]);
