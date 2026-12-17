import type { ComponentHealth, ComponentStatus } from "@ext/enterprise/types/SystemStatus";
import t from "@ext/localization/locale/translate";
import { Icon } from "@ui-kit/Icon";
import { TableCell, TableRow } from "@ui-kit/Table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { ComponentCheckedAt } from "./ComponentCheckedAt";

const statusIcons: Record<ComponentStatus, string> = {
	healthy: "circle-check",
	degraded: "circle-alert",
	unhealthy: "circle-alert",
	disabled: "circle-minus",
	initializing: "loader-circle",
	stale: "clock",
	unknown: "circle-help",
};

export const ComponentStatusRow = ({ component }: { component: ComponentHealth }) => {
	const name = t(`enterprise.admin.about.components.${component.id}.name`);
	const color =
		component.status === "healthy"
			? "text-status-success-fg"
			: component.status === "unhealthy"
				? "text-status-error-fg"
				: component.status === "degraded"
					? "text-status-warning-fg"
					: "text-muted";
	return (
		<TableRow className="[&>*]:border-b [&>*]:border-secondary-border">
			<TableCell className="w-1/2 text-primary-fg">
				<div className="flex items-center gap-1">
					<span>{name}</span>
					<Tooltip showOnTouch>
						<TooltipTrigger asChild>
							<span
								aria-label={t("enterprise.admin.about.description", { name })}
								className="inline-flex shrink-0 rounded-sm text-muted"
								role="img"
								// biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need access to the tooltip; the icon performs no action.
								tabIndex={0}
							>
								<Icon aria-hidden="true" icon="circle-help" size="md" />
							</span>
						</TooltipTrigger>
						<TooltipContent className="max-w-xs">
							{t(`enterprise.admin.about.components.${component.id}.hint`)}
						</TooltipContent>
					</Tooltip>
				</div>
			</TableCell>
			<TableCell>
				<div className="flex items-center gap-2 text-primary-fg">
					<Icon aria-hidden="true" className={color} icon={statusIcons[component.status]} size="md" />
					{t(
						component.id === "smtp" && component.status === "unhealthy" && component.issue
							? `enterprise.admin.mail.issues.${component.issue}.title`
							: `enterprise.admin.about.statuses.${component.status}`,
					)}
				</div>
				<div className="mt-1 text-xs text-muted sm:hidden">
					<ComponentCheckedAt component={component} />
				</div>
			</TableCell>
			<TableCell className="hidden text-right text-muted sm:table-cell">
				<ComponentCheckedAt component={component} />
			</TableCell>
		</TableRow>
	);
};
