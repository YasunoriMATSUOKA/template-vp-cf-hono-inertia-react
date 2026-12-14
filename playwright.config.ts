import type { ChromaticConfig } from "@chromatic-com/playwright";
import { defineConfig } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BASE_URL, isDeployed } from "./e2e/target";
import { applyMailpitEnv } from "./scripts/mailpit-env.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STORAGE_STATE = path.join(__dirname, "e2e/.auth/storage-state.json");

// .env / .dev.vars (KEY=VALUE) を process.env に流し込む (未設定のキーのみ)。
// MAILPIT_*_PORT 等の上書きを global-setup / spec / メールリレーが参照できるようにするため。
for (const file of [".env", ".dev.vars"]) {
  const p = path.join(__dirname, file);
  if (!fs.existsSync(p)) continue;
  // CRLF (\r\n) でも値末尾に \r を残さないよう \r?\n で分割する。
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

// Mailpit の compose プロジェクト名とポートを worktree ごとに決めて process.env に入れる
// (env / .env の明示値が優先)。webServer の docker compose・mail-relay と、ワーカー側の
// e2e/mailbox.ts はこの env を継承して同じ Mailpit を指す。別 worktree の e2e とは
// コンテナもポートも別になる (scripts/mailpit-env.mjs)。
const mailpit = applyMailpitEnv();

// この run 固有の ID を一度だけ発行する。config はランナー親プロセスで先に評価されるので
// ここで env にセットされ、その後 fork される各ワーカーは親 env を継承する。ワーカー側で
// config が再評価されても `??=` で既存値を維持するため、全ワーカー + global-setup/teardown が
// 同一 ID を共有する。uniqueEmail() がこの ID をアドレスに埋め込み、global-teardown は
// 自分の run が作ったユーザーだけを削除する (同時並行 run を巻き込まないため)。
// ハイフンを含まない base36 にして teardown 側の LIKE 区切りを一意にする。
// 乱数部は 4 桁に揃え、生成するアドレスの長さを run ごとにぶれさせない (Chromatic の差分対策)。
process.env.E2E_RUN_ID ??= `run${Date.now().toString(36)}${Math.floor(Math.random() * 36 ** 4)
  .toString(36)
  .padStart(4, "0")}`;

// ローカル (既定): dev server・リレー・Mailpit を webServer で起動して全テストを回す。
// デプロイ先 (E2E_TARGET=deployed、pnpm e2e:deployed): DEPLOYED_BASE_URL (1Password から pull した
// .env。e2e/target.ts が読む) に直接アクセスし、
// `@deployed` タグのテストだけを workers 1 で回す。メールは testmail.app で受け、
// 作ったユーザーは global-teardown がアプリの API で削除する。
const localWebServers = [
  {
    // Mailpit (compose.yaml)。フォアグラウンドで起動し、Playwright の終了時に止める。
    // COMPOSE_PROJECT_NAME (env) でこの worktree のプロジェクトだけを起動・停止する。
    // 初回は image の pull が入るので timeout を長めに取る。
    command: "docker compose up mailpit",
    url: `http://127.0.0.1:${mailpit.MAILPIT_HTTP_PORT}/livez`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // 既定の SIGKILL だと docker CLI だけが死んでコンテナが残るので、Ctrl+C 相当で止める。
    gracefulShutdown: { signal: "SIGINT" as const, timeout: 10_000 },
  },
  {
    command: "node scripts/mail-relay.mjs",
    url: "http://localhost:3001/health",
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
  {
    command: "pnpm dev:vite",
    url: "http://localhost:5173",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
];

export default defineConfig<ChromaticConfig>({
  testDir: "./e2e",
  // デプロイ先では @deployed のテストだけを回す。
  grep: isDeployed ? /@deployed/ : undefined,
  // デプロイ先はメールの到着 (最大 2 分) を待つので長めに取る。retry はしない
  // (本番の送信数と testmail の枠を使うため)。
  ...(isDeployed ? { timeout: 5 * 60_000, retries: 0 } : {}),
  // 並列度を固定する。全テストが 1 つの dev server と 1 つのローカル D1 (sqlite) を
  // 共有するため、任意の並列度に耐える設計ではない。既定値はマシンのコア数の半分なので、
  // 12 コア機では 6 workers になり、Inertia の POST → 303 → reload が 5 秒の expect
  // timeout に間に合わず auth / todos 系が落ちる (「マシンによって落ちる」状態になる)。
  // 2 は GitHub Actions runner (4 コア → 既定 2) と同じ値で、CI とローカルの挙動が揃う。
  // 上げると同じ競合が再発するので、上げる前に D1 をテストごとに分離すること。
  // デプロイ先は本番のレート制限 (Better Auth はローカルでは無効) に当たらないよう 1。
  workers: isDeployed ? 1 : 2,
  globalSetup: "./e2e/global-setup.ts",
  // 全テスト後に、この run が作ったテストユーザーをローカル D1 から削除する
  // (run スコープ + テスト用ドメインで並行 run / 手で作ったユーザーを巻き込まない)。
  globalTeardown: "./e2e/global-teardown.ts",
  // E2E では orchestrator (scripts/dev.mjs) を使わず、Playwright に Mailpit・リレー・素の dev を
  // 別 webServer として管理させる (orchestrator の子プロセスを Playwright が teardown で
  // 殺し切れず、CI でプロセスが終了せずハングしたため)。MAIL_RELAY_URL は .dev.vars に
  // 常設済みなので、この 3 つが上がれば Worker → リレー → Mailpit の経路が揃う。
  webServer: isDeployed ? undefined : localWebServers,
  // HTML レポート + 機械可読 JSON + console list を出力
  reporter: [
    ["html", { open: "never", outputFolder: "playwright-report" }],
    ["json", { outputFile: "playwright-report/results.json" }],
    ["list"],
  ],
  use: {
    baseURL: BASE_URL,
    // Chromatic のスナップショットはローカル / CI の実行でだけ使う (chromatic.yml)。
    // デプロイ先では撮らない。
    disableAutoSnapshot: isDeployed,
    headless: true,
    // trace はデフォルトで常時有効 (trace viewer で stack・network・DOM・失敗箇所を確認可)。
    // 負荷を抑えたい場合は "retain-on-failure" / "on-first-retry" に変更してもよい。
    trace: "on",
    // screenshot / video は普段オフ。必要に応じて以下を uncomment して記録を有効化する
    // (取得物は test-results/ 配下に出力される):
    // screenshot: "on", // 全テストケースでスクリーンショット取得
    // video: "on",      // 全テストケースで動画取得
  },
  projects: [
    {
      name: "chromium-unauthenticated",
      use: { browserName: "chromium" },
      testMatch:
        /(home|login|privacy-policy|terms-of-service|auth-signup-verify|auth-password-reset|auth-change-email|auth-change-password)\.spec\.ts/,
    },
    {
      name: "chromium-authenticated",
      use: { browserName: "chromium", storageState: STORAGE_STATE },
      // ファイル名をパス区切り (/) と末尾 ($) でアンカーし、auth-todos.spec.ts 等の
      // 部分一致による誤マッチを防ぐ。
      testMatch: /\/(todos|avatar-menu)\.spec\.ts$/,
    },
  ],
});
