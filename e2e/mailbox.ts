// E2E のメール受信。ローカル / CI では Mailpit (compose.yaml) の REST API を読む。
// Worker → scripts/mail-relay.mjs → Mailpit SMTP の順で届いたメールを取得する。
import { mailpitEnv } from "../scripts/mailpit-env.mjs";

// この worktree の Mailpit (playwright.config.ts が env に入れた値。未設定ならハッシュから導く)。
const mailpitUrl = `http://127.0.0.1:${mailpitEnv().MAILPIT_HTTP_PORT}`;

// テストユーザーのメールドメイン。global-teardown がこのドメインで D1 を掃除する。
// `.test` は予約 TLD なので実在の宛先と衝突しない。
export const TEST_EMAIL_DOMAIN = "e2e.test";

// この run 固有の ID (playwright.config.ts が全ワーカー共通で process.env に設定する)。
// 生成アドレスに埋め込むことで、global-teardown が「自分の run が作ったユーザー」だけを
// 削除できる (= 同時並行 run の使用中ユーザーを巻き込まない)。ハイフンを含まない base36 なので
// teardown 側の `LIKE '%-{runId}-%'` 区切りが一意に効く。
const runId = process.env.E2E_RUN_ID ?? "norun";

// `{prefix}-{runId}-{unique}@e2e.test` 形式の使い捨てアドレスを生成する。
export function uniqueEmail(prefix: string): string {
  const unique = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  return `${prefix}-${runId}-${unique}@${TEST_EMAIL_DOMAIN}`;
}

export type ReceivedEmail = { subject: string; text: string; html: string };

type SearchResult = { messages?: { ID: string; Created: string }[] };
type MessageDetail = { Subject?: string; Text?: string; HTML?: string };

async function getJson<T>(pathAndQuery: string): Promise<T> {
  const res = await fetch(`${mailpitUrl}${pathAndQuery}`);
  if (!res.ok) throw new Error(`Mailpit API ${pathAndQuery} responded ${res.status}`);
  return (await res.json()) as T;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// 指定アドレス宛の最新メールを待って取得する。receivedAfter で過去メールを除外できる。
export async function waitForEmail(
  sentTo: string,
  receivedAfter?: Date,
  timeoutMs = 30_000,
): Promise<ReceivedEmail> {
  const query = encodeURIComponent(`to:"${sentTo}"`);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    // search の結果は新しい順。
    const { messages = [] } = await getJson<SearchResult>(`/api/v1/search?query=${query}`);
    const hit = messages.find((m) => !receivedAfter || new Date(m.Created) >= receivedAfter);
    if (hit) {
      const msg = await getJson<MessageDetail>(`/api/v1/message/${hit.ID}`);
      return { subject: msg.Subject ?? "", text: msg.Text ?? "", html: msg.HTML ?? "" };
    }
    await sleep(500);
  }
  throw new Error(`Mailpit: ${sentTo} 宛のメールが ${timeoutMs}ms 以内に届きませんでした。`);
}

// メール本文中の URL から、includes を含む最初のものを返す。
// メールリレーは text のみ転送するので text を優先し、html があれば併せて見る。
export function findLink(message: ReceivedEmail, includes: string): string {
  const urls = `${message.text}\n${message.html}`.match(/https?:\/\/[^\s"'<>]+/g) ?? [];
  const found = urls.map((u) => u.replace(/&amp;/g, "&")).find((u) => u.includes(includes));
  if (!found) {
    throw new Error(`Mailpit: "${includes}" を含むリンクが見つかりませんでした。`);
  }
  return found;
}
