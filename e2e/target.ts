// E2E の実行先。既定はローカル (dev server + Mailpit)。`E2E_TARGET=deployed` (pnpm e2e:deployed)
// ではデプロイ先 (DEPLOYED_BASE_URL) に対して `@deployed` タグのテストだけを回し、メールは
// testmail.app で受け、作ったユーザーは最後にアプリの API で削除する (e2e/test-users.ts)。

export const isDeployed = process.env.E2E_TARGET === "deployed";

function deployedBaseURL(): string {
  const url = process.env.DEPLOYED_BASE_URL;
  if (!url) {
    throw new Error(
      "E2E_TARGET=deployed では DEPLOYED_BASE_URL (例: https://<your-app>) が必要です。",
    );
  }
  return url.replace(/\/+$/, "");
}

// テスト対象のアプリの URL (Playwright の baseURL / API を直接叩くヘルパの両方で使う)。
export const BASE_URL = isDeployed ? deployedBaseURL() : "http://localhost:5173";
