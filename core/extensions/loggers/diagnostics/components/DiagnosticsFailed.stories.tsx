import DiagnosticsFailed from "@ext/loggers/diagnostics/components/DiagnosticsFailed";
import type { Meta, StoryObj } from "@storybook/react-vite";

const noop = () => {};

const meta = {
	title: "core/extensions/loggers/diagnostics/components/DiagnosticsFailed",
	component: DiagnosticsFailed,
	parameters: {
		layout: "fullscreen",
		docs: {
			description: {
				component:
					"Приёмник недоступен. Путь не ломается, а деградирует до ручной отправки: архив " +
					"отдаётся так же, как в «Экспорте логов» — в браузере скачиванием, в десктопе через " +
					"нативный диалог сохранения. Окно одно и то же, разница внутри `exportLogs`.",
			},
		},
	},
} satisfies Meta<typeof DiagnosticsFailed>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { onClose: noop, onSave: noop } };
