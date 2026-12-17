import { useSettingsWriteLock } from "@ext/enterprise/components/admin/contexts/ConfigStorageStatusContext";
import { useAdminHeader } from "@ext/enterprise/components/admin/hooks/useAdminHeader";
import type { AlertMessageState } from "@ext/enterprise/components/admin/hooks/useAlertMessage";
import { Button } from "@ext/enterprise/components/admin/ui-kit/Button";
import { Spinner } from "@ext/enterprise/components/admin/ui-kit/Spinner";
import { WithTooltip } from "@ext/enterprise/components/admin/ui-kit/WithTooltip";
import { Page } from "@ext/enterprise/types/Page";
import { getAdminPageTitle } from "@ext/enterprise/utils/getAdminPageTitle";
import t from "@ext/localization/locale/translate";
import { SwitchField } from "@ui-kit/Switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";

interface QuizPageHeaderProps {
	alert: AlertMessageState;
	isHealthy: boolean | undefined;
	isRefreshing: boolean;
	isContentUnavailable: boolean;
	enabled: boolean;
	isSaving: boolean;
	onToggle: (enabled: boolean) => void;
}

export const QuizPageHeader = ({
	alert,
	isHealthy,
	isRefreshing,
	isContentUnavailable,
	enabled,
	isSaving,
	onToggle,
}: QuizPageHeaderProps) => {
	const { locked, hint } = useSettingsWriteLock();

	useAdminHeader({
		alert,
		title: (
			<>
				{getAdminPageTitle(Page.QUIZ)} <Spinner show={isRefreshing} size="small" />
				{isHealthy === false && (
					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								className="p-0 h-auto"
								size="sm"
								startIcon="circle-alert"
								status="error"
								variant="text"
							/>
						</TooltipTrigger>
						<TooltipContent className="font-sans font-normal">
							{t("enterprise.admin.errors.database-unavailable")}
						</TooltipContent>
					</Tooltip>
				)}
			</>
		),
		actions: isContentUnavailable ? undefined : (
			<WithTooltip tooltip={hint}>
				<SwitchField
					alignment="right"
					checked={enabled}
					className="gap-2"
					disabled={isSaving || isHealthy === false || locked}
					label={
						enabled
							? t("enterprise.admin.module-switch.enabled")
							: t("enterprise.admin.module-switch.disabled")
					}
					onCheckedChange={onToggle}
				/>
			</WithTooltip>
		),
	});

	return null;
};
