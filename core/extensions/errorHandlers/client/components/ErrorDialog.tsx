import type { IconCode } from "@components/Atoms/Icon/LucideIcon";
import {
	detailsRecord,
	ErrorDetails,
	type ErrorDetailsProps,
	hasStack,
} from "@ext/errorHandlers/client/components/ErrorDetails";
import describeError from "@ext/errorHandlers/client/logic/describeError";
import type DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type { ErrorDescription } from "@ext/errorHandlers/model/ErrorDescription";
import { isTemplateLink } from "@ext/errorHandlers/model/MessageTemplate";
import t from "@ext/localization/locale/translate";
import { translateTemplate } from "@ext/localization/locale/translateTemplate";
import SessionDiagnosticsAction from "@ext/loggers/diagnostics/components/SessionDiagnosticsAction";
import SessionDiagnosticsHint from "@ext/loggers/diagnostics/components/SessionDiagnosticsHint";
import { canRecordDiagnostics } from "@ext/loggers/diagnostics/logic/sessionDiagnostics";
import { Alert, AlertDescription } from "@ui-kit/Alert";
import { Button } from "@ui-kit/Button";
import { type ConfirmOptions, ConfirmPopover } from "@ui-kit/ConfirmPopover";
import { DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@ui-kit/Dialog";
import { FormFooter } from "@ui-kit/Form";
import { Icon } from "@ui-kit/Icon";
import { InlineCode } from "@ui-kit/InlineCode";
import { TextLink } from "@ui-kit/TextLink";
import type { ComponentProps, ReactNode } from "react";

/**
 * What the dialog asks of the reader: `user-action` — a decision only they can make,
 * `notice` — nothing to decide, `failure` — our fault (the default for an unknown code).
 */
export type ErrorDialogKind = "user-action" | "notice" | "failure";

const kindPresets = {
	"user-action": { icon: "circle-alert", className: "text-status-warning" },
	notice: { icon: "info", className: "text-status-info" },
	failure: { icon: "circle-x", className: "text-status-error" },
} as const satisfies Record<ErrorDialogKind, { icon: IconCode; className: string }>;

export interface ErrorDialogAction {
	text: string;
	/** `void` so async handlers and payload-returning api calls both fit. */
	onClick: () => void;
	variant?: ComponentProps<typeof Button>["variant"];
	status?: ComponentProps<typeof Button>["status"];
	startIcon?: ComponentProps<typeof Button>["startIcon"];
	/** For spinning a `loader-circle` while the action runs. */
	iconClassName?: string;
	disabled?: boolean;
	autoFocus?: boolean;
	/** Turns the button into a `ConfirmPopover` trigger; `onClick` fires on confirm. */
	confirm?: ConfirmOptions;
}

interface ErrorDialogCommonProps {
	error?: DefaultError;
	onCancelClick?: () => void;

	/** Overrides the icon the `kind` picked. The colour always follows the `kind`. */
	icon?: IconCode;

	/** Replaces the default body — the error message. Progress bars and prose with links go here. */
	children?: ReactNode;
	primaryButton?: ErrorDialogAction;
	secondaryButton?: ErrorDialogAction;
	/** Rendered before `secondaryButton`, in order. */
	extraButtons?: ErrorDialogAction[];
	/** Footer start, opposite the other buttons. */
	footerStart?: ErrorDialogAction;

	/** Off while a long action runs, so the dialog cannot be dismissed mid-flight. */
	showCloseButton?: boolean;
	size?: ComponentProps<typeof DialogContent>["size"];

	/** «Технические детали»; `false` drops the block. Never shown on a `notice`. */
	details?: ErrorDetailsProps | false;
}

type FailureProps = ErrorDialogCommonProps & {
	kind?: "failure";
	/** Falls back to the error's title, then to «Что-то пошло не так». */
	title?: ReactNode;
	/** The raw technical cause, in a neutral monospace block under the message. */
	callout?: ReactNode;
	/** Defaults to `SessionDiagnosticsHint`; opt out with `false`. */
	diagnosticsHint?: ReactNode;
	/** Defaults to `SessionDiagnosticsAction`; `null` drops it. */
	diagnosticsAction?: ReactNode;
};

/** `title` is required: a dialog that asks for something has to say what it is about. */
type UserActionProps = ErrorDialogCommonProps & { kind: "user-action"; title: ReactNode };
type NoticeProps = ErrorDialogCommonProps & { kind: "notice"; title: ReactNode };

export type ErrorDialogProps = FailureProps | UserActionProps | NoticeProps;

const isFailure = (props: ErrorDialogProps): props is FailureProps => (props.kind ?? "failure") === "failure";

const ActionButton = ({
	action,
	fallbackAutoFocus = false,
	fallbackVariant,
}: {
	action: ErrorDialogAction;
	fallbackVariant: ComponentProps<typeof Button>["variant"];
	fallbackAutoFocus?: boolean;
}) => {
	const button = (
		<Button
			autoFocus={action.autoFocus ?? fallbackAutoFocus}
			disabled={action.disabled}
			iconClassName={action.iconClassName}
			onClick={action.confirm ? undefined : action.onClick}
			startIcon={action.startIcon}
			status={action.status}
			variant={action.variant ?? fallbackVariant}
		>
			{action.text}
		</Button>
	);

	if (!action.confirm) return button;
	return (
		<ConfirmPopover {...action.confirm} onConfirm={action.onClick}>
			{button}
		</ConfirmPopover>
	);
};

/** Not `.article` typography: its 1.8 line height puts lines of one sentence further apart than paragraphs. */
const proseClassName = "text-primary-fg space-y-2 text-sm font-normal";

/** Splits string pieces on the locale's `\n` into paragraphs; elements of a template stay in place. */
export const Paragraphs = ({ nodes }: { nodes: ReactNode }) => {
	const paragraphs: ReactNode[][] = [[]];
	const push = (node: ReactNode) => paragraphs[paragraphs.length - 1].push(node);

	for (const node of Array.isArray(nodes) ? nodes : [nodes]) {
		if (typeof node !== "string" || !node.includes("\n")) {
			push(node);
			continue;
		}
		node.split("\n").forEach((part, index) => {
			if (index > 0) paragraphs.push([]);
			if (part) push(part);
		});
	}

	return (
		<>
			{paragraphs
				.filter((paragraph) => paragraph.length)
				.map((paragraph, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: positional by nature
					<p key={index}>{paragraph}</p>
				))}
		</>
	);
};

const ErrorMessage = ({ description }: { description: ErrorDescription }) => {
	const template = description.template;
	if (template) {
		const values = Object.fromEntries(
			Object.entries(template.values).map(([name, value]) => [
				name,
				isTemplateLink(value) ? (
					<TextLink href={value.href} key={value.text} rel="noreferrer" target="_blank">
						{value.text}
					</TextLink>
				) : (
					<InlineCode key={value}>{value}</InlineCode>
				),
			]),
		);
		return <Paragraphs nodes={translateTemplate(template.key, values)} />;
	}

	return <Paragraphs nodes={description.message} />;
};

/** The one dialog every error is shown through. Only `failure` has the diagnostics slots. */
export const ErrorDialog = (props: ErrorDialogProps) => {
	// Hiding the × alone leaves Escape and the overlay click closing the dialog mid-action.
	const locked = props.showCloseButton === false;
	const block = (event: Event) => locked && event.preventDefault();

	return (
		<DialogContent
			onEscapeKeyDown={block}
			onInteractOutside={block}
			showCloseButton={props.showCloseButton}
			size={props.size}
		>
			<ErrorDialogSections {...props} />
		</DialogContent>
	);
};

/** The dialog without its `DialogContent`, for an error boundary inside an already open dialog. */
export const ErrorDialogSections = (props: ErrorDialogProps) => {
	const { children, error, extraButtons, footerStart, icon, onCancelClick, primaryButton, secondaryButton, title } =
		props;

	const description = describeError(error);

	const kind = props.kind ?? description.kind ?? "failure";
	const preset = kindPresets[kind];
	const failure = isFailure(props) && kind === "failure" ? props : undefined;

	const showCause = description.showCause && !error?.props?.causeHidden && kind !== "notice";

	const primary: ErrorDialogAction = primaryButton ?? { text: t("close"), onClick: onCancelClick ?? (() => {}) };
	const secondaryActions = [...(extraButtons ?? []), ...(secondaryButton ? [secondaryButton] : [])];

	// A cause that crossed the api has no stack; the error's own stack is then the raise site.
	const cause = error?.cause as Error;
	const technicalCause = hasStack(cause) ? cause : error;

	// The installation's `hideErrorCause` is a veto over whatever the caller passed.
	const detailsProps =
		props.details === false || error?.props?.causeHidden
			? undefined
			: (props.details ?? (showCause ? { cause: technicalCause } : undefined));

	const message = children ?? (error && <ErrorMessage description={description} />);
	const diagnosticsAction =
		failure &&
		(failure.diagnosticsAction !== undefined
			? failure.diagnosticsAction
			: canRecordDiagnostics() && <SessionDiagnosticsAction />);
	const footerStartContent = footerStart || diagnosticsAction;
	const diagnosticsHint =
		failure &&
		(failure.diagnosticsHint ?? (
			<SessionDiagnosticsHint details={detailsProps ? detailsRecord(detailsProps) : undefined} />
		));

	return (
		<>
			{/* Keeps the absolutely positioned × clear of a two-line title; repeated at `lg` over `lg:px-6`. */}
			<DialogHeader
				className={`flex items-center gap-2 ${props.showCloseButton === false ? "" : "pr-11 lg:pr-11"}`}
			>
				<Icon className={`shrink-0 ${preset.className}`} icon={icon ?? preset.icon} size="xl" />
				<DialogTitle>{title ?? description.title ?? t("app.error.something-went-wrong")}</DialogTitle>
			</DialogHeader>
			<DialogBody>
				<div className="flex flex-col gap-3">
					{/* The description is what a screen reader announces with the title on open. */}
					{message && (
						<DialogDescription asChild className={proseClassName}>
							<div>{message}</div>
						</DialogDescription>
					)}
					{failure?.callout && (
						<Alert focus="high">
							<AlertDescription className="text-primary-fg text-xs p-0 m-0 text-left font-mono">
								{failure.callout}
							</AlertDescription>
						</Alert>
					)}
					{detailsProps && <ErrorDetails className="" {...detailsProps} />}
					{diagnosticsHint}
				</div>
			</DialogBody>
			<FormFooter
				leftContent={
					footerStartContent && (
						// Below `lg` the footer stacks with full-width buttons, so this one stretches too.
						<div className="flex w-full flex-col gap-3 lg:w-auto lg:flex-row lg:items-center lg:gap-2">
							{diagnosticsAction}
							{footerStart && <ActionButton action={footerStart} fallbackVariant="text" />}
						</div>
					)
				}
				primaryButton={<ActionButton action={primary} fallbackAutoFocus fallbackVariant="primary" />}
				secondaryButton={secondaryActions.map((action) => (
					<ActionButton action={action} fallbackVariant="outline" key={action.text} />
				))}
			/>
		</>
	);
};

export default ErrorDialog;
