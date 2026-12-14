// E2E のテストユーザーが使うパスワードの一覧 (テスト専用の固定値で、秘密情報ではない)。
// デプロイ先 E2E の後片付け (e2e/test-users.ts) は、記録ファイルにパスワードそのものではなく
// ここでの名前だけを書き、削除時にこの一覧から値を引く (平文のパスワードをディスクに残さない)。
export const TEST_PASSWORDS = {
  signup: "e2e-signup-pw-1234",
  resetOld: "e2e-old-pw-1234",
  resetNew: "e2e-new-pw-5678",
  changeEmail: "e2e-change-pw-1234",
  changePasswordOld: "e2e-cp-old-1234",
  changePasswordNew: "e2e-cp-new-5678",
} as const;

export type TestPasswordName = keyof typeof TEST_PASSWORDS;
