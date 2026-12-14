// デプロイ先 E2E のメール受信 (testmail.app の JSON API)。
// アドレスは `{namespace}.{tag}@inbox.testmail.app`。tag は事前登録不要で、run ごとに変える。
// API: https://testmail.app/docs/ (GET /api/json?apikey&namespace&tag&timestamp_from)
//
// 必要な env: TESTMAIL_API_KEY / TESTMAIL_NAMESPACE (1Password の .env 項目から pull)。

const API = "https://api.testmail.app/api/json";

// テストユーザーの tag に付ける決まった接頭辞。後片付けに漏れたユーザーを
// アドレスから見分けられるようにする (`{namespace}.smoke-...@inbox.testmail.app`)。
export const SMOKE_TAG_PREFIX = "smoke-";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} が未設定です (1Password の .env 項目から pull する)。`);
  return value;
}

export function testmailAddress(tag: string): string {
  return `${requireEnv("TESTMAIL_NAMESPACE")}.${tag}@inbox.testmail.app`;
}

export type TestmailEmail = {
  from: string;
  subject: string;
  text: string;
  html: string;
  timestamp: number;
};

// tag 宛てに receivedAfter (ms) 以降に届いた最新のメールを待つ。
// livequery は 60 秒ごとの 307 リダイレクトで長く待つ方式なので、扱いの簡単な
// ポーリング (5 秒間隔) にしている。
export async function waitForTestmail(
  tag: string,
  receivedAfter: number,
  timeoutMs = 120_000,
): Promise<TestmailEmail> {
  const params = new URLSearchParams({
    apikey: requireEnv("TESTMAIL_API_KEY"),
    namespace: requireEnv("TESTMAIL_NAMESPACE"),
    tag,
    timestamp_from: String(receivedAfter),
    limit: "10",
  });
  const deadline = Date.now() + timeoutMs;
  let lastError = "";
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${API}?${params}`, { signal: AbortSignal.timeout(30_000) });
      const body = (await res.json()) as {
        result: string;
        message?: string;
        emails?: TestmailEmail[];
      };
      if (body.result !== "success") throw new Error(body.message ?? `HTTP ${res.status}`);
      const latest = (body.emails ?? []).sort((a, b) => b.timestamp - a.timestamp)[0];
      if (latest) return latest;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await new Promise((resolve) => setTimeout(resolve, 5_000));
  }
  throw new Error(
    `testmail: tag=${tag} 宛てのメールが ${timeoutMs}ms 以内に届きませんでした。${lastError}`,
  );
}

// メール本文 (text + html) から includes を含む最初の URL を返す。
export function findLink(email: TestmailEmail, includes: string): string {
  const urls = `${email.text}\n${email.html}`.match(/https?:\/\/[^\s"'<>]+/g) ?? [];
  const url = urls.map((u) => u.replaceAll("&amp;", "&")).find((u) => u.includes(includes));
  if (!url) throw new Error(`testmail: ${includes} を含むリンクが見つかりませんでした。`);
  return url;
}
