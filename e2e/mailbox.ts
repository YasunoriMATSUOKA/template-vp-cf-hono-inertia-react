// E2E のメール受信。実行先 (e2e/target.ts) で受信先を切り替える:
//   - ローカル / CI: Mailpit (compose.yaml) の REST API。
//     Worker → scripts/mail-relay.mjs → Mailpit SMTP の順で届く。宛先は `...@e2e.test`
//   - デプロイ先: testmail.app の JSON API。本番の Cloudflare Email Sending から届く。
//     宛先は `{TESTMAIL_NAMESPACE}.e2e-...@inbox.testmail.app` (ローカル部は 64 文字以内。e2e/test-email.ts)
// spec 側は uniqueEmail / waitForEmail / findLink だけを使い、受信先を意識しない。
import { mailpitEnv } from "../scripts/mailpit-env.mjs";
import { isDeployed } from "./target";
import { assertLocalPartLength, deployedTag, randomBase36 } from "./test-email";

// テストユーザーのメールドメイン (ローカル)。global-teardown がこのドメインで D1 を掃除する。
// `.test` は予約 TLD なので実在の宛先と衝突しない。
export const TEST_EMAIL_DOMAIN = "e2e.test";

// この run 固有の ID (playwright.config.ts が全ワーカー共通で process.env に設定する)。
// 生成アドレスに埋め込むことで、global-teardown が「自分の run が作ったユーザー」だけを
// 削除できる (= 同時並行 run の使用中ユーザーを巻き込まない)。ハイフンを含まない base36 なので
// teardown 側の `LIKE '%-{runId}-%'` 区切りが一意に効く。
const runId = process.env.E2E_RUN_ID ?? "norun";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} が未設定です (1Password の .env 項目から pull する)。`);
  return value;
}

// 使い捨てアドレスを生成する。どちらもローカル部が 64 文字を超えたら即座に失敗させる。
//   ローカル    : `{prefix}-{runId}-{unique}@e2e.test`
//   デプロイ先  : `{namespace}.e2e-{prefix}-{runId から run を除いた部分}-{乱数 6 桁}@inbox.testmail.app`
//                 (testmail の namespace が長いので、tag を短くしてある)
export function uniqueEmail(prefix: string): string {
  if (isDeployed) {
    const tag = deployedTag(prefix, runId, randomBase36());
    return assertLocalPartLength(`${requireEnv("TESTMAIL_NAMESPACE")}.${tag}@inbox.testmail.app`);
  }
  // 乱数は 6 桁に揃え、アドレスの長さを run ごとにぶれさせない (画面に写るので Chromatic の差分対策)。
  const unique = `${Date.now()}-${String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0")}`;
  return assertLocalPartLength(`${prefix}-${runId}-${unique}@${TEST_EMAIL_DOMAIN}`);
}

export type ReceivedEmail = { from: string; subject: string; text: string; html: string };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// 指定アドレス宛の最新メールを待って取得する。receivedAfter で過去メールを除外できる。
export async function waitForEmail(
  sentTo: string,
  receivedAfter?: Date,
  timeoutMs = isDeployed ? 120_000 : 30_000,
): Promise<ReceivedEmail> {
  const message = isDeployed
    ? await waitForTestmail(sentTo, receivedAfter, timeoutMs)
    : await waitForMailpit(sentTo, receivedAfter, timeoutMs);
  if (isDeployed) {
    console.log(`[mailbox] From: ${message.from} / Subject: ${message.subject}`);
    // 送信元ドメインの確認 (.env の DEPLOYED_EXPECTED_FROM_DOMAIN が空でないときだけ)。
    const expected = process.env.DEPLOYED_EXPECTED_FROM_DOMAIN;
    if (expected && !message.from.includes(`@${expected}`)) {
      throw new Error(`testmail: From (${message.from}) が @${expected} ではありません。`);
    }
  }
  return message;
}

