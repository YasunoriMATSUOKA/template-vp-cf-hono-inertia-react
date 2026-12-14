import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within, expect, fn } from "storybook/test";
import { TodoForm } from "./TodoForm";

const meta: Meta<typeof TodoForm> = {
  component: TodoForm,
  // onSubmit に「受け取った reset を即呼ぶ」実装を仕込む。本番では Inertia の
  // onSuccess 経由で reset が呼ばれるが、ストーリー上は明示的に再現する。
  args: { onSubmit: fn((_title: string, reset: () => void) => reset()) },
};
export default meta;

type Story = StoryObj<typeof meta>;

// クリック直後に撮るとボタンの hover / focus 状態が描画タイミングで揺れ、視覚回帰が 1px 単位で
// 不安定になる。撮影条件をそろえるため、play の最後でマウスを body の左上へ逃がし、フォーカスも外す。
async function settlePointerAndFocus() {
  await userEvent.pointer({ target: document.body, coords: { clientX: 0, clientY: 0 } });
  (document.activeElement as HTMLElement | null)?.blur();
}

export const Default: Story = {};

export const Submits: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByPlaceholderText("やること") as HTMLInputElement;
    await userEvent.type(input, "買い物");
    await userEvent.click(canvas.getByRole("button", { name: "追加" }));
    await expect(args.onSubmit).toHaveBeenCalledWith("買い物", expect.any(Function));
    // onSubmit の reset コールバックが呼ばれて入力欄が空になっていることを確認
    await expect(input.value).toBe("");
    await settlePointerAndFocus();
  },
};

export const RejectsWhitespace: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByPlaceholderText("やること"), "   ");
    await userEvent.click(canvas.getByRole("button", { name: "追加" }));
    await expect(args.onSubmit).not.toHaveBeenCalled();
    await settlePointerAndFocus();
  },
};
