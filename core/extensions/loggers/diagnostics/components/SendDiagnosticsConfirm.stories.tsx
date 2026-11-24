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
					"Единственное подтверждение на весь путь. Три исхода, потому что их ровно три: " +
					"передумал, записал не то, готов отдать. «Удалить запись» стирает трассы, но **не логи**.",
			},
		},
	},
} satisfies Meta<typeof SendDiagnosticsConfirm>;

export default meta;

export const Default: StoryObj<typeof meta> = {
	args: { onCancel: noop, onDiscard: noop, onSend: noop },
};
