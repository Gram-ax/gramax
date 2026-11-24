import { hideRecordingToast, showRecordingToast } from "@ext/loggers/diagnostics/components/recordingToast";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect } from "react";

// Top-level: a component declared inside `render` remounts every render, and cleanup hides the toast.
const Recording = () => {
	useEffect(() => {
		showRecordingToast(() => {});
		return hideRecordingToast;
	}, []);

	return <div className="text-muted p-8 text-sm">Запись идёт — тост в правом нижнем углу.</div>;
};

const meta = {
	title: "core/extensions/loggers/diagnostics/components/recordingToast",
	parameters: {
		layout: "fullscreen",
		docs: {
			description: {
				component:
					"Бесконечный тост. Не уведомление, а состояние записи: не закрывается крестиком и не " +
					"смахивается — уходит только вместе с записью, после отправки или удаления. Без таймера " +
					"и мегабайт: «пора останавливать» решают не по объёму, а по тому, воспроизвелась ли " +
					"проблема.\n\n" +
					"Красный живёт только в точке: `status: error` покрасил бы весь тост, а запись, которую " +
					"пользователь включил сам, — не ошибка. Действие подписано словом: голый квадрат " +
					"читался как чекбокс.",
			},
		},
	},
} satisfies Meta;

export default meta;

export const Default: StoryObj<typeof meta> = { render: () => <Recording /> };
