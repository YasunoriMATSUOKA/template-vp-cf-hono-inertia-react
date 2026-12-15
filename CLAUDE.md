# Project conventions for AI coding assistants

このファイルはこのリポジトリで作業する全 AI コーディングアシスタント向けの **canonical guidance** です。

以下のファイルは `CLAUDE.md` への symlink です — 編集は `CLAUDE.md` のみに行ってください:

- `AGENTS.md` (OpenAI Codex CLI)
- `GEMINI.md` (Google Gemini CLI)
- `.github/copilot-instructions.md` (GitHub Copilot Chat / Coding Agent)
- `.cursorrules` (Cursor, legacy format で auto-apply)
- `.windsurfrules` (Windsurf, legacy format で auto-apply)

ツール固有の挙動 (permissions, contextFileName 等) は以下の個別 settings に置いています:

- `.claude/settings.json` — Claude Code の共有 permissions
- `.gemini/settings.json` — Gemini CLI のプロジェクト設定

---

## Overview

vite-plus を起点に、Cloudflare Workers + Hono + Inertia.js + React 19 で SSR/CSR を一体運用するテンプレート。
データ層は Cloudflare D1 + Drizzle ORM、認証は Better Auth、UI は Tailwind CSS v4 + DaisyUI 5。
TypeScript 7 系。テストは Vitest (unit) / Playwright (E2E) / Storybook + test-runner (visual + interaction)。

## Directory layout

- `src/client/` — React アプリ (Inertia pages, components)
- `src/server/` — Hono Worker エントリ、API、認証、Inertia adapter
- `e2e/` — Playwright E2E specs
- `migrations/` — Drizzle 自動生成の D1 マイグレーション (`pnpm db:generate` 経由のみ追加)
- `scripts/` — 開発支援スクリプト (young-deps スキャナ、ブランチ名 / commit 規約の検査等)
- `.vite-hooks/` — git hook (pre-commit: `vp staged` / commit-msg・pre-push: 規約検査)。`prepare` の `vp config` が有効化
- `.storybook/` — Storybook 設定
- `.github/` — Dependabot, GitHub Actions workflow

## ブランチ名と commit メッセージ (必須)

- commit メッセージと PR タイトルは **Conventional Commits** (`feat:` / `fix(auth):` / `feat(api)!:` 等。
  type は `feat fix chore docs refactor test ci build perf style revert`)
- ブランチ名は **`<type>/<名前>`** (小文字・数字・`. _ -` を `/` で区切る。例: `chore/q-261215-commit-conventions`)
- git hook (`.vite-hooks/commit-msg` / `pre-push`) と CI (`.github/workflows/conventions.yml`) が
  `scripts/commit-convention.mjs` で検査する。`--no-verify` で回避しない。詳細は `README.md` の同名節

## Common commands

| 目的                                                                     | コマンド                                                                               |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| 開発サーバ                                                               | `pnpm dev`                                                                             |
| 本番ビルド                                                               | `pnpm build`                                                                           |
| format + lint + 不要コード/循環参照 まとめ                               | `pnpm check`                                                                           |
| 型検査 (`tsc --noEmit`。要 `pages.gen.ts` = 先に `pnpm build`)           | `pnpm typecheck`                                                                       |
| 不要コード検出 (未使用 file / export / dep)                              | `pnpm knip`                                                                            |
| 循環参照 / client⇔server 境界の検査                                      | `pnpm depcruise`                                                                       |
| Vitest watch                                                             | `pnpm test`                                                                            |
| Vitest 単発                                                              | `pnpm test:run`                                                                        |
| Playwright E2E                                                           | `pnpm e2e`                                                                             |
| Playwright UI モード                                                     | `pnpm e2e:ui`                                                                          |
| Storybook 起動                                                           | `pnpm storybook`                                                                       |
| Storybook ビルド                                                         | `pnpm build-storybook`                                                                 |
| Storybook test                                                           | `pnpm test-storybook`                                                                  |
| D1 スキーマ → migration                                                  | `pnpm db:generate`                                                                     |
| ローカル D1 適用                                                         | `pnpm db:migrate:local`                                                                |
| 本番 D1 適用                                                             | `pnpm db:migrate:remote`                                                               |
| Cloudflare デプロイ                                                      | `pnpm deploy`                                                                          |
| Worker 型生成                                                            | `pnpm cf-typegen`                                                                      |
| npm registry 署名検証                                                    | `pnpm audit:signatures`                                                                |
| 1Password から secrets 同期 (`.env` / `.dev.vars` 生成、local vault)     | `pnpm secrets:pull:local` (引数省略時の `pnpm secrets:pull` も local にフォールバック) |
| 1Password から secrets 同期 (prod vault で同ファイルを上書き)            | `pnpm secrets:pull:prod` (prod 操作後は local に戻すこと)                              |
| 1Password から secrets 同期 (CI 内専用、local vault の `.dev.vars` のみ) | `pnpm secrets:pull:ci` (要 `OP_SERVICE_ACCOUNT_TOKEN`、local vault を流用)             |
| GitHub Actions の SHA pin を local 更新                                  | `pinact run` (新規 action を足した時に `@vN` → full SHA に変換)                        |

