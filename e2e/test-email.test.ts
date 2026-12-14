import { describe, expect, it } from "vite-plus/test";
import { assertLocalPartLength, deployedTag, randomBase36 } from "./test-email";

// PR / README に書いた namespace の上限 (29 文字)。初回の本番 run の namespace は 28 文字だった。
const NAMESPACE = "a".repeat(29);
// playwright.config.ts が作る runId と同じ形 (`run` + 時刻 base36 8 桁 (2059 年まで) + 乱数 base36 最大 4 桁)。最長の形にする。
const RUN_ID = `run${(36 ** 8 - 1).toString(36)}${(999_999).toString(36)}`;

describe("assertLocalPartLength", () => {
  it("64 文字ちょうどは通す", () => {
    const address = `${"x".repeat(64)}@e2e.test`;
    expect(assertLocalPartLength(address)).toBe(address);
  });

  it("65 文字以上は throw する (初回の本番 run で使った 76 文字の形式を含む)", () => {
    expect(() => assertLocalPartLength(`${"x".repeat(65)}@e2e.test`)).toThrow(/65 文字/);
    const old = `${"a".repeat(28)}.e2e-signup-runmxn9dcyj3mms-1797252014995-956019@inbox.testmail.app`;
    expect(() => assertLocalPartLength(old)).toThrow(/76 文字/);
  });
});

describe("deployedTag", () => {
  it("e2e- で始まり、runId の run を除いた部分と乱数を含む", () => {
    expect(deployedTag("signup", "runabc123", "z0z0z0")).toBe("e2e-signup-abc123-z0z0z0");
  });

  it("最長の prefix と最長の runId でも、29 文字の namespace と合わせて 64 文字に収まる", () => {
    for (const prefix of ["signup", "reset", "unverified", "change-old", "change-new"]) {
      const address = `${NAMESPACE}.${deployedTag(prefix, RUN_ID, "zzzzzz")}@inbox.testmail.app`;
      expect(() => assertLocalPartLength(address)).not.toThrow();
    }
  });
});

describe("randomBase36", () => {
  it("常に 6 桁の base36", () => {
    expect(randomBase36(() => 0)).toBe("000000");
    expect(randomBase36(() => 0.999_999_999)).toMatch(/^[0-9a-z]{6}$/);
  });
});
