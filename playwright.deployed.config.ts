import { defineConfig } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// デプロイ先 (本番) に対する E2E。`pnpm e2e:deployed` で実行する。
// ローカルの dev server や Mailpit は起動せず、DEPLOYED_BASE_URL のアプリに直接アクセスし、
// 本番の Cloudflare Email Sending から届くメールを testmail.app で受ける (e2e-deployed/)。
// testmail の枠と本番の送信数を使うので、対象はスモーク 1 本に絞り、retry もしない。

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// .env (KEY=VALUE) を process.env に流し込む (未設定のキーのみ)。TESTMAIL_* を読むため。
const envFile = path.join(__dirname, ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

// 未設定のチェックは spec 側で行う (knip 等のツールがこの config を読み込むため、ここでは投げない)。
const baseURL = process.env.DEPLOYED_BASE_URL;

export default defineConfig({
  testDir: "./e2e-deployed",
  outputDir: "test-results-deployed",
  workers: 1,
  retries: 0,
  // メール待ち (最大 2 分) と後片付けの再送分を含める。
  timeout: 5 * 60_000,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report-deployed" }]],
  use: {
    baseURL,
    headless: true,
    browserName: "chromium",
    trace: "retain-on-failure",
  },
});