## Auto-generated artifacts

開発者が手で意識せずに済むよう、生成系コマンドの大半は lifecycle hook で自動発火する。
**`migrations/*.sql` だけは SQL 差分の目視 review を要する** ため例外として手動。

| 生成物                                                                                 | ソース                                           | 手動コマンド            | 自動 trigger                                                        | commit?         |
| -------------------------------------------------------------------------------------- | ------------------------------------------------ | ----------------------- | ------------------------------------------------------------------- | --------------- |
| `worker-configuration.d.ts`                                                            | `wrangler.jsonc` + `.dev.vars.example`           | `pnpm cf-typegen`       | `postinstall` / `predev` / `prebuild`                               | NO (gitignored) |
| `migrations/*.sql`, `migrations/meta/_journal.json`                                    | `src/server/db/schema.ts`                        | `pnpm db:generate`      | **手動** — SQL 差分を必ず review してから commit                    | YES             |
| local D1 state (`.wrangler/state/`)                                                    | `migrations/*.sql`                               | `pnpm db:migrate:local` | `predev`                                                            | NO (gitignored) |
| `src/client/pages.gen.ts`                                                              | `src/client/pages/**/*.tsx`                      | (なし)                  | `@hono/inertia/vite` plugin が dev/build 中に自動再生成             | NO (gitignored) |
| `src/server/db/schema.ts` の auth 系テーブル (user / session / account / verification) | Better Auth (Kysely D1 adapter) の hardcoded SQL | (CLI なし)              | **手動同期** — Better Auth のバージョンを上げた際に列名追加等を反映 | YES             |

補足:

- **auth テーブルの列名 (camelCase)** は Better Auth 内蔵の Kysely D1 adapter が hardcoded SQL で発行する仕様に合わせる必要があり、Drizzle 慣習 (snake_case) より優先される。`src/server/db/schema.ts` のコメントに記載済み
- 旧 `auth:generate` (= `better-auth generate`) スクリプトは削除済み。本プロジェクトは Kysely D1 adapter で動かしており、Drizzle adapter 専用の `better-auth generate` で生成すべき対象がない
- `pnpm db:generate` 直後は **必ず `migrations/*.sql` を `git diff` で確認** し、想定外の DROP / ALTER が混入していないか目視する
- lifecycle hook の中身は `package.json` の `postinstall` / `predev` / `prebuild` を参照
- `pnpm cf-typegen` は `wrangler types --env-file .dev.vars.example`。secret の型 (`Env` の `BETTER_AUTH_SECRET` 等) は
  実際の `.dev.vars` ではなく `.dev.vars.example` の変数名から作る。`.dev.vars` が無い CI でも、手元に余分な変数が
  ある worktree でも同じ型になる。secret を足す時は `.dev.vars.example` に書かないと型が付かない
  (`wrangler.jsonc` の `secrets.required` は deploy 時に全 secret の存在を強制するため使わない)

## Toolchain

