// E2E の実行先。既定はローカル (dev server + Mailpit)。`E2E_TARGET=deployed` (pnpm e2e:deployed)
// ではデプロイ先 (DEPLOYED_BASE_URL) に対して `@deployed` タグのテストだけを回し、メールは
// testmail.app で受け、作ったユーザーは最後にアプリの API で削除する (e2e/test-users.ts)。

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// DEPLOYED_BASE_URL などは 1Password の .env 項目から pull した `.env` にある。この module は
// playwright.config.ts が .env を読み込むより先に評価されるので、ここで `.env` を読む
// (KEY=VALUE。env で明示した値が優先)。
const envFile = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

export const isDeployed = process.env.E2E_TARGET === "deployed";

function deployedBaseURL(): string {
  const url = process.env.DEPLOYED_BASE_URL;
  if (!url) {
    throw new Error(
      "E2E_TARGET=deployed では DEPLOYED_BASE_URL が必要です (1Password の .env 項目から pull する)。",
    );
  }
  return url.replace(/\/+$/, "");
}

// テスト対象のアプリの URL (Playwright の baseURL / API を直接叩くヘルパの両方で使う)。
export const BASE_URL = isDeployed ? deployedBaseURL() : "http://localhost:5173";
