// デプロイ先に作ったテストユーザーを Better Auth の API で消す。
// 本番 D1 には触らず、アプリの公開 API (sign-in → delete-user) だけを使う。
import { request } from "@playwright/test";
import { findLink, waitForTestmail } from "./testmail";

export type CleanupResult = "deleted" | "not-found" | "failed";

// email / password のユーザーを削除する。テストが途中で失敗しても呼ばれる前提で、
// どの段階で止まったユーザーでも消せるようにする:
//   - 確認済み: sign-in → delete-user
//   - 未確認 (確認メールを踏む前に失敗): 確認メールを再送 → 踏む (自動ログイン) → delete-user
//   - サインアップ自体が失敗: sign-in が 401 になるので何もしない
export async function deleteTestUser(
  baseURL: string,
  tag: string,
  email: string,
  password: string,
): Promise<CleanupResult> {
  const origin = new URL(baseURL).origin;
  // Better Auth の origin チェックのため Origin ヘッダを付ける。
  const ctx = await request.newContext({ baseURL, extraHTTPHeaders: { Origin: origin } });
  try {
    const signIn = await ctx.post("/api/auth/sign-in/email", {
      data: { email, password },
      failOnStatusCode: false,
    });
    if (signIn.status() === 401) return "not-found";
    if (signIn.status() === 403) {
      // 未確認。確認メールを送り直して踏み、自動ログインの cookie を得る。
      const sentAt = Date.now();
      await ctx.post("/api/auth/send-verification-email", {
        data: { email, callbackURL: "/" },
      });
      const mail = await waitForTestmail(tag, sentAt);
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
  } catch (err) {
    console.error(`[cleanup] ${email} を削除できませんでした:`, err);
    return "failed";
  } finally {
    await ctx.dispose();
  }
}