- Node `^22.18.0 || ^24.11.0 || >=26` (vite-plus 1.x と dependency-cruiser 18 の engines 要件の共通部分。Node 20 と 25 は対象外。`engineStrict: true` のため範囲外の Node では install/run が fail する。CI / Workers Builds は Node 24)
- pnpm `11.1.3` (`packageManager` で固定、`engineStrict: true` で範囲外は install/run fail)
- 推奨: `corepack enable` してから pnpm を呼ぶ (CI は packageManager から自動解決)

## Supply chain policy (重要 — AI が破ってはいけないルール)

`pnpm-workspace.yaml` で以下を強制しています:

- **`saveExact: true`** — 新規 `pnpm add` は exact 版で書く。`^` / `~` を勝手に付けない
- **`minimumReleaseAge: 10080`** (分 = 7 日) — publish から 7 日未満の version は install 不可。
  例外は `minimumReleaseAgeExclude` (grandfather list) に **exact version (`name@version`) で**明示列挙する。
  bare name / glob (`@scope/*`) でも効くが、それだと当該 package の全 version が gate 対象外になり
  security が緩むため、**exact version 固定で「列挙した特定版のみ免除・将来版は 7 日 gate 維持」**とする。
  リストは `node scripts/find-young-deps.mjs` の出力 (`- "name@version"` 形式) で**全置換**して保守する
  (漏れ=install fail / 余り=stale)。Cloudflare Workers Builds は dashboard に install command 指定欄が無く、
  `--config.minimum-release-age=0` を渡せない一方、env var (`npm_config_minimum_release_age=0`) でも
  policy override が効かないため、exclude list の保守が deploy 通過の唯一の経路
- **`engineStrict: true`** — `engines.node` / `engines.pnpm` 範囲外で install/run fail
- **`verifyDepsBeforeRun: error`** — node_modules と lockfile が drift していたら即 fail。
  以前は `--config.minimum-release-age=0` で生まれる state file の drift を許容するため
  `warn` に下げていたが、minimumReleaseAgeExclude で young version を policy 例外にする
  方式に切り替えたため override 不要となり error に復帰
- **`overrides`** (理由の詳細は `pnpm-workspace.yaml` のコメント):
  - `esbuild: '>=0.28.1'` — dev server リクエスト偽装ほかの patch
  - `ws: '>=8.23.0'` — GHSA-58qx-3vcg-4xpx (uninitialized memory disclosure) と
    GHSA-37g9-w4hg-h9qr (unbounded pong による memory exhaustion DoS) の patch
  - `undici: '>=7.30.1 <8'` — miniflare 経由。TLS 検証バイパス / WebSocket DoS 等の patch。
    miniflare が undici 8.x 未検証のため上限を付けて 7.x 系に閉じる
  - `sharp: '>=0.35.5'` — miniflare 経由。libvips / libheif / librsvg 由来の脆弱性 patch
  - `brace-expansion: '>=5.0.12'` — storybook > minimatch 経由。DoS 系の patch
  - `postcss: '>=8.5.23'` — vite 経由。source map path traversal patch。
    8.5.18+ が `nanoid ^3.3.17` を要求するので nanoid の DoS advisory も同時に解消する
  - `source-map-js: '>=1.2.2'` — vite > postcss 経由。event-loop DoS の patch
  - `glob: '>=14.0.2 <15'` — docgen plugin / rimraf が glob ^13 を要求する経路の patch (minimatch も同時に解消)
  - `minimatch: '>=11.0.10 <12'` — glob 14 経由。GHSA-3924-r96c-gp9w (cache-key 重み付けのすり抜け, low) の patch
  - `tinypool: '>=2.1.2 <3'` — vite-plus > oxfmt 経由。Prototype Pollution → RCE の patch
  - `"@chromatic-com/playwright>storybook": '>=10.6.2 <11'` — chromatic-playwright が固定する旧 storybook の patch。
    storybook 依存を外した `@chromatic-com/playwright` 1.1.0 以降に上げたら外す
  - `vite@*` / `vitest@*: 'catalog:'` — vite-plus 1.x 移行 (`vp migrate`) で入った。vite は
    `@voidzero-dev/vite-plus-core` の alias、vitest は vite-plus 同梱版を `catalog:` で全依存に揃える
  - `kysely: 0.28.17` — 脆弱性ではなく互換性 pin (`@better-auth/kysely-adapter` の
    `^0.29.0` 宣言が誤りで、0.29 では build が `[MISSING_EXPORT]` で落ちる)

  → transitive 経路の脆弱性 patch を保つため、勝手に外さない。CI の `audit` job は
  `pnpm install` より前に `pnpm audit` を走らせるので、**新しい advisory が公開されると
  コード変更が無くても main / 全 PR が同時に赤くなる**。その場合は直 dep の bump か
  ここへの override 追加で解消し、`minimumReleaseAgeExclude` を再生成する。

