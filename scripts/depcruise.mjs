// dependency-cruiser の実行 + 「cruise 件数ガード」。`pnpm depcruise` / `pnpm check` から呼ばれる。
//
// 背景: parser (TypeScript 等) が対応外だと depcruise は .ts/.tsx を黙って読み飛ばし、
// "0 modules cruised" のまま exit 0 で成功扱いになる (TS 7.0 でこれが起きて、ルールが何も
// 検査されていなかった)。そこで 1 回 cruise した結果に対して:
//   1. 違反を従来どおり `err` 形式で表示し、error があれば非 0 で終了する
//   2. src 配下の解析対象ファイル (設定の exclude を除く全ソース) が 1 つ残らず cruise
//      されたかを確かめ、取りこぼしがあれば (0 件を含む) 失敗にする

import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";

const SRC = "src";
const CONFIG = ".dependency-cruiser.cjs";
const SOURCE_EXT = /\.(?:[cm]?[jt]s|[jt]sx)$/;

const run = (cmd, args, opts = {}) => {
  const res = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, ...opts });
  if (res.error) throw res.error;
  return res;
};

const cruise = run("depcruise", [SRC, "--config", CONFIG, "--output-type", "json"], {
  stdio: ["ignore", "pipe", "inherit"],
});
if (cruise.status !== 0 && !cruise.stdout) {
  console.error(`depcruise が異常終了しました (exit ${cruise.status})`);
  process.exit(cruise.status || 1);
}

// 違反の表示は depcruise-fmt に任せる (CLI を直接叩いた時と同じ見た目・exit code)。
const dir = mkdtempSync(join(tmpdir(), "depcruise-"));
let fmtStatus;
try {
  const json = join(dir, "result.json");
  writeFileSync(json, cruise.stdout);
  fmtStatus = run("depcruise-fmt", [json, "--output-type", "err", "--exit-code"], {
    stdio: "inherit",
  }).status;
} finally {
  rmSync(dir, { recursive: true, force: true });
}

// --- cruise 件数ガード ---
const result = JSON.parse(cruise.stdout);
const cruised = new Set(result.modules.map((m) => m.source));

const config = createRequire(import.meta.url)(join(process.cwd(), CONFIG));
const excludes = [config.options?.exclude?.path ?? []].flat().map((p) => new RegExp(p));

const expected = readdirSync(SRC, { recursive: true, withFileTypes: true })
  .filter((d) => d.isFile() && SOURCE_EXT.test(d.name))
  .map((d) => relative(process.cwd(), join(d.parentPath, d.name)).split(sep).join("/"))
  .filter((f) => !excludes.some((re) => re.test(f)));

const missing = expected.filter((f) => !cruised.has(f));
const cruisedSrc = [...cruised].filter((f) => f.startsWith(`${SRC}/`)).length;

if (expected.length === 0 || cruisedSrc === 0 || missing.length > 0) {
  console.error(
    `\nx depcruise guard: ${SRC}/ の解析対象 ${expected.length} ファイルのうち ${missing.length} 件が cruise されていません (cruise 済み ${cruisedSrc} 件)。`,
  );
  for (const f of missing.slice(0, 20)) console.error(`  - ${f}`);
  if (missing.length > 20) console.error(`  ... ほか ${missing.length - 20} 件`);
  console.error(
    "  parser (swc) が無効になっていないか `pnpm exec depcruise --info` で確認してください。",
  );
  process.exit(1);
}

console.log(`depcruise guard: ${SRC}/ の解析対象 ${expected.length} ファイルを全て cruise 済み`);
process.exit(fmtStatus ?? 1);
