// dependency-cruiser 設定 — 循環参照の防止 + client/server 境界の強制 + recommended hygiene。
// 実行: `pnpm depcruise` (= scripts/depcruise.mjs → depcruise src --config .dependency-cruiser.cjs
// + cruise 件数ガード)。`pnpm check` からも走る。
// 設計判断の詳細は CLAUDE.md「静的解析 (dead-code / 循環参照)」節を参照。

/** @type {import("dependency-cruiser").IConfiguration} */
module.exports = {
  // recommended-strict: no-circular / no-orphans / not-to-unresolvable / no-deprecated-* /
  // no-duplicate-dependency-types / no-non-package-json をすべて severity:error で適用。
  extends: "dependency-cruiser/configs/recommended-strict",
  forbidden: [
    {
      name: "client-no-server",
      comment:
        "SSR/CSR 境界: src/client は src/server を runtime import 禁止。型のみの共有 (import type、pages.gen 経由など) は対象外。",
      severity: "error",
      from: { path: "^src/client/" },
      to: { path: "^src/server/", dependencyTypesNot: ["type-only"] },
    },
    {
      name: "server-no-client",
      comment: "SSR/CSR 境界: src/server は src/client を runtime import 禁止。",
      severity: "error",
      from: { path: "^src/server/" },
      to: { path: "^src/client/", dependencyTypesNot: ["type-only"] },
    },
    {
      // recommended の同名ルールを上書き (named rule は属性単位で merge され、`to` は丸ごと差し替わる)。
      // src/client/pages.gen.ts は @hono/inertia/vite が dev/build 中に生成する gitignore 物で、
      // fresh CI の check task には存在しない。swc parser は型 import も辿るため、それへの
      // `import type` だけを unresolvable の対象外にする (生成済みのローカルでは exclude で落ちる)。
      name: "not-to-unresolvable",
      to: { couldNotResolve: true, pathNot: "^~/client/pages\\.gen$" },
    },
  ],
  options: {
    // TypeScript 7.0 の API では dependency-cruiser の tsc 抽出が動かず .ts/.tsx が丸ごと
    // 読まれなかった (= "0 modules cruised" で素通り)。TypeScript に依存しない swc で解析する。
    // swc 抽出は tsPreCompilationDeps に関係なく型 import も `type-only` 種別付きで辿るので、
    // runtime だけを見たいルールは `dependencyTypesNot: ["type-only"]` で区別する。
    parser: "swc",
    // ~ alias と Bundler resolution を tsconfig から解決する。
    tsConfig: { fileName: "tsconfig.json" },
    // hono/csrf・better-auth/react 等の package "exports" subpath を解決するため condition と
    // exports field を明示する (既定では exports を読まず not-to-unresolvable が誤発火する)。
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      mainFields: ["module", "main", "types", "typings"],
      extensions: [".js", ".jsx", ".ts", ".tsx", ".d.ts"],
    },
    tsPreCompilationDeps: false,
    doNotFollow: {
      path: "node_modules",
      dependencyTypes: ["npm", "npm-dev", "npm-optional", "npm-peer", "npm-bundled", "npm-no-pkg"],
    },
    exclude: {
      path: [
        // test / story は runtime graph 対象外 (orphan / 依存種別の誤検知を防ぐ)。
        "\\.(test|spec)\\.(ts|tsx)$",
        "\\.stories\\.tsx$",
        // 自動生成物 (gitignore)。pages.gen.ts は fresh CI では不在。
        "src/client/pages\\.gen\\.ts$",
        "worker-configuration\\.d\\.ts$",
      ],
    },
  },
};
