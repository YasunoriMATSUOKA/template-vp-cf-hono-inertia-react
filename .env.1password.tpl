# 1Password CLI template for .env.
# Run `pnpm secrets:pull` to materialize this into `.env`. Defaults to APP_ENV=local.
# Switch environment with `APP_ENV=<env> pnpm secrets:pull` (requires a matching vault).
CLOUDFLARE_ACCOUNT_ID=op://template-vp-cf-hono-inertia-react-${APP_ENV}/.env/CLOUDFLARE_ACCOUNT_ID
CLOUDFLARE_DATABASE_ID=op://template-vp-cf-hono-inertia-react-${APP_ENV}/.env/CLOUDFLARE_DATABASE_ID
CLOUDFLARE_D1_TOKEN=op://template-vp-cf-hono-inertia-react-${APP_ENV}/.env/CLOUDFLARE_D1_TOKEN
# デプロイ先 E2E (pnpm e2e:deployed) のメール受信。testmail.app の API キーと namespace。
TESTMAIL_API_KEY=op://template-vp-cf-hono-inertia-react-${APP_ENV}/.env/TESTMAIL_API_KEY
TESTMAIL_NAMESPACE=op://template-vp-cf-hono-inertia-react-${APP_ENV}/.env/TESTMAIL_NAMESPACE
