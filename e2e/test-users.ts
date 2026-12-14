// デプロイ先 E2E で作ったテストユーザーの記録と後片付け。
// ローカルは global-teardown がローカル D1 から SQL で消すが、デプロイ先 (本番 D1) には
// 触らないので、アプリの公開 API (sign-in → POST /api/auth/delete-user) で 1 人ずつ消す。
// テストはユーザーを作った時点と、パスワードを変えた時点で recordTestUser を呼ぶ。
// 記録ファイルにはパスワードの値を書かず、e2e/test-passwords.ts での名前だけを書く。
import { request } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findLink, waitForEmail } from "./mailbox";
import { BASE_URL, isDeployed } from "./target";
import { TEST_PASSWORDS, type TestPasswordName } from "./test-passwords";

// run ごとの記録ファイル (workers 間で共有するので OS の一時ディレクトリに置く)。
const recordFile = () =>
  path.join(os.tmpdir(), `e2e-deployed-users-${process.env.E2E_RUN_ID ?? "norun"}.jsonl`);

// デプロイ先のときだけ、ユーザーとその時点のパスワードの名前を記録する (ローカルでは何もしない)。
// パスワードを変えるテストは、変える前に新しいパスワードも記録する (途中で失敗しても消せるように)。
export function recordTestUser(email: string, variant: TestPasswordName): void {
  if (!isDeployed) return;
  fs.appendFileSync(recordFile(), `${JSON.stringify({ email, variant })}\n`);
}

type CleanupResult = "deleted" | "not-found" | "failed";

// 記録したユーザーを全員消す (global-teardown から呼ぶ)。消せなかったアドレスを返す。
export async function deleteRecordedTestUsers(): Promise<string[]> {
  const file = recordFile();
  if (!fs.existsSync(file)) return [];
  // email → 記録した名前 (新しいものが先頭)
  const variantsByEmail = new Map<string, TestPasswordName[]>();
  for (const line of fs.readFileSync(file, "utf8").split("\n").filter(Boolean)) {
    const { email, variant } = JSON.parse(line) as { email: string; variant: TestPasswordName };
    variantsByEmail.set(email, [variant, ...(variantsByEmail.get(email) ?? [])]);
  }
  const failed: string[] = [];
  for (const [email, variants] of variantsByEmail) {
    const result = await deleteTestUser(email, [...new Set(variants)]);
    console.log(`[e2e cleanup] ${email}: ${result}`);
    if (result === "failed") failed.push(email);
  }
  fs.rmSync(file, { force: true });
  return failed;
}

// どの段階で止まったユーザーでも消せるようにする:
//   - 確認済み: sign-in → delete-user
//   - 未確認 (確認メールを踏む前に失敗): 確認メールを再送 → 踏む (自動ログイン) → delete-user
//   - サインアップ自体が失敗: どのパスワードでも sign-in が 401 なので何もしない
async function deleteTestUser(email: string, variants: TestPasswordName[]): Promise<CleanupResult> {
  // Better Auth の origin チェックのため Origin ヘッダを付ける。
  const ctx = await request.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { Origin: new URL(BASE_URL).origin },
  });
  try {
    for (const variant of variants) {
      const password = TEST_PASSWORDS[variant];
      const signIn = await ctx.post("/api/auth/sign-in/email", {
        data: { email, password },
        failOnStatusCode: false,
      });
      if (signIn.status() === 401) continue;
      if (signIn.status() === 403) {
        // 未確認。確認メールを送り直して踏み、自動ログインの cookie を得る。
        const sentAt = new Date();
        await ctx.post("/api/auth/send-verification-email", { data: { email, callbackURL: "/" } });
        const mail = await waitForEmail(email, sentAt);
        await ctx.get(findLink(mail, "/api/auth/verify-email"));
      } else if (!signIn.ok()) {
        throw new Error(`sign-in: ${signIn.status()} ${await signIn.text()}`);
      }
      const del = await ctx.post("/api/auth/delete-user", {
        data: { password },
        failOnStatusCode: false,
      });
      if (!del.ok()) throw new Error(`delete-user: ${del.status()} ${await del.text()}`);
      return "deleted";
    }
    return "not-found";
  } catch (err) {
    console.error(`[e2e cleanup] ${email} を削除できませんでした:`, err);
    return "failed";
  } finally {
    await ctx.dispose();
  }
}
