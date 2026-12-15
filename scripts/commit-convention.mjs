// ブランチ名と commit メッセージ (Conventional Commits) の規約を検査する。依存なし。
//
// 規約:
//   commit / PR タイトル: <type>[(scope)][!]: <subject>
//     例: feat: ... / fix(auth): ... / feat(api)!: ... / fix(auth,e2e): ...
//   ブランチ名: <type>/<名前> (名前は小文字・数字・`.` `_` `-` を `/` で区切ったもの)
//     例: chore/q-261215-commit-conventions / feat/auth/google-login
//     main と dependabot/* は対象外。
//   type: feat fix chore docs refactor test ci build perf style revert
//
// 使い方 (どれも違反なら理由を stderr に出して exit 1):
//   node scripts/commit-convention.mjs msg <file>   … commit-msg hook (git が渡すファイル)
//   node scripts/commit-convention.mjs title <text> … PR タイトル (CI)
//   node scripts/commit-convention.mjs branch [name] … 省略時は現在のブランチ
//   node scripts/commit-convention.mjs pre-push     … pre-push hook (stdin の push 先 ref を検査)
//   node scripts/commit-convention.mjs commits <range> … range (例: origin/main..HEAD) の commit を検査 (CI)
//
// 呼び出し元: .vite-hooks/commit-msg / .vite-hooks/pre-push / .github/workflows/conventions.yml
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const TYPES = [
  "feat",
  "fix",
  "chore",
  "docs",
  "refactor",
  "test",
  "ci",
  "build",
  "perf",
  "style",
  "revert",
];

const TYPE_ALT = TYPES.join("|");
const HEADER_RE = new RegExp(`^(?:${TYPE_ALT})(?:\\([a-z0-9][a-z0-9._,/-]*\\))?!?: \\S`);
const SEGMENT = "[a-z0-9._-]+";
const BRANCH_RE = new RegExp(`^(?:${TYPE_ALT})/${SEGMENT}(?:/${SEGMENT})*$`);

// git 自身や GitHub が作る header は規約の対象外にする:
//   Merge ...           … merge commit (`Merge branch 'main' into ...` / `Merge pull request #1 ...`)
//   Revert "..."        … `git revert` の既定メッセージ
//   fixup! / squash! / amend! … `git commit --fixup` 等 (autosquash で消える)
const EXEMPT_HEADER_RE = /^(?:Merge |Revert "|(?:fixup|squash|amend)! )/;

const EXEMPT_BRANCHES = [/^main$/, /^dependabot\//];

const EXAMPLE = `例: "feat: ..." / "fix(auth): ..." / "feat(api)!: ..." (type: ${TYPES.join(" ")})`;

/** commit メッセージ (ファイルの中身) から header を取り出す。`#` のコメント行と先頭の空行は無視。 */
export function commitHeader(message) {
  for (const line of message.split(/\r?\n/)) {
    // `git commit --verbose` は scissors 行以降に diff を付ける
    if (line.startsWith("# ------------------------ >8 ------------------------")) break;
    if (line.startsWith("#")) continue;
    if (line.trim() === "") continue;
    return line;
  }
  return "";
}

/**
 * header (PR タイトル / commit の 1 行目) を検査する。
 * @returns {string | null} 違反の理由。OK なら null
 */
export function checkHeader(header, { allowGitGenerated = true } = {}) {
  if (header === "") return "メッセージが空です";
  if (allowGitGenerated && EXEMPT_HEADER_RE.test(header)) return null;
  if (HEADER_RE.test(header)) return null;
  return `Conventional Commits の形式ではありません: "${header}"\n  ${EXAMPLE}`;
}

/** @returns {string | null} 違反の理由。OK (または対象外) なら null */
export function checkBranch(name) {
  if (EXEMPT_BRANCHES.some((re) => re.test(name))) return null;
  if (BRANCH_RE.test(name)) return null;
  return (
    `ブランチ名が規約に合いません: "${name}"\n` +
    `  <type>/<名前> (名前は小文字・数字・. _ - を / で区切る)。例: chore/q-261215-commit-conventions\n` +
    `  type: ${TYPES.join(" ")}\n` +
    `  直すには: git branch -m <新しい名前>`
  );
}

/**
 * pre-push hook の stdin (`<local ref> <local sha> <remote ref> <remote sha>` の行) から
 * push 先のブランチ名を取り出す。ブランチ削除と tag 等は除く。
 */
export function pushedBranches(stdin) {
  const branches = [];
  for (const line of stdin.split(/\r?\n/)) {
    const [, localSha, remoteRef] = line.trim().split(/\s+/);
    if (!remoteRef?.startsWith("refs/heads/")) continue;
    if (/^0+$/.test(localSha ?? "")) continue; // 削除
    branches.push(remoteRef.slice("refs/heads/".length));
  }
  return branches;
}

/** range の merge 以外の commit の header を `[sha, header]` で返す。 */
function commitsIn(range) {
  const out = execFileSync("git", ["log", "--no-merges", "--format=%H %s", range], {
    encoding: "utf8",
  });
  return out
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => [line.slice(0, line.indexOf(" ")), line.slice(line.indexOf(" ") + 1)]);
}

function currentBranch() {
  return execFileSync("git", ["symbolic-ref", "--short", "HEAD"], { encoding: "utf8" }).trim();
}

function main(argv) {
  const [mode, arg] = argv;
  /** @type {(string | null)[]} */
  let errors;
  switch (mode) {
    case "msg":
      if (!arg) throw new Error("msg にはメッセージファイルのパスが必要です");
      errors = [checkHeader(commitHeader(readFileSync(arg, "utf8")))];
      break;
    case "title":
      // PR タイトルは squash merge でそのまま main の commit になるので、git 生成の例外を認めない
      errors = [checkHeader((arg ?? "").trim(), { allowGitGenerated: false })];
      break;
    case "branch":
      errors = [checkBranch(arg ?? currentBranch())];
      break;
    case "pre-push":
      errors = pushedBranches(readFileSync(0, "utf8")).map(checkBranch);
      break;
    case "commits":
      if (!arg) throw new Error("commits には range (例: origin/main..HEAD) が必要です");
      errors = commitsIn(arg).map(([sha, header]) => {
        const e = checkHeader(header);
        return e && `${sha.slice(0, 7)}: ${e}`;
      });
      break;
    default:
      console.error(
        "usage: commit-convention.mjs <msg <file> | title <text> | branch [name] | pre-push | commits <range>>",
      );
      return 2;
  }
  const messages = errors.filter((e) => e !== null);
  for (const m of messages) console.error(`✖ ${m}`);
  return messages.length === 0 ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = main(process.argv.slice(2));
}
