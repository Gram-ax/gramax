import type PageDataContext from "@core/Context/PageDataContext";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { ErrorDialog } from "@ext/errorHandlers/client/components/ErrorDialog";
import t from "@ext/localization/locale/translate";
import { makeCause, makeError, withDialog } from "@sb/harness";
import type { Meta, StoryObj } from "@storybook/react-vite";

/** Generic copy on purpose: real copy lives in each dialog's own stories. */
const meta = {
	title: "core/extensions/errorHandlers/client/components/ErrorDialog",
	component: ErrorDialog,
	decorators: [withDialog],
	parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ErrorDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const noop = () => {};

/** What an unhandled error really carries, not a domain message. */
const unhandledCause = () => makeCause("TypeError", "Cannot read properties of undefined (reading 'id')");

/** The default and most frequent kind: an error with no registered component, hence generic copy. */
export const Failure: Story = {
	name: "kind: failure",
	args: {
		error: makeError({
			message: t("app.error.command-failed.body"),
			title: t("app.error.something-went-wrong"),
			cause: unhandledCause(),
			props: { showCause: true },
		}),
		callout: "TypeError: Cannot read properties of undefined (reading 'id')",
		primaryButton: { text: t("refresh"), onClick: noop },
		secondaryButton: { text: t("cancel"), onClick: noop },
	},
};

export const UserAction: Story = {
	name: "kind: user-action",
	args: {
		kind: "user-action",
		title: "Действие нельзя выполнить",
		children: "Что мешает продолжить и что нужно сделать, чтобы это снять.",
		primaryButton: { text: "Исправить", onClick: noop },
		secondaryButton: { text: t("close"), onClick: noop },
	},
};

export const Notice: Story = {
	name: "kind: notice",
	args: {
		kind: "notice",
		title: "Состояние изменилось",
		children: "Что произошло. Решения от читателя не требуется.",
	},
};

/** The cause arrives as a string, not a stack, the way a network error passes it. */
export const DetailsFromContent: Story = {
	name: "failure — детали строкой",
	args: {
		error: makeError({
			message: t("app.error.command-failed.body"),
			title: t("app.error.something-went-wrong"),
			props: {},
		}),
		details: { content: JSON.stringify({ status: 500, error: "internal", path: "/api/..." }, null, 2) },
	},
};

/** Dialogs with links or markup pass their own body instead of the message. */
export const CustomBody: Story = {
	name: "failure — своё тело",
	args: {
		error: makeError({ message: "", title: t("app.error.something-went-wrong") }),
		children: (
			<div>
				Тело, собранное самим окном: обычный текст, а внутри —{" "}
				<a href="https://gram.ax" rel="noreferrer" target="_blank">
					ссылка
				</a>
				, которую в сообщение ошибки не положишь.
			</div>
		),
		details: false,
	},
};

/** Two buttons carry `confirm`, so a click opens a `ConfirmPopover` instead of acting. */
export const AllActions: Story = {
	name: "failure — все действия",
	args: {
		error: makeError({ message: "Окно предлагает несколько выходов из одного состояния." }),
		details: { cause: unhandledCause() },
		footerStart: {
			text: "Пропустить",
			onClick: noop,
			variant: "link",
			status: "warning",
			confirm: { title: "Пропустить?", description: "Состояние останется прежним." },
		},
		extraButtons: [{ text: "Сохранить копию", onClick: noop, startIcon: "download" }],
		primaryButton: {
			text: "Исправить",
			onClick: noop,
			confirm: { title: "Исправить?", description: "Действие необратимо." },
		},
	},
};

/** Enterprise hides the build version from a signed-out visitor. */
export const VersionHidden: Story = {
	name: "failure — версия скрыта (enterprise)",
	args: {
		error: makeError({
			message: t("app.error.command-failed.body"),
			title: t("app.error.something-went-wrong"),
			cause: unhandledCause(),
			props: { showCause: true },
		}),
	},
	decorators: [
		(Story) => (
			<PageDataContextService.Provider
				value={{ isLogged: false, conf: { enterprise: { gesUrl: "https://ges.example" } } } as PageDataContext}
			>
				<Story />
			</PageDataContextService.Provider>
		),
	],
};
