import type { Preview } from "@storybook/react-vite";
import addonVis from "storybook-addon-vis";
import "../src/client/styles/main.css";

// `storybook-addon-vis` を全 story に自動 screenshot するモード (`auto: true`) で登録。
// addon-vitest が story を DOM に mount しない (= `#storybook-root` が生成されない) 構造のため、
// addon-vitest 単体では視覚回帰が成立しない。本 addon が portable-story の render を仕掛けて
// 各 story の afterEach で snapshot を撮影し、`__vis__/<platform>/__baselines__/` 配下に
// 保存する (vitest.config.ts の `snapshotRootDir` override で local/CI とも platform 名で
// 固定。dev WSL も GHA Ubuntu も `__vis__/linux/__baselines__/` を共有)。
//
// Storybook 10.3+ では addon-vitest が project annotations を自動適用するため、
// `vitest.setup.ts` の `setProjectAnnotations` 経由ではなく preview.ts 側で register する
// (addon-vis README "Storybook 10.3+ and Vitest project annotations" の指針)。
// CSF 旧形式の preview 構造との互換のため、`addonVis()` の戻り値を spread で merge する。
//
// `animations: "disabled"`: 撮影直前に CSS アニメーション / トランジションを終わらせる
// (有限のものは finish、無限のものは cancel。Playwright の同名オプションと同じ扱い)。
// play 関数でボタンをクリックした直後に撮る story (TodoForm の Submits 等) では DaisyUI の
// `.btn` の押下トランジションの途中が写り、CI で 1px の揺れが出たため入れている。
// 比較のしきい値 (failureThreshold: 0) は変えておらず、検証は弱めていない。
// 経路: addonVis(options) → toSuiteDefaults → toMatchImageSnapshot → settleAnimations
// (vitest-plugin-vis 5.7.0 `client/animations/settle_animations`)。
const visAddon = addonVis({ auto: true, animations: "disabled" });

// 視覚回帰の撮影サイズは FHD 1920x1080 で固定 (PC での確認を前提にしたサイズ)。
// 変えると全 baseline の撮り直しが要る。
//
// 設定場所がここである理由: `@storybook/addon-vitest` は各 story の実行前に
// `page.viewport()` を呼び、viewport global / parameter が無いと既定の 1200x900 を設定する
// (addon-vitest `vitest-plugin/viewports.ts` の DEFAULT_VIEWPORT_DIMENSIONS)。このため
// vitest.config.ts の `browser.viewport` / `instances[].viewport` は story 実行時に上書きされて
// 効かない。ここで viewport option を定義し、`initialGlobals.viewport` で既定として選ぶ。
// vitest-plugin-vis 5.5+ は test iframe を実寸 (scale 1) で撮影するので、画像サイズ = この値。
const VIS_VIEWPORT = "fhd";

const preview: Preview = {
  ...visAddon,
  initialGlobals: {
    viewport: { value: VIS_VIEWPORT, isRotated: false },
  },
  parameters: {
    viewport: {
      options: {
        [VIS_VIEWPORT]: {
          name: "FHD (1920x1080)",
          styles: { width: "1920px", height: "1080px" },
          type: "desktop",
        },
      },
    },
    backgrounds: {
      default: "light",
      values: [
        { name: "light", value: "#fff" },
        { name: "dark", value: "#1a1a1a" },
      ],
    },
  },
  globalTypes: {
    theme: {
      description: "DaisyUI theme",
      defaultValue: "light",
      toolbar: {
        title: "Theme",
        items: [
          { value: "light", title: "Light" },
          { value: "dark", title: "Dark" },
        ],
      },
    },
  },
  decorators: [
    (Story, ctx) => {
      document.documentElement.setAttribute("data-theme", ctx.globals.theme ?? "light");
      return Story();
    },
  ],
};

export default preview;