GitHub Actions 側も同じ思想で、`.github/workflows/*.yml` の `uses:` は **full SHA + `# vX.Y.Z` comment** で pin する。
新規 action を足した時は `pinact run` でローカル変換、CI の audit job で `pinact --check` 相当の verify が走り、
mutable ref への regression は merge gate で fail する。SHA bump は Dependabot (`github-actions` ecosystem) が
SHA と comment を一緒に更新する。

新規パッケージ追加時に `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION` を見たら:

1. その version がまだ 7 日経っていない → 待つ (最も安全)
2. 急ぎ必要 → `node scripts/find-young-deps.mjs` の出力 (exact version 行) で
   `minimumReleaseAgeExclude` を全置換して同 PR に含める。`pnpm install --frozen-lockfile` が
   override 無しで通れば OK
3. ローカル限定の一時 override → `pnpm install --frozen-lockfile --config.minimum-release-age=0`
   (CI / Cloudflare には override 経路が無いので、PR を投げる前に必ず 2 で exclude を更新する)

## CI gate (`.github/workflows/ci.yml`)

PR と main push で 2 job 構成。workflow top-level に `permissions: contents: read` を置き、
`GITHUB_TOKEN` を default で read-only に絞っている (defense in depth)。

### `audit` job (fail-fast の門)

1. checkout
2. **pinact verify** (`suzuki-shunsuke/pinact-action`, `skip_push: true`) — `.github/workflows/**` の
   `uses:` が full SHA + `# vX.Y.Z` comment 形式に pin されているか検証。unpinned/mutable ref に
   regression したら ここで fail
3. `pnpm audit` — lockfile ベース、install 前に既知脆弱性ゼロを確認
4. `pnpm install --frozen-lockfile` — young version は workspace の `minimumReleaseAgeExclude`
   で grandfather 済み (override flag は不要)
5. `pnpm audit:signatures` — npm registry 署名検証 (`pnpm audit signatures`。install 後の node_modules ツリーが必要)。
   以前は `npx npm@latest audit signatures` だったが、vite-plus 1.x で `vite` を
   `@voidzero-dev/vite-plus-core` の alias にしたところ、npm が依存側の宣言名 (`vite`) と
   インストール済みの版 (vite-plus-core の 1.3.0) を組み合わせて存在しない `vite@1.3.0` を
   照会し失敗するようになったため、alias を解決できる pnpm 版に切り替えた。
   pnpm 版は registry 署名のみ検証し、npm 版が行っていた provenance (attestation) の検証は無い

### `verify` job (audit に依存、matrix で並列)

matrix: `[check, build, test, build-storybook, test-storybook, e2e]`。各 task は
独立 runner で並列実行され、checkout → pnpm/Node setup → install → 該当 task の順。
Playwright を要する `e2e` / `test-storybook` 内で `playwright install --with-deps chromium`。

`e2e` task のみ `.dev.vars` (Better Auth / Google OAuth credentials) が必要なので、
**`matrix.task == 'e2e'` 限定**で 2 step が走る (install 後・task switch 前):

1. `Install 1Password CLI` (`1password/install-cli-action`)
2. `Inject .dev.vars from 1Password` — この step だけが env に
   `OP_SERVICE_ACCOUNT_TOKEN` (GitHub repo secret) を持ち、`pnpm secrets:pull:ci` で
   `template-vp-cf-hono-inertia-react-local` vault (local 開発と共用) の `.dev.vars`
   Item を `.dev.vars` ファイルに展開する。Service Account はこの vault に read-only
   でスコープする

