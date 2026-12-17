import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { Button, IconButton } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";
import { HOME_STATUS_ICONS, type HomeStatus } from "./homeStatus";

interface HomeStatusNotificationProps {
	status: HomeStatus;
	onClose: () => void;
}

export const HomeStatusNotification = ({ status, onClose }: HomeStatusNotificationProps) => {
	const { kind, title, text, hint, retry } = status;
	const { icon, className, iconClassName } = HOME_STATUS_ICONS[kind];
	const hasDetails = Boolean(text || hint);

	return (
		<div
			aria-busy={kind === "loading"}
			className="@container grid min-h-[3.25rem] grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 rounded-lg border border-primary-border bg-secondary-bg p-2 pl-3 text-sm text-primary-fg shadow-soft-md"
			data-kind={kind}
			role="status"
		>
			<Icon aria-hidden="true" className={cn("mt-2 shrink-0", className, iconClassName)} icon={icon} size="md" />
			<div className="min-w-0 py-2 font-medium leading-5 [overflow-wrap:anywhere]">{title}</div>
			<div className={cn("flex items-start gap-1", !hasDetails && "@max-[22rem]:contents")}>
				{retry && !hasDetails && (
					<Button
						className="shrink-0 px-2 @max-[22rem]:col-span-2 @max-[22rem]:col-start-2 @max-[22rem]:row-start-2 @max-[22rem]:justify-self-start @max-[22rem]:px-0"
						onClick={retry.run}
						type="button"
						variant="link"
					>
						{retry.label}
					</Button>
				)}
				<IconButton
					aria-label={t("close")}
					className="shrink-0 text-muted @max-[22rem]:col-start-3 @max-[22rem]:row-start-1"
					icon="x"
					onClick={onClose}
					type="button"
					variant="ghost"
				/>
			</div>
			{hasDetails && (
				<div className="col-span-2 col-start-2 min-w-0 space-y-2 pb-2 text-muted leading-5 [overflow-wrap:anywhere]">
					{text && <p>{text}</p>}
					{hint && <p>{hint}</p>}
					{retry && (
						<Button className="px-0" onClick={retry.run} type="button" variant="link">
							{retry.label}
						</Button>
					)}
				</div>
			)}
		</div>
	);
};
