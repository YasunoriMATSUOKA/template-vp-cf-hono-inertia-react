import { test, expect } from "@chromatic-com/playwright";
import { signUpAndVerify } from "./auth-helpers";
import { findLink, uniqueEmail, waitForEmail } from "./mailbox";
import { recordTestUser } from "./test-users";
import { TEST_PASSWORDS } from "./test-passwords";

const NEW_PASSWORD = TEST_PASSWORDS.resetNew;

// @deployed: デプロイ先 E2E (pnpm e2e:deployed) でも回す。
test(
  "パスワードリセット: リセットメール → 新パスワード設定 → 新パスワードでログイン",
  { tag: "@deployed" },
  async ({ page }) => {
    const email = uniqueEmail("reset");
    await signUpAndVerify(email, "resetOld");

    // ログイン画面からリセットを要求
    await page.goto("/login");
    await page.getByRole("button", { name: "パスワードをお忘れですか？" }).click();
    await page.getByPlaceholder("登録済みのメールアドレス").fill(email);
    // サインアップ時の確認メールを拾わないよう、要求した時刻以降のメールだけを待つ。
    const requestedAt = new Date();
    await page.getByRole("button", { name: "再設定メールを送信" }).click();
    await expect(page.getByText("パスワード再設定用のメールを送信")).toBeVisible();

    // Mailpit からリセットリンクを取得して踏む (→ /reset-password?token=...)
    const message = await waitForEmail(email, requestedAt);
    const resetLink = findLink(message, "/api/auth/reset-password");
    await page.goto(resetLink);

    // 途中で失敗しても後片付けで消せるよう、変更前に新しいパスワードも記録する。
    recordTestUser(email, "resetNew");
    await page.getByPlaceholder("新しいパスワード (8 文字以上)").fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "パスワードを再設定" }).click();
    await expect(page.getByText("パスワードを再設定しました")).toBeVisible();

    // 新パスワードでログインできる
    await page.goto("/login");
    await page.getByPlaceholder("メールアドレス").fill(email);
    await page.getByPlaceholder("パスワード").fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "メールアドレスでログイン" }).click();
    await page.waitForURL("**/todos");
    await expect(page.getByRole("heading", { name: "Todo" })).toBeVisible();
  },
);
