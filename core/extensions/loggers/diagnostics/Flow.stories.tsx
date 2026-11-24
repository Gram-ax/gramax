import { ErrorDialog } from "@ext/errorHandlers/client/components/ErrorDialog";
import t from "@ext/localization/locale/translate";
import DiagnosticsFailed from "@ext/loggers/diagnostics/components/DiagnosticsFailed";
import DiagnosticsSent from "@ext/loggers/diagnostics/components/DiagnosticsSent";
import { hideRecordingToast, showRecordingToast } from "@ext/loggers/diagnostics/components/recordingToast";
import SendDiagnosticsButton from "@ext/loggers/diagnostics/components/SendDiagnosticsButton";
import SendDiagnosticsConfirm from "@ext/loggers/diagnostics/components/SendDiagnosticsConfirm";
import TraceHint from "@ext/loggers/diagnostics/components/TraceHint";
import { DialogShell, makeCause, makeError } from "@sb/harness";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useState } from "react";

const SESSION_ID = "b7f3c0a2";

// Unhandled rather than domain error: diagnostics matter when the error text says nothing useful.
const unhandledError = () =>
	makeError({
		message: t("app.error.command-failed.body"),
		title: t("app.error.something-went-wrong"),
		cause: makeCause("TypeError", "Cannot read properties of undefined (reading 'id')"),
		props: { showCause: true, errorCode: "command-failed" },
	});

const noop = () => {};

const CALLOUT = "TypeError: Cannot read properties of undefined (reading 'id')";

const errorDialogButtons = {
	primaryButton: { text: t("refresh"), onClick: noop },
	secondaryButton: { text: t("cancel"), onClick: noop },
};

