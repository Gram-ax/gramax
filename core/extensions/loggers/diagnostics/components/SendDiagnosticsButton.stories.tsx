import SendDiagnosticsButton from "@ext/loggers/diagnostics/components/SendDiagnosticsButton";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
	title: "core/extensions/loggers/diagnostics/components/SendDiagnosticsButton",
	component: SendDiagnosticsButton,
	args: { onEnable: () => {}, onSend: () => {} },
	parameters: {
		docs: {
			description: {
				component:
					"Одна кнопка на два состояния: пока записи нет — включить, когда идёт — отправить. " +
					"Отключённой «Отправить» с тултипом больше нет: она называла возможность и не давала " +
					"к ней пути, а путь лежал ссылкой внутри подсказки выше.",
			},
		},
	},
} satisfies Meta<typeof SendDiagnosticsButton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Not recording yet: the only next step is to enable tracing. */
export const Enable: Story = { args: { recording: false } };

/** Recording: there is something to send. */
export const Send: Story = { args: { recording: true } };
