// biome-ignore lint/style/noRestrictedImports: legacy styled component, migrate to Tailwind later
import styled from "@emotion/styled";
import t from "@ext/localization/locale/translate";
import { Alert, AlertDescription } from "@ui-kit/Alert";
import { Button } from "@ui-kit/Button";
import {
	Dialog,
	DialogBody,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@ui-kit/Dialog";
import type { ComponentProps, ReactNode } from "react";

export type ErrorDetailsDialogProps = {
	error: Error;
	trigger: ReactNode;
};

export const ErrorDetailsDialog = ({ error, trigger }: ErrorDetailsDialogProps) => {
	return (
		<Dialog>
			<DialogTrigger asChild>{trigger}</DialogTrigger>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{t("technical-details")}</DialogTitle>
					<DialogDescription />
				</DialogHeader>
				<DialogBody>
					<Alert className="p-0" focus="high">
						<AlertDescription className="max-h-96 overflow-auto whitespace-pre-wrap px-4 py-3 font-mono text-xs leading-relaxed">
							{error?.message || "no message"}
						</AlertDescription>
					</Alert>
				</DialogBody>
				<DialogFooter className="flex justify-end">
					<DialogClose asChild>
						<Button>{t("close")}</Button>
					</DialogClose>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
};

const InlineLinkButton = styled.button`
	display: inline;
	padding: 0;
	border: none;
	background: none;
	font: inherit;
	color: inherit;
	text-decoration: underline;
	cursor: pointer;
`;

export type TechnicalDetailsProps = ComponentProps<typeof InlineLinkButton> & {
	error: Error;
};

export const TechnicalDetails = ({ children, error, className, ...props }: TechnicalDetailsProps) => {
	return (
		<ErrorDetailsDialog
			error={error}
			trigger={
				<InlineLinkButton className={`text-muted hover:text-primary-fg ${className ?? ""}`} {...props}>
					{children}
				</InlineLinkButton>
			}
		/>
	);
};

const SingleLineErrorButton = styled.button`
	display: block;
	max-width: 100%;
	padding: 0;
	border: none;
	background: none;
	/* 14px against the dialog's 16px message. */
	font-size: 0.875em;
	text-align: left;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	text-decoration: underline;
	cursor: pointer;
`;

export type ErrorLineProps = {
	error: Error;
	className?: string;
};

export const ErrorLine = ({ error, className }: ErrorLineProps) => {
	if (!error?.message) return null;

	return (
		<ErrorDetailsDialog
			error={error}
			trigger={
				<SingleLineErrorButton className={`text-status-error ${className ?? ""}`} title={error.message}>
					{error.message}
				</SingleLineErrorButton>
			}
		/>
	);
};
