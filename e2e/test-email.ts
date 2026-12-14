// テスト用メールアドレスの組み立て (import を持たない純粋関数。unit test は test-email.test.ts)。
//
// ローカル部 (@ より前) は RFC 5321 で 64 文字まで。Cloudflare Email Sending はこれを超える宛先を
// `E_VALIDATION_ERROR: Invalid email user` で拒否するが、Mailpit は長さを検証しないので、
// ここで assert してローカルの e2e でも気付けるようにする。

const MAX_LOCAL_PART_LENGTH = 64;

// ローカル部が上限を超えていたら即座に throw する。問題なければ address をそのまま返す。
export function assertLocalPartLength(address: string): string {
  const local = address.slice(0, address.lastIndexOf("@"));
  if (local.length > MAX_LOCAL_PART_LENGTH) {
    throw new Error(
      `テスト用アドレスのローカル部が ${local.length} 文字で、上限 ${MAX_LOCAL_PART_LENGTH} 文字 (RFC 5321) を超えています: ${address}`,
    );
  }
  return address;
}

// 6 桁の base36 乱数 (run 内でアドレスを一意にする)。
export const randomBase36 = (random: () => number = Math.random): string =>
  Math.floor(random() * 36 ** 6)
    .toString(36)
    .padStart(6, "0");

// デプロイ先 (testmail.app) の tag。アドレスは `{namespace}.{tag}@inbox.testmail.app` で、
// namespace (28 文字) + "." と合わせてローカル部が 64 文字に収まるよう短くする。
//   `e2e-{prefix}-{runId から "run" を除いた部分}-{乱数 6 桁}`
// 決まった接頭辞 `e2e-` で、後片付けに漏れたユーザーをアドレスから見分けられる。
export function deployedTag(prefix: string, runId: string, random: string): string {
  return `e2e-${prefix}-${runId.replace(/^run/, "")}-${random}`;
}
