import { request } from "@playwright/test";
import { findLink, waitForEmail } from "./mailbox";
import { BASE_URL } from "./target";
import { TEST_PASSWORDS, type TestPasswordName } from "./test-passwords";
import { recordTestUser } from "./test-users";

// API 経由でサインアップし、確認メール (Mailpit / testmail) のリンクを踏んで
// emailVerified 済みユーザーを作る。
// (UI を介さずテストの前提条件を整えるためのヘルパ)
// パスワードは e2e/test-passwords.ts の名前で渡す (後片付けの記録に値を書かないため)。
export async function signUpAndVerify(
  email: string,
  passwordName: TestPasswordName,
): Promise<void> {
  const password = TEST_PASSWORDS[passwordName];
  // Better Auth は CSRF 防御として Origin ヘッダ必須
  const ctx = await request.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { Origin: new URL(BASE_URL).origin },
  });
  try {
    recordTestUser(email, passwordName);
    const signUp = await ctx.post("/api/auth/sign-up/email", {
      data: { email, password, name: "E2E User" },
      failOnStatusCode: false,
    });
    if (!signUp.ok()) {
      throw new Error(`sign-up failed: ${signUp.status()} ${await signUp.text()}`);
    }
    const message = await waitForEmail(email);
    const verifyLink = findLink(message, "/api/auth/verify-email");
    await ctx.get(verifyLink);
  } finally {
    await ctx.dispose();
  }
}
