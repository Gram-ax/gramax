import SubscriberSelect from "@ext/enterprise/notifications/subscriptions/SubscriberSelect";
import { settingsRowClassName } from "@ext/settings/components/shared";
import { type ComponentProps, type ReactNode, useId } from "react";

type RecipientSelect = Omit<ComponentProps<typeof SubscriberSelect>, "kind" | "disabled" | "invalid">;

interface RecipientFieldsProps {
	title: string;
	groups?: RecipientSelect;
	users: RecipientSelect;
	disabled?: boolean;
	error?: string;
	showDividers?: boolean;
	children?: ReactNode;
}

export default function RecipientFields({
	title,
	groups,
	users,
	disabled = false,
	error,
	showDividers = true,
	children,
}: RecipientFieldsProps) {
	const rowClassName = showDividers ? settingsRowClassName : "py-3";
	const errorId = useId();
	return (
		<fieldset
			aria-describedby={error ? errorId : undefined}
			aria-label={title}
			className="flex min-w-0 flex-col border-0 p-0"
		>
			{error && (
				<p className="text-xs text-status-error" id={errorId} role="alert">
					{error}
				</p>
			)}
			<div>
				{groups && (
					<div className={rowClassName}>
						<SubscriberSelect {...groups} disabled={disabled} invalid={!!error} kind="group" />
					</div>
				)}
				<div className={rowClassName}>
					<SubscriberSelect {...users} disabled={disabled} invalid={!!error} kind="user" />
				</div>
			</div>
			{children && <div className="mt-3">{children}</div>}
		</fieldset>
	);
}