const meta = {
	title: "core/extensions/loggers/diagnostics/Flow",
	tags: ["autodocs"],
	parameters: {
		layout: "fullscreen",
		docs: {
			// Own iframe per example: `position: fixed` dialogs and toasts overlap on an inline Docs page.
			story: { inline: false, height: "560px" },
			description: {
				component: [
					"Путь пользователя из эпика «Переработка логирования». Здесь он собран целиком, ",
					"по шагам; отдельные экраны живут в `components/` рядом со своими компонентами.",
					"\n\n### Шаги",
					// Step numbers are in the text: Docs markdown renders `1.` as a bullet.
					"\n\n- **Шаг 1 — отчёт уходит сам.** Экрана нет и не должно быть: краш-репорт ",
					"отправляется без участия пользователя. Шаг существует, чтобы объяснить, почему ",
					"на шаге 2 не просят «сообщить об ошибке» — об ошибке уже сообщено.",
					"\n- **Шаг 2 — окно ошибки.** Единственное место, где пользователь узнаёт про ",
					"диагностику. Что именно он увидит, зависит от трёх независимых условий — см. таблицу ниже.",
					"\n- **Шаг 3 — идёт запись.** Приложение перезагрузилось с поднятым уровнем, висит ",
					"плашка. Ошибку нужно воспроизвести: перезагрузка стёрла контекст, и та ошибка, ",
					"из-за которой запись включили, в неё не попала.",
					"\n- **Шаг 4 — подтверждение отправки.** Ровно три исхода: отмена, удалить запись, отправить.",
					"\n- **Шаг 5 — результат.** Код обращения или, если приёмник недоступен, ручное ",
					"сохранение архива.",
					"\n\n### Расклады шага 2",
					"\n\nТри условия проверяются независимо, поэтому историй пять, а не одна:",
					"\n\n| Условие | Откуда | Что меняет |",
					"\n| --- | --- | --- |",
					"\n| Сборка умеет писать | `canRecordDiagnostics()` — только `web` и `tauri` | есть ли переключатель |",
					"\n| Запись уже идёт | `isRecordingDiagnostics()` или уровень уже `full` | предложение или констатация |",
					"\n| Отправка доступна | конфиг enterprise | есть ли кнопка и подсказка |",
					"\n\n### Что из этого уже работает",
					"\n\nШаги 1–3 собраны и включены в приложении: `bootLogging()` поднимает уровень на старте, ",
					"`SessionDiagnosticsHint` подставляется в каждое окно ошибки по умолчанию, ",
					"`DiagnosticsRecordingToast` держит плашку.",
					"\n\nШаги 4–5 — это проектирование вперёд: `SendDiagnosticsButton`, `SendDiagnosticsConfirm`, ",
					"`DiagnosticsSent` и `DiagnosticsFailed` пока никуда не подключены, приёмника ещё нет. ",
					"Поэтому в приложении «Остановить» на плашке сегодня просто останавливает запись ",
					"(`stopDiagnostics`), а не открывает подтверждение, как в кликабельном проходе ниже.",
				].join(""),
			},
		},
	},
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Step2ErrorWithHint: Story = {
	name: "Шаг 2 — можно включить запись",
	render: () => (
		<DialogShell>
			<ErrorDialog
				{...errorDialogButtons}
				callout={CALLOUT}
				diagnosticsAction={<SendDiagnosticsButton onEnable={noop} onSend={noop} />}
				diagnosticsHint={<TraceHint />}
				error={unhandledError()}
			/>
		</DialogShell>
	),
};

/** Hint passed explicitly: the default `SessionDiagnosticsHint` reads real state, which is "not recording". */
export const Step2TracingOn: Story = {
	name: "Шаг 2 — запись уже идёт",
	render: () => (
		<DialogShell>
			<ErrorDialog
				{...errorDialogButtons}
				callout={CALLOUT}
				diagnosticsAction={<SendDiagnosticsButton onEnable={noop} onSend={noop} recording />}
				diagnosticsHint={<TraceHint recording />}
				error={unhandledError()}
			/>
		</DialogShell>
	),
};

/** Same screen as recording on, but the level comes from settings: no session key, no toast. */
export const Step2LevelAlreadyFull: Story = {
	name: "Шаг 2 — уровень full в настройках",
	render: () => (
		<DialogShell>
			<ErrorDialog
				{...errorDialogButtons}
				callout={CALLOUT}
				diagnosticsAction={<SendDiagnosticsButton onEnable={noop} onSend={noop} recording />}
				diagnosticsHint={<TraceHint recording />}
				error={unhandledError()}
			/>
		</DialogShell>
	),
};

/** `diagnosticsHint={false}` is required: an omitted hint means the default one, not none. */
export const Step2ReportsDisabled: Story = {
	name: "Шаг 2 — отправка отчётов выключена",
	render: () => (
		<DialogShell>
			<ErrorDialog {...errorDialogButtons} callout={CALLOUT} diagnosticsHint={false} error={unhandledError()} />
		</DialogShell>
	),
};

/** Docportal, static export, CLI: no `bootLogging()` and no toast, so recording could not be stopped. */
export const Step2NoRecordingSupport: Story = {
	name: "Шаг 2 — сборка без записи",
	render: () => (
		<DialogShell>
			<ErrorDialog
				{...errorDialogButtons}
				callout={CALLOUT}
				diagnosticsHint={<TraceHint />}
				error={unhandledError()}
			/>
		</DialogShell>
	),
};

// Top-level: a component declared inside `render` remounts every render, and cleanup hides the toast.
const Recording = () => {
	useEffect(() => {
		showRecordingToast(noop);
		return hideRecordingToast;
	}, []);

	return <div className="text-muted p-8 text-sm">Повторите действие — запись идёт.</div>;
};

export const Step3Recording: Story = {
	name: "Шаг 3 — идёт запись",
	render: () => <Recording />,
};

export const Step4Confirm: Story = {
	name: "Шаг 4 — подтверждение отправки",
	render: () => <SendDiagnosticsConfirm onCancel={noop} onDiscard={noop} onSend={noop} />,
};

export const Step5Sent: Story = {
	name: "Шаг 5 — код обращения",
	render: () => <DiagnosticsSent id={SESSION_ID} onDone={noop} />,
};

export const Step5Failed: Story = {
	name: "Шаг 5 — приёмник недоступен",
	render: () => <DiagnosticsFailed onClose={noop} onSave={noop} />,
};

type FlowState = "error" | "recording" | "confirm" | "sent" | "failed";

const Flow = ({ failing }: { failing: boolean }) => {
	const [state, setState] = useState<FlowState>("error");
	const [tracing, setTracing] = useState(false);

	useEffect(() => {
		if (!tracing) {
			hideRecordingToast();
			return;
		}
		showRecordingToast(() => setState("confirm"));
		return hideRecordingToast;
	}, [tracing]);

	return (
		<div className="h-screen w-screen">
			{state === "error" && (
				<DialogShell>
					<ErrorDialog
						callout={CALLOUT}
						diagnosticsAction={
							<SendDiagnosticsButton
								onEnable={() => setTracing(true)}
								onSend={() => setState("confirm")}
								recording={tracing}
							/>
						}
						diagnosticsHint={<TraceHint recording={tracing} />}
						error={unhandledError()}
						primaryButton={{ text: t("refresh"), onClick: () => setState("recording") }}
						secondaryButton={{ text: t("cancel"), onClick: () => setState("recording") }}
					/>
				</DialogShell>
			)}

			{state === "recording" && tracing && (
				<div className="text-muted p-8 text-sm">Повторите действие — запись идёт.</div>
			)}

			{state === "confirm" && (
				<SendDiagnosticsConfirm
					onCancel={() => setState(tracing ? "recording" : "error")}
					onDiscard={() => {
						setTracing(false);
						setState("error");
					}}
					onSend={() => setState(failing ? "failed" : "sent")}
				/>
			)}

			{state === "sent" && (
				<DiagnosticsSent
					id={SESSION_ID}
					onDone={() => {
						setTracing(false);
						setState("error");
					}}
				/>
			)}
			{state === "failed" && <DiagnosticsFailed onClose={() => setState("error")} onSave={noop} />}
		</div>
	);
};

export const WholeFlow: Story = {
	name: "Весь путь (кликабельно)",
	render: () => <Flow failing={false} />,
};

export const WholeFlowOffline: Story = {
	name: "Весь путь — без сети",
	render: () => <Flow failing={true} />,
};
