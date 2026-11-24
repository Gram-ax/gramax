import DiagnosticsSent from "@ext/loggers/diagnostics/components/DiagnosticsSent";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
	title: "core/extensions/loggers/diagnostics/components/DiagnosticsSent",
	component: DiagnosticsSent,
	parameters: {
		layout: "fullscreen",
		docs: {
			description: {
				component:
					"Код обращения, а не ссылка: публичной страницы просмотра архива нет, а код диктуют " +
					"голосом в поддержку. Приходит от приёмника голым, а префикс `trace-` навешивает " +
					"экран — по нему код видно в сплошном тексте issue. Окно `success`: это " +
					"единственный экран потока, который сообщает об удаче.",
			},
		},
	},
} satisfies Meta<typeof DiagnosticsSent>;

export default meta;

export const Default: StoryObj<typeof meta> = {
	args: { id: "b7f3c0a2", onDone: () => {} },
};
