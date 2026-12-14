import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TEST_EMAIL_DOMAIN } from "./mailbox";
import { isDeployed } from "./target";
import { deleteRecordedTestUsers } from "./test-users";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// 通常は playwright.config.ts が .env/.dev.vars を process.env へ流し込み、E2E_RUN_ID も設定するが、
// 単体起動などの保険として、未設定キーだけ同ロジックで再パースする。
function loadEnvFallback(): void {
  for (const file of [".env", ".dev.vars"]) {
    const p = path.join(__dirname, "..", file);
    if (!fs.existsSync(p)) continue;
    // CRLF (\r\n) でも値末尾に \r を残さないよう \r?\n で分割する。
    for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
      const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
    }
  }
}

// runId は英数字 (+ハイフン) のみ想定。SQL リテラルへ直接埋め込むため軽く検証する。
const SAFE = /^[A-Za-z0-9-]+$/;

// 全テスト後に 1 度だけ走る。この run が作ったテストユーザーだけをローカル D1 から削除し、
// 実行ごとの累積をゼロにする。
//   - runId 一致 → 同時並行で走る別 run の使用中ユーザーを巻き込まない
//   - ドメイン一致 (TEST_EMAIL_DOMAIN) → 手で作ったユーザー (別ドメイン) を巻き込まない
export default async function globalTeardown(): Promise<void> {
  // デプロイ先: 本番 D1 には触らず、テストが記録したユーザーをアプリの API で削除する。
  // 消せなかったユーザーがいれば run を失敗にし、手で消すためのアドレスをまとめて出す。
  if (isDeployed) {
    const { unverified, failed } = await deleteRecordedTestUsers();
    const lines: string[] = [];
    if (unverified.length > 0) {
      lines.push(
        `確認メールが届かず未確認のまま残ったテストユーザー (API では消せないので本番 D1 から手で消す。session / account は cascade で消える):`,
        ...unverified.map((email) => `  DELETE FROM "user" WHERE email = '${email}';`),
      );
    }
    if (failed.length > 0) {
      lines.push(`削除に失敗したテストユーザー (上のログの理由を確認): ${failed.join(", ")}`);
    }
    if (lines.length > 0) throw new Error(lines.join("\n"));
    return;
  }

  loadEnvFallback();
  // process.env 側が CRLF 由来の \r 等を含む場合に備え、念のため trim してから検証する
  // (config がファイルを LF 以外で parse して値を流し込んだケースの保険)。
  const runId = (process.env.E2E_RUN_ID ?? "").trim();

  // fail-safe: runId が無ければ何もしない (広域削除へフォールバックしない)。
  if (!runId) {
    console.warn("[e2e teardown] skip cleanup: E2E_RUN_ID が未設定");
    return;
  }
  if (!SAFE.test(runId)) {
    console.warn("[e2e teardown] skip cleanup: runId に想定外の文字が含まれます");
    return;
  }

  // uniqueEmail() が生成するアドレスは `{prefix}-{runId}-{ts}-{rand}@e2e.test`。
  // runId はハイフンを含まない base36 なので、この区切りで一意に絞り込める。
  const pattern = `%-${runId}-%@${TEST_EMAIL_DOMAIN}`;

  // verification は user への FK が無いので個別に削除する。フローにより形式が異なる:
  //   - reset-password: identifier="reset-password:{token}", value={userId}
  //   - email 認証 / change-email: メール文字列が value / identifier 側に入り得る
  // そのため value=該当userId / value=email / identifier=email の 3 条件で取りこぼしを防ぐ。
  // value IN サブクエリが user を参照するので、user より先に削除する。
  // user を消せば session / account は schema の onDelete:cascade で連鎖削除される。
  const sql = [
    "DELETE FROM verification",
    ` WHERE value IN (SELECT id FROM user WHERE email LIKE '${pattern}')`,
    `    OR value LIKE '${pattern}'`,
    `    OR identifier LIKE '${pattern}';`,
    `DELETE FROM user WHERE email LIKE '${pattern}';`,
  ].join("\n");

  // teardown 時点では dev サーバ (pnpm dev:vite) がまだ起動中で、同一の .wrangler/state SQLite に
  // 対する書き込みがロック競合 (database is locked) する可能性があるためリトライする。
  // 削除は best-effort: 全リトライ失敗でも throw せず warning に留め、テスト結果を汚さない。
  const MAX = 5;
  for (let attempt = 1; attempt <= MAX; attempt++) {
    const res = spawnSync(
      "pnpm",
      ["exec", "wrangler", "d1", "execute", "todo-app-db", "--local", "--command", sql],
      { stdio: "inherit" },
    );
    if (res.status === 0) {
      console.log(`[e2e teardown] cleaned up test users for run ${runId} (@${TEST_EMAIL_DOMAIN})`);
      return;
    }
    // status=null は ENOENT (pnpm 不在) やシグナル kill 等。原因追跡のため signal / error も併記する。
    console.warn(
      `[e2e teardown] cleanup attempt ${attempt}/${MAX} failed ` +
        `(status=${res.status}, signal=${res.signal ?? "none"}, error=${res.error?.message ?? "none"})`,
    );
    if (attempt < MAX) await sleep(300 * attempt);
  }
  console.warn(
    `[e2e teardown] giving up after ${MAX} attempts (best-effort; ローカル D1 に残骸が残る可能性)`,
  );
}
