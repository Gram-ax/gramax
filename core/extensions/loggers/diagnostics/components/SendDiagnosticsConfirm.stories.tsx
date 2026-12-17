import SendDiagnosticsConfirm from "@ext/loggers/diagnostics/components/SendDiagnosticsConfirm";
import type { Meta, StoryObj } from "@storybook/react-vite";

const noop = () => {};

const meta = {
	title: "core/extensions/loggers/diagnostics/components/SendDiagnosticsConfirm",
	component: SendDiagnosticsConfirm,
	parameters: {
		layout: "fullscreen",
		docs: {
			description: {
				component:
					"Единственное подтверждение на весь путь: передумал или готов отдать. " +
					"Пока логи отправляются, отменить нельзя.",
			},
		},
	},
} satisfies Meta<typeof SendDiagnosticsConfirm>;

export default meta;

export const Default: StoryObj<typeof meta> = {
	args: { onCancel: noop, onSend: noop },
};
