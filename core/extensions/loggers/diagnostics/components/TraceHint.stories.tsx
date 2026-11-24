import TraceHint from "@ext/loggers/diagnostics/components/TraceHint";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
	title: "core/extensions/loggers/diagnostics/components/TraceHint",
	component: TraceHint,
	parameters: {
		docs: {
			description: {
				component:
					"Пояснение к кнопке в футере окна ошибки. Висит всегда и **не утверждает, что ошибка " +
					"повторилась** — повторы не отслеживаются. Действия в нём больше нет: кнопка-ссылка " +
					"внутри предложения переехала в футер, а ссылка на GitHub — на два экрана после " +
					"отправки, где уже понятно, что писать в issue.",
			},
		},
	},
} satisfies Meta<typeof TraceHint>;

export default meta;

export const Default: StoryObj<typeof meta> = { args: {} };

/** Recording is already on, so only the second half of the instruction remains. */
export const Recording: StoryObj<typeof meta> = { args: { recording: true } };

/** Builds without session recording (docportal, static, CLI): the report link is the only way left. */
export const ReportOnly: StoryObj<typeof meta> = { args: { canRecord: false } };
