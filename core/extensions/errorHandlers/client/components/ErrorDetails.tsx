import canShowVersion from "@core/utils/canShowVersion";
import getAppVersion from "@core/utils/getAppVersion";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { Alert, AlertDescription } from "@ui-kit/Alert";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@ui-kit/Collapsible";
import { CopyButton } from "@ui-kit/CopyButton";
import { Icon } from "@ui-kit/Icon";
import { useState } from "react";

export interface ErrorDetailsProps {
	cause?: Error;
	/** Shown instead of the stack — the network error puts the server response here. */
	content?: string;
	/** Replaces the default vertical margin — `InlineError` needs the block placed in a grid column. */
	className?: string;
	/** Where the toggle sits in its row — a centered page puts it under its text. */
	triggerRowClassName?: string;
}

/** The server sends a missing stack as the literal string "null". */
export const hasStack = (cause?: Error) => Boolean(cause?.stack) && cause.stack !== "null";

/** Same prefix as `MainMiddleware` writes, so a backend record is not stamped twice. */
const versionLine = (): string | undefined => {
	const data = PageDataContextService.value;
	const conf = data?.conf;
	if (!conf || !canShowVersion(conf.enterprise?.gesUrl, data.isLogged)) return undefined;
	return `Version: ${getAppVersion(conf.version, conf.isRelease)}`;
};

export const withVersion = (record: string): string => {
	const line = versionLine();
	if (!line || record.includes(line)) return record;
	return `${line}\n${record}`;
};

/**
 * The stack, headed by `Fn:`/`Message:` only where it does not already carry them —
 * e.g. `httpCause` names the request while the stack starts with `Error: 403 Forbidden`.
 * A cause without a stack (one that crossed the api without it) is the heading alone.
 */
const format = (cause: Error) => {
	const stack = hasStack(cause) ? cause.stack : "";
	const carriesMessage = stack.includes(cause.message) || /^Message: /m.test(stack);
	const head = [
		cause.name && cause.name !== "Error" && `Fn: ${cause.name}`,
		cause.message && !carriesMessage && `Message: ${cause.message}`,
	]
		.filter(Boolean)
		.join("\n");
	if (!head || !stack) return head || stack;

	// libgit2 appends the call arguments to its message, so only its first part tops the stack.
	const repeatsStack = cause.name && cause.message && stack.startsWith(`${cause.name}: ${cause.message}`);
	return repeatsStack ? stack : `${head}\n\n${stack}`;
};

/** The record the block shows and copies — also what a prefilled bug report carries. */
export const detailsRecord = ({ cause, content }: Pick<ErrorDetailsProps, "cause" | "content">): string | undefined => {
	const record = cause && format(cause);
	return content ?? (record ? withVersion(record) : undefined);
};

export const ErrorDetails = ({ cause, className = "my-2", content, triggerRowClassName }: ErrorDetailsProps) => {
	const [open, setOpen] = useState(false);
	const body = detailsRecord({ cause, content });
	if (!body) return null;

	return (
		<Collapsible className={className} onOpenChange={setOpen} open={open}>
			<div className={cn("flex items-center gap-1", triggerRowClassName)}>
				<CollapsibleTrigger className="text-muted hover:text-primary-fg flex items-center gap-1 text-sm transition-colors">
					<Icon
						className={open ? "rotate-90 transition-transform" : "transition-transform"}
						icon="chevron-right"
					/>
					{t("technical-details")}
				</CollapsibleTrigger>
			</div>
			<CollapsibleContent>
				{/* The copy button is pinned to the frame, so it stays put while the record scrolls. */}
				<Alert className="relative mt-3 min-w-0 p-0 overflow-hidden" focus="high">
					<CopyButton className="text-muted hover:text-primary-fg absolute right-1 top-1 z-10" text={body} />
					{/* No wrapping: a frame's path:line:col is one token. `min-w-0` lets the grid item scroll;
					    `mr-9` keeps the button's gutter outside the scrolling element. */}
					<AlertDescription className="max-h-96 min-w-0 overflow-auto whitespace-pre px-4 mx-1 py-3 font-mono text-xs leading-relaxed text-primary">
						{body}
					</AlertDescription>
				</Alert>
			</CollapsibleContent>
		</Collapsible>
	);
};

export default ErrorDetails;
