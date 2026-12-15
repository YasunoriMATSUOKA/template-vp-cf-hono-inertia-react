import { describe, expect, it } from "vitest";
// @ts-expect-error -- 依存なしの Node スクリプト (.mjs) で型定義を持たない
import { checkBranch, checkHeader, commitHeader, pushedBranches } from "./commit-convention.mjs";

describe("checkHeader", () => {
  it.each([
    "feat: add login",
    "fix(auth): handle expired session",
    "fix(auth,e2e): surface send_email failures",
    "feat(api)!: drop v1 endpoints",
    "refactor!: rename modules",
    "chore: 日本語の subject も可",
    "build(deps): bump hono from 4.13.22 to 4.13.23",
    "build(deps-dev): bump @types/nodemailer",
    "ci: bump actions/checkout",
    "revert: feat: add login",
  ])("accepts %s", (header) => {
    expect(checkHeader(header)).toBeNull();
  });

  it.each([
    "add login",
    "Feat: add login",
    "feature: add login",
    "deps: bump hono",
    "feat:add login",
    "feat: ",
    "feat(): empty scope",
    "feat(Auth): uppercase scope",
    "feat (auth): space before scope",
    "",
  ])("rejects %j", (header) => {
    expect(checkHeader(header)).not.toBeNull();
  });

  it("exempts git-generated headers for commits", () => {
    expect(checkHeader("Merge branch 'main' into feat/x")).toBeNull();
    expect(checkHeader("Merge pull request #1 from owner/feat/x")).toBeNull();
    expect(checkHeader('Revert "feat: add login"')).toBeNull();
    expect(checkHeader("fixup! feat: add login")).toBeNull();
  });

  it("does not exempt git-generated headers for PR titles", () => {
    expect(checkHeader("Merge branch 'main'", { allowGitGenerated: false })).not.toBeNull();
  });
});

describe("commitHeader", () => {
  it("skips comments and blank lines", () => {
    expect(commitHeader("\n# Please enter the commit message\n\nfeat: x\n\nbody\n")).toBe(
      "feat: x",
    );
  });

  it("stops at the verbose scissors line", () => {
    expect(
      commitHeader("# ------------------------ >8 ------------------------\ndiff --git a b\n"),
    ).toBe("");
  });
});

describe("checkBranch", () => {
  it.each([
    "chore/q-261215-commit-conventions",
    "feat/auth/google-login",
    "fix/v1.2_hotfix",
    "main",
    "dependabot/npm_and_yarn/patch-and-minor-c9633ea99c",
  ])("accepts %s", (name) => {
    expect(checkBranch(name)).toBeNull();
  });

  it.each([
    "q-261215-commit-conventions",
    "feature/login",
    "feat/Login",
    "feat/",
    "feat//x",
    "feat/x/",
    "develop",
  ])("rejects %s", (name) => {
    expect(checkBranch(name)).not.toBeNull();
  });
});

describe("pushedBranches", () => {
  it("extracts remote branch names and ignores deletions and tags", () => {
    const zero = "0".repeat(40);
    const sha = "a".repeat(40);
    const stdin = [
      `refs/heads/feat/x ${sha} refs/heads/feat/x ${zero}`,
      `refs/heads/local ${sha} refs/heads/fix/y ${sha}`,
      `(delete) ${zero} refs/heads/old-branch ${sha}`,
      `refs/tags/v1 ${sha} refs/tags/v1 ${zero}`,
      "",
    ].join("\n");
    expect(pushedBranches(stdin)).toEqual(["feat/x", "fix/y"]);
  });
});
