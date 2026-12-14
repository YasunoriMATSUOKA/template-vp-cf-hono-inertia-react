import { expect, test } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { deleteTestUser } from "./cleanup";
import { findLink, SMOKE_TAG_PREFIX, testmailAddress, waitForTestmail } from "./testmail";

// デプロイ先 (DEPLOYED_BASE_URL) に対するスモークテスト。本番と同じ Cloudflare Email Sending
// (send_email binding) で送られた確認メールを testmail.app で受け、サインアップ → 確認 →
// ログイン状態で /todos に入れるところまでを確かめる。作ったユーザーは最後に必ず消す。
// 1 run = 2 通 (確認メールと、失敗時の再送分) まで。

const deployedBaseURL = process.env.DEPLOYED_BASE_URL;
if (!deployedBaseURL) {
  throw new Error("DEPLOYED_BASE_URL (例: https://<your-app>) を env で指定してください。");
}

// tag はこの run 固有 (GitHub Actions では run id、手元では時刻)。
const runId = process.env.GITHUB_RUN_ID
  ? `gh${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT ?? "1"}`
  : `local${Date.now().toString(36)}`;
const tag = `${SMOKE_TAG_PREFIX}${runId}`;
const email = testmailAddress(tag);
// run ごとの使い捨て。後片付けで sign-in に使う。
const password = `smoke-${randomBytes(12).toString("hex")}`;

test.afterAll(async () => {
  // afterAll では test スコープの baseURL fixture を使えないので env から読む。
  const result = await deleteTestUser(deployedBaseURL, tag, email, password);
  console.log(`[cleanup] ${email}: ${result}`);
  // 消せなかったユーザーは手で消す必要があるので、テストとしても失敗にする。
  expect(result, `テストユーザー ${email} を削除できませんでした`).not.toBe("failed");
});

test("サインアップ → 確認メール (testmail.app) → 確認完了 → /todos に入れる", async ({ page }) => {
  const sentAt = Date.now();
  await page.goto("/login");
  await page.getByRole("button", { name: "新規登録", exact: true }).click();
  await page.getByPlaceholder("表示名").fill("Smoke Test");
  await page.getByPlaceholder("メールアドレス").fill(email);
  await page.getByPlaceholder("パスワード (8 文字以上)").fill(password);
  await page.getByRole("button", { name: "アカウント作成" }).click();
  await expect(page.getByText("確認メールを送信しました")).toBeVisible();

  const mail = await waitForTestmail(tag, sentAt);
  console.log(`[smoke] From: ${mail.from} / Subject: ${mail.subject}`);
  // 送信元ドメインの確認 (repo variable DEPLOYED_EXPECTED_FROM_DOMAIN を設定したときだけ)。
  const expectedDomain = process.env.DEPLOYED_EXPECTED_FROM_DOMAIN;
  if (expectedDomain) expect(mail.from).toContain(`@${expectedDomain}`);

  const verifyLink = findLink(mail, "/api/auth/verify-email");
  // 確認リンクはデプロイ先 (APP_URL) を指しているはず。
  expect(new URL(verifyLink).origin).toBe(new URL(page.url()).origin);
  await page.goto(verifyLink);
  await expect(page.getByText("メールアドレスの確認が完了しました")).toBeVisible();

  await page.goto("/todos");
  await expect(page.getByRole("heading", { name: "Todo" })).toBeVisible();
});
