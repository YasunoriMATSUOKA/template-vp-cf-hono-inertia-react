// ローカル dev / E2E 専用のメールリレー。
// Worker (pnpm dev) の sendAuthEmail が MAIL_RELAY_URL=http://localhost:<port>/send へ
// POST してくるメールを受け、nodemailer 経由でローカルの Mailpit SMTP (compose.yaml) に渡す。
// Mailpit は宛先によらず全メールを捕捉するので、送信ドメインも資格情報も要らない。
//
// Playwright の webServer / scripts/dev.mjs から起動される。
// 任意の env: MAIL_RELAY_PORT (既定 3001) / MAILPIT_SMTP_PORT (既定は scripts/mailpit-env.mjs)
import { createServer } from "node:http";
import nodemailer from "nodemailer";
import { mailpitEnv } from "./mailpit-env.mjs";

const port = Number(process.env.MAIL_RELAY_PORT || 3001);

// Mailpit は loopback に認証・TLS なしで公開している (compose.yaml)。
const transport = nodemailer.createTransport({
  host: "127.0.0.1",
  port: Number(mailpitEnv().MAILPIT_SMTP_PORT),
  secure: false,
  ignoreTLS: true,
});

const server = createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200).end("ok");
    return;
  }
  if (req.method === "POST" && req.url === "/send") {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", async () => {
      try {
        // text のみ転送する。E2E はメール内リンクを text 本文から取り出す (e2e/mailbox.ts)
        // ので html は不要。リクエスト由来の html を sink (sendMail) に流さないことで
        // HTML インジェクションの taint を断つ (このリレーはテスト専用だが念のため)。
        const { from, to, subject, text } = JSON.parse(body);
        await transport.sendMail({ from, to, subject, text });
        console.log(`[mail-relay] forwarded to ${to} (subject: ${subject})`);
        res.writeHead(200).end("ok");
      } catch (err) {
        console.error("[mail-relay] send failed:", err);
        res.writeHead(500).end(String(err));
      }
    });
    return;
  }
  res.writeHead(404).end("not found");
});

// loopback (127.0.0.1) のみに bind してローカル以外からアクセスできないようにする。
server.listen(port, "127.0.0.1", () =>
  console.log(`[mail-relay] listening on http://127.0.0.1:${port}`),
);
