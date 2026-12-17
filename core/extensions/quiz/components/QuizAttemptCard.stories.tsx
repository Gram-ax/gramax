import type { Meta, StoryObj } from "@storybook/react";
import { Button } from "@ui-kit/Button";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { fn } from "storybook/test";
import { QuizAttemptCardView } from "./QuizAttemptCardView";

const meta: Meta<typeof QuizAttemptCardView> = {
	title: "core/extensions/quiz/QuizAttemptCard",
	component: QuizAttemptCardView,
	decorators: [
		(Story) => (
			<div className="mx-auto w-full max-w-2xl p-4">
				<Story />
			</div>
		),
	],
	args: {
		label: "Тест",
		icon: "timer",
		title: "20 мин на 12 вопросов",
		subtitle: [
			{ label: "Попытка", value: "1 из 3" },
			{ label: "Для зачёта", value: "9" },
			{ label: "Время идёт, даже если закрыть страницу" },
		],
		actions: (
			<Button onClick={fn()} size="sm" startIcon="play">
				Начать тест
			</Button>
		),
	},
};
export default meta;
type Story = StoryObj<typeof QuizAttemptCardView>;
export const Ready: Story = {};
export const AttemptsOnly: Story = {
	args: {
		icon: "list-checks",
		title: "12 вопросов",
		subtitle: [
			{ label: "Попытка", value: "2 из 3" },
			{ label: "Для зачёта", value: "9" },
		],
	},
};
export const NoLimits: Story = {
	args: {
		icon: "list-checks",
		title: "12 вопросов",
		subtitle: [{ label: "Время и попытки не ограничены" }, { label: "Для зачёта", value: "9" }],
		actions: undefined,
	},
};
export const ActiveSaved: Story = {
	args: {
		title: "Осталось 14:32, отвечено 4 из 12",
		subtitle: [{ label: "Ответы сохранены" }],
		timer: { progress: 0.72, warning: false },
		actions: undefined,
	},
};
export const Saving: Story = { args: { ...ActiveSaved.args, subtitle: [{ label: "Сохраняем ответы…" }] } };
export const SaveFailed: Story = {
	args: {
		...ActiveSaved.args,
		error: true,
		subtitle: [{ label: "Не удалось сохранить ответы. Повторите сохранение." }],
		actions: (
			<Button onClick={fn()} size="sm" variant="ghost">
				Повторить
			</Button>
		),
	},
};
export const LastMinute: Story = {
	args: { ...ActiveSaved.args, title: "Осталось 0:47, отвечено 10 из 12", timer: { progress: 0.04, warning: true } },
};
export const Passed: Story = {
	args: {
		icon: "circle-check",
		tone: "success",
		title: "Тест пройден, 11 из 12 верных",
		subtitle: [
			{ label: "Для зачёта", value: "9" },
			{ label: "Осталось попыток", value: "1" },
		],
		actions: undefined,
	},
};
export const Timeout: Story = {
	args: {
		label: "Время вышло",
		tone: "error",
		icon: "timer-off",
		title: "Время вышло, 8 из 12 верных",
		subtitle: [
			{ label: "Для зачёта", value: "9" },
			{ label: "Осталось попыток", value: "1" },
		],
		actions: undefined,
	},
};
export const Exhausted: Story = {
	args: {
		label: "Попытки закончились",
		tone: "error",
		title: "Попытки закончились",
		subtitle: [
			{ label: "Тест не пройден, 0 из 12 верных" },
			{ label: "Для зачёта", value: "9" },
			{ label: "Осталось попыток", value: "0" },
		],
		actions: (
			<Button onClick={fn()} size="sm" variant="ghost">
				Посмотреть последний результат
			</Button>
		),
	},
};
export const TimeoutRetry: Story = {
	args: {
		label: "Время вышло",
		tone: "error",
		title: "Время вышло",
		subtitle: [{ label: "Не удалось отправить ответы. Проверьте соединение и повторите отправку." }],
		error: true,
		actions: (
			<Button onClick={fn()} size="sm" startIcon="refresh-cw">
				Повторить
			</Button>
		),
	},
};
export const Unsupported: Story = {
	args: {
		title: undefined,
		subtitle: [
			{
				label: "Тест с ограничением по времени или числу попыток доступен только в актуальной версии Gramax Enterprise Server. Обратитесь к администратору.",
			},
		],
		error: true,
		actions: undefined,
	},
};
export const Loading: Story = { args: { loading: true, actions: undefined } };
export const LongTranslations: Story = {
	args: {
		title: "20 Min. für 120 Fragen zur Überprüfung der Kenntnisse über Informationssicherheit",
		subtitle: [
			{ label: "Versuch", value: "1 von 3" },
			{ label: "Zum Bestehen sind 100 richtige Antworten erforderlich" },
			{ label: "Die Zeit läuft auch dann weiter, wenn Sie diese Seite schließen" },
		],
		actions: (
			<Button className="h-auto whitespace-normal text-left" onClick={fn()} size="sm">
				Mit der zeitlich begrenzten Überprüfung beginnen
			</Button>
		),
	},
};

export const HideAndShow: Story = {
	render: (args) => {
		const [visible, setVisible] = useState(true);
		return (
			<div>
				<div className="mb-2 flex justify-end">
					<Button onClick={() => setVisible((prev) => !prev)} size="sm" variant="outline">
						{visible ? "Завершить тест (скрыть хедер)" : "Пройти заново (показать хедер)"}
					</Button>
				</div>
				<AnimatePresence initial={false}>
					{visible && (
						<motion.div
							animate={{ opacity: 1, height: "auto" }}
							className="-mx-1 px-1"
							exit={{ opacity: 0, height: 0 }}
							initial={{ opacity: 0, height: 0 }}
							key="quiz-attempt-card"
							style={{ overflow: "hidden" }}
							transition={{ duration: 0.2, ease: "easeOut" }}
						>
							<QuizAttemptCardView {...args} />
						</motion.div>
					)}
				</AnimatePresence>
				<div className="rounded-xl border border-secondary-border bg-secondary-bg p-4 text-sm text-primary-fg">
					1. Какой протокол используется для безопасной передачи данных в сети?
				</div>
			</div>
		);
	},
};
