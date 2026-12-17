import { Button } from "@ext/enterprise/components/admin/ui-kit/Button";
import t from "@ext/localization/locale/translate";
import { Counter } from "@ui-kit/Counter";
import { Icon } from "@ui-kit/Icon";
import { type ButtonHTMLAttributes, forwardRef } from "react";

interface DeleteSelectedButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
	count: number;
	label?: string;
	icon?: string;
	loading?: boolean;
}

export const DeleteSelectedButton = forwardRef<HTMLButtonElement, DeleteSelectedButtonProps>((props, ref) => {
	const { count, label = t("delete"), icon = "trash", loading = false, disabled, ...rest } = props;
	if (count === 0) return null;

	return (
		<Button
			{...rest}
			aria-busy={loading || undefined}
			className="group hover:!bg-status-error/10 focus:!bg-status-error/10 hover:text-status-error-fg focus:text-status-error-fg hover:!border-status-error-primary-border focus:!border-status-error-primary-border"
			disabled={disabled || loading}
			ref={ref}
			startIcon={loading ? undefined : icon}
			type="button"
			variant="outline"
		>
			{loading && <Icon aria-hidden className="size-3.5 shrink-0 animate-spin" icon="loader-circle" />}
			{label}
			<Counter
				className="group-hover:text-status-error-fg group-focus:text-status-error-fg tabular-nums p-0 min-w-0"
				variant="text"
			>
				{count}
			</Counter>
		</Button>
	);
});