token は inject step のみで env 化し、後続の e2e 実行 step には伝播しない。他の matrix
task (`check`/`build`/`test`/`build-storybook`/`test-storybook`) には token も
`.dev.vars` も渡らない。

e2e 実行直後 (`if: always()` で失敗時も走る) に `.dev.vars` / `.env` を `rm -f` で削除し、
artifact upload 等で secret がリークしないようにする。GitHub-hosted runner は ephemeral
だが、露出窓を最小化する defense in depth。

別 workflow の `.github/workflows/conventions.yml` が PR のタイトル・ブランチ名・commit メッセージの
規約 (上の「ブランチ名と commit メッセージ」) を検査する (`scripts/commit-convention.mjs`、install 不要)。

設計の中核: **CI が緑 = audit が通っている = age 制約を一時 skip しても安全**。
さらに **secret は audit gate 通過後の最小限の 1 step でしか露出しない**。

`.pinact.yaml` は `pinact init` の default 設定のまま。新規 action を追加した時はローカルで
`pinact run` を叩けば SHA pin に変換される。

## Dependabot policy (`.github/dependabot.yml`)

2 ecosystem を並走させる。両方とも daily / 最大 5 PR / patch+minor を 1 PR に group:

- **npm** — `package.json` / `pnpm-lock.yaml`。commit prefix は `build(deps)` / `build(deps-dev)` (dev dep。Conventional Commits の規約に合わせる)。
  **cooldown 8 日** = `minimumReleaseAge` (7 日) + 1 日 buffer の意図的カップリング。これで
  routine version-update PR は常に「install gate (7 日) を超えた版」を対象に開かれ、**即 merge しても
  CI green かつ Cloudflare deploy が通る** (= deploy-fail PR が自動生成されない)。cooldown は日単位・
  minimumReleaseAge は分単位なので、buffer が粒度差と clock skew を吸収する。**この 2 値は常に
  cooldown > minimumReleaseAge を保つこと** (片方だけ変えない)
- **github-actions** — `.github/workflows/**`。commit prefix は `ci`。cooldown 7 日。`uses:` が
  `<full-sha> # vX.Y.Z` 形式で pin されているため、Dependabot は SHA と version comment を
  同時に更新する (age gate 対象外なので deploy fail には無関係)

security update は cooldown を **bypass** する仕様 (version-update 専用)。そのため稀に 7 日未満の版を持つ
PR が生成され得るが、その PR は CI `audit` job の `pnpm install --frozen-lockfile` で fail (赤) し
branch protection が merge をブロックするため **Cloudflare には到達しない**。対応は同 PR 内で
`find-young-deps.mjs` を再生成して `minimumReleaseAgeExclude` を全置換し (該当 exact version が含まれる)
緑にする (`README.md` の同名節を参照)。これ以上の自動化は `minimumReleaseAge` を下げない限り不可能。

## Testing layers

- **Vitest** (`pnpm test:run`) — unit、`vitest.config.ts`
- **Playwright** (`pnpm e2e`) — E2E、`playwright.config.ts`、artifact は `test-results/` / `playwright-report/`。
  認証メールは Mailpit (`compose.yaml`、docker 必須) で受信し `e2e/mailbox.ts` が REST API で読む。
  Mailpit は Playwright の webServer が `docker compose up mailpit` で起動する (CI も同じ。秘密情報は不要)。
  compose のプロジェクト名とポートは `scripts/mailpit-env.mjs` が worktree のパスから決める (別 worktree と共有しない。env で上書き可)
- **Playwright (デプロイ先)** (`pnpm e2e:deployed` = `E2E_TARGET=deployed`) — 同じ `e2e/` の spec のうち
  `@deployed` タグのものだけを `DEPLOYED_BASE_URL` に対して回す (切り替えは `e2e/target.ts`、メールは testmail.app)。
  作ったユーザーは `recordTestUser` で記録し、global-teardown が API で削除する。
  `.github/workflows/e2e-deployed.yml` (手動 + 週 1) で回す。本番を触るので AI は実行しない (人が workflow を手動実行する)