// メール本文中の URL から、includes を含む最初のものを返す。
// メールリレーは text のみ転送するので text を優先し、html があれば併せて見る。
export function findLink(message: ReceivedEmail, includes: string): string {
  const urls = `${message.text}\n${message.html}`.match(/https?:\/\/[^\s"'<>]+/g) ?? [];
  const found = urls.map((u) => u.replace(/&amp;/g, "&")).find((u) => u.includes(includes));
  if (!found) {
    throw new Error(`mailbox: "${includes}" を含むリンクが見つかりませんでした。`);
  }
  return found;
}

// --- Mailpit (ローカル / CI) ---

// この worktree の Mailpit (playwright.config.ts が env に入れた値。未設定ならハッシュから導く)。
const mailpitUrl = () => `http://127.0.0.1:${mailpitEnv().MAILPIT_HTTP_PORT}`;

type SearchResult = { messages?: { ID: string; Created: string }[] };
type MessageDetail = {
  From?: { Address?: string };
  Subject?: string;
  Text?: string;
  HTML?: string;
};

async function getJson<T>(pathAndQuery: string): Promise<T> {
  const res = await fetch(`${mailpitUrl()}${pathAndQuery}`);
  if (!res.ok) throw new Error(`Mailpit API ${pathAndQuery} responded ${res.status}`);
  return (await res.json()) as T;
}

async function waitForMailpit(
  sentTo: string,
  receivedAfter: Date | undefined,
  timeoutMs: number,
): Promise<ReceivedEmail> {
  const query = encodeURIComponent(`to:"${sentTo}"`);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    // search の結果は新しい順。
    const { messages = [] } = await getJson<SearchResult>(`/api/v1/search?query=${query}`);
    const hit = messages.find((m) => !receivedAfter || new Date(m.Created) >= receivedAfter);
    if (hit) {
      const msg = await getJson<MessageDetail>(`/api/v1/message/${hit.ID}`);
      return {
        from: msg.From?.Address ?? "",
        subject: msg.Subject ?? "",
        text: msg.Text ?? "",
        html: msg.HTML ?? "",
      };
    }
    await sleep(500);
  }
  throw new Error(`Mailpit: ${sentTo} 宛のメールが ${timeoutMs}ms 以内に届きませんでした。`);
}

// --- testmail.app (デプロイ先) ---
// API: https://testmail.app/docs/ (GET /api/json?apikey&namespace&tag&timestamp_from)
// livequery は 60 秒ごとの 307 リダイレクトで待つ方式なので、扱いの簡単なポーリングにしている。

type TestmailResponse = {
  result: string;
  message?: string;
  emails?: { from: string; subject: string; text: string; html: string; timestamp: number }[];
};

async function waitForTestmail(
  sentTo: string,
  receivedAfter: Date | undefined,
  timeoutMs: number,
): Promise<ReceivedEmail> {
  const namespace = requireEnv("TESTMAIL_NAMESPACE");
  const tag = sentTo.slice(`${namespace}.`.length, sentTo.indexOf("@"));
  const params = new URLSearchParams({
    apikey: requireEnv("TESTMAIL_API_KEY"),
    namespace,
    tag,
    limit: "10",
  });
  // ランナーと testmail のサーバの時計のずれを 1 秒だけ吸収する。
  if (receivedAfter) params.set("timestamp_from", String(receivedAfter.getTime() - 1_000));
  const deadline = Date.now() + timeoutMs;
  let lastError = "";
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`https://api.testmail.app/api/json?${params}`, {
        signal: AbortSignal.timeout(30_000),
      });
      const body = (await res.json()) as TestmailResponse;
      if (body.result !== "success") throw new Error(body.message ?? `HTTP ${res.status}`);
      const latest = (body.emails ?? []).sort((a, b) => b.timestamp - a.timestamp)[0];
      if (latest) {
        return { from: latest.from, subject: latest.subject, text: latest.text, html: latest.html };
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await sleep(5_000);
  }
  throw new Error(
    `testmail: ${sentTo} 宛のメールが ${timeoutMs}ms 以内に届きませんでした。${lastError}`,
  );
}