- **Storybook + test-runner** (`pnpm test-storybook`) — visual + interaction、
  `storybook-addon-vis` で `__vis__/linux/__baselines__/` に screenshot diff。
  **撮影サイズは FHD 1920x1080 で固定** (`.storybook/preview.ts` の viewport global)。
  変えると全 baseline の撮り直しが要る

## Type check

```
pnpm typecheck   # = tsc --noEmit
```

CI では `verify` job の `build` task が `pnpm build` の後に `pnpm typecheck` を走らせる (必須チェック名は `build` のまま)。

- `src/client/pages.gen.ts` (自動生成・gitignored) を型 import しているため、fresh な checkout では先に
  `pnpm build` (または `pnpm dev`) で生成しておく。無いと `~/client/pages.gen` が TS2307 になる
- TypeScript 7 で `baseUrl` は削除された (TS5102)。`paths` は tsconfig.json からの相対パス (`./src/*`) で書き、
  `baseUrl` は足さない。vite / vitest は `resolve.alias` で `~` を解決するので tsconfig の `paths` には依存しない

## 静的解析 (dead-code 検出 / 循環参照防止)

- **knip** (`knip.json`) — 未使用 file / export / type / dependency / unresolved import を検出
- **dependency-cruiser** (`.dependency-cruiser.cjs`) — `no-circular` (循環参照) + client⇔server 境界 + recommended hygiene

両者は `pnpm check` に連結済み (`vp check && knip --no-config-hints && node scripts/depcruise.mjs`) なので、**CI の `check` matrix task が
`pnpm check` を走らせるだけで自動的に gate になる** (`.github/workflows/ci.yml` は変更不要)。単体実行は
`pnpm knip` / `pnpm depcruise`。本物の dead-code / 循環は同じ PR で解消し、gate は常に green を保つ。

### knip (`knip.json`)

- entry は `src/client/main.tsx` と `scripts/*.mjs` のみ明示。`src/server/index.ts` は knip 内蔵の
  **wrangler plugin** が `wrangler.jsonc` の `main` から自動検出する。test (`*.test.ts`) / story
  (`*.stories.tsx`) / e2e spec / drizzle schema は vitest・storybook・playwright・drizzle plugin が
  自動で entry 化するので列挙不要。`import.meta.glob` で読む Inertia pages も knip が解決する。
- `ignoreUnresolved: ["~/client/pages.gen"]` は **必須**。`src/client/pages.gen.ts` は自動生成で
  fresh CI の `check` task には存在せず、それを型 import する箇所が unresolved になるため。ローカルでは
  pages.gen.ts が在るので「redundant」hint が出るが設定としては正しいので、`pnpm check` / `pnpm knip` は
  `--no-config-hints` で hint だけ抑制している (実エラーは従来どおり non-zero exit)。
- `daisyui` は `src/client/styles/main.css` の `@plugin` 経由を knip が解決するため ignore 不要。
- `ignoreDependencies: ["@swc/core"]` — dependency-cruiser が実行時に動的 require する parser で、
  コードからの import が無いため knip には未使用に見える。
- 誤検知は blanket ignore せず `ignore` / `ignoreDependencies` / `ignoreUnresolved` にピンポイント追記する。

### dependency-cruiser (`.dependency-cruiser.cjs`)

- `dependency-cruiser/configs/recommended-strict` を土台に、`client-no-server` / `server-no-client` の
  2 ルールで SSR/CSR 境界を error 強制。走査対象は `src`。
- **`parser: "swc"` (devDependency `@swc/core`)**。dependency-cruiser の tsc 抽出は TypeScript 7.0 の API に
  対応しておらず (対応は TS 7.1 以降)、tsc のままだと `.ts` / `.tsx` を黙って読み飛ばして "0 modules cruised"
  で成功扱いになる。swc は TypeScript に依存しない。`pnpm exec depcruise --info` で swc / `.ts` が ✔ か確認できる。
- swc 抽出は `tsPreCompilationDeps` に関係なく **型 import も `type-only` 種別付きで辿る**。そのため:
  - 境界 2 ルールは `to.dependencyTypesNot: ["type-only"]` で **runtime import のみ** を禁止する
    (client→server の `import type`、例: pages.gen 経由の共有は境界違反にしない)
  - recommended の `not-to-unresolvable` を同名ルールで上書きし、`~/client/pages.gen` (fresh CI では不在の
    自動生成物) だけを対象外にする。生成済みのローカルでは `exclude` で落ちる
- `enhancedResolveOptions` で package `exports` の subpath (`hono/csrf` / `better-auth/react` 等) を解決する
  (既定では exports を読まず unresolvable になる)。
- `exclude`: test / story / 自動生成物 (`pages.gen.ts` / `worker-configuration.d.ts`)。
- **cruise 件数ガード** (`scripts/depcruise.mjs`): `pnpm depcruise` / `pnpm check` は depcruise を直接ではなく
  この wrapper 経由で走らせる。違反を `err` 形式で表示したうえで、`src/` の解析対象ファイル (設定の `exclude`
  を除く全ソース) が 1 つでも cruise されていなければ (0 件を含む) fail する。parser が再び無効化されて
  素通りする事故を CI / ローカル両方で止めるため。

### 依存の追加・更新

knip / dependency-cruiser / @swc/core とも devDependency。`saveExact` で exact 固定し `minimumReleaseAge` (7 日) の対象。
version を上げる時は「Supply chain policy」の手順に従い、`pnpm install --frozen-lockfile` が通ること・
`node scripts/find-young-deps.mjs` の出力 (exact version 行) で `minimumReleaseAgeExclude` を全置換し、
override 無しで install が通ることを確認する。

## Claude Code hooks (`.claude/settings.json`)

- **PostToolUse** (`.claude/hooks/vp-check.sh`) — Edit / Write 後に `vp check`。Stop hook と同じく
  リポのルートの `node_modules/.bin/vp` を直接呼び (PATH に依存しない)、それが無い (install 前の)
  worktree では何もしない
- **Stop** (`.claude/hooks/stop-verify.sh`) — turn 終了ごとに `vp check` と `vp test run --project unit`
  を走らせ、失敗したら block して修正を促す (`asyncRewake`)。`node_modules/.bin/vp` が無い
  (install 前の) worktree では何もしない

Storybook test と Playwright e2e は Stop hook では**強制しない**。ローカルと CI のフォント差による
画像比較の差分や、外部サービス (Mailosaur 等) の停止のように、エージェントには直せない失敗で
毎ターン block されてループするため。両者は CI の `verify` job (`test-storybook` / `e2e`) で
検証される。手元で確認する時は:

- `pnpm test-storybook` (= `vp test run --project storybook`)
- `pnpm e2e` (要 `.dev.vars`。`pnpm dev` を webServer として起動する)

## 触らないもの

- `pnpm-workspace.yaml` の supply chain ブロック (`allowBuilds` / `overrides` / `minimumReleaseAge*` /
  `saveExact` / `engineStrict` / `verifyDepsBeforeRun` / `fund`)。ただし `minimumReleaseAgeExclude` の
  保守 (find-young-deps の出力で全置換) は通常運用。policy 値そのものの変更はユーザ依頼時のみ
- `.github/workflows/ci.yml` / `.github/dependabot.yml` (合意済みの構成。変更はユーザ依頼時のみ。
  cooldown と `minimumReleaseAge` は常に cooldown > minimumReleaseAge を保つ)
- `migrations/` の既存ファイル (新規追加は `pnpm db:generate` 経由のみ)
- `worker-configuration.d.ts` (自動生成、`pnpm cf-typegen` で更新)
- `.dev.vars` / `.env` (シークレット、`.dev.vars.example` / `.env.example` を「どの変数が必要か」の
  source of truth として残す。値の同期は `.dev.vars.1password.tpl` / `.env.1password.tpl` +
  `pnpm secrets:pull` で行う — 詳細は `README.md` の "ローカル開発 setup" 節)

## AI は実行しないコマンド

production / shared state に影響するため `.claude/settings.json` で deny 済み:

- `pnpm deploy` / `wrangler deploy`
- `pnpm db:migrate:remote`
- `git push --force` / `git push -f`
- `rm -rf`

これらが必要な場合は人間オペレーターに依頼してください。
