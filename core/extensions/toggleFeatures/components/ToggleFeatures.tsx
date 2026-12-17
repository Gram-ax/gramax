import isMobileService from "@core-ui/ContextServices/isMobileService";
import { useUiLanguage } from "@core-ui/ContextServices/Language";
import { usePlatform } from "@core-ui/hooks/usePlatform";
// biome-ignore lint/style/noRestrictedImports: it's ok
import styled from "@emotion/styled";
import t from "@ext/localization/locale/translate";
import { SettingsRow, settingsLabelClassName } from "@ext/settings/components/shared";
import { type Feature, getFeatureList, setFeature } from "@ext/toggleFeatures/features";
import { useVisibleFeatures } from "@ext/toggleFeatures/logic/useVisibleFeatures";
import { Badge } from "@ui-kit/Badge";
import { Button } from "@ui-kit/Button";
import { Divider } from "@ui-kit/Divider";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { Switch } from "@ui-kit/Switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { useCallback, useRef, useState } from "react";

const StyledPopoverContent = styled(PopoverContent)`
	width: 100%;
	font-size: 0.875rem;
	line-height: 1.25rem;
	min-width: 20rem;
`;

const STATUS_BADGES: Record<
	NonNullable<Feature["status"]>,
	{ label: string; status?: "error" | "warning" | "info" }
> = {
	"in-dev": { label: "In Dev", status: "error" },
	experimental: { label: "Experimental", status: "warning" },
	unstable: { label: "Unstable", status: "info" },
	beta: { label: "Beta" },
};

const FeatureStatusBadge = ({ status }: { status: NonNullable<Feature["status"]> }) => (
	<Tooltip>
		<TooltipTrigger tabIndex={-1}>
			<Badge focus="low" size="sm" status={STATUS_BADGES[status].status}>
				{STATUS_BADGES[status].label}
			</Badge>
		</TooltipTrigger>
		<TooltipContent>{t(`experimental-features.status.${status}`)}</TooltipContent>
	</Tooltip>
);

const FeatureItem = ({ feature, disabled }: { feature: Feature; disabled: boolean }) => {
	const [enabled, setEnabled] = useState(feature.isEnabled);
	const language = useUiLanguage();
	const title = language === "ru" ? feature.title.ru : feature.title.en;
	const desc = language === "ru" ? feature.desc?.ru : feature.desc?.en;
	const url = language === "ru" ? feature.url?.ru : feature.url?.en;

	const onCheckedChange = useCallback(
		(checked: boolean) => {
			setEnabled(checked);
			setFeature(feature.name, checked);
		},
		[feature.name],
	);

	return (
		<SettingsRow
			control={<Switch checked={enabled} disabled={disabled} onCheckedChange={onCheckedChange} size="sm" />}
			description={
				desc && (
					<>
						{desc}.{" "}
						{url && (
							<a className="underline" href={url} rel="noreferrer" target="_blank">
								{t("read-more")}
							</a>
						)}
					</>
				)
			}
			label={
				<span className="flex items-center gap-2">
					<span className={settingsLabelClassName}>{title}</span>
					{feature.status && <FeatureStatusBadge status={feature.status} />}
				</span>
			}
			layout="inline"
			settingId={`feature.${feature.name}`}
		/>
	);
};

export const FeatureList = () => {
	const { isDocportal, isStatic } = usePlatform();
	const features = useVisibleFeatures();

	if (features.length === 0) return null;

	return (
		<div className="flex flex-col">
			{features.map((feature) => (
				<FeatureItem disabled={isDocportal || isStatic} feature={feature} key={feature.name} />
			))}
		</div>
	);
};

const ToggleFeatures = () => {
	const isMobile = isMobileService.value;
	const initial = useRef<Record<string, boolean>>();

	// biome-ignore lint/correctness/useExhaustiveDependencies: it's ok
	const onOpenChange = useCallback(
		(open: boolean) => {
			if (open) {
				initial.current = {};
				getFeatureList().forEach((feature) => {
					initial.current[feature.name] = feature.isEnabled;
				});
				return;
			}

			const hasChanges = getFeatureList().some((feature) => initial.current[feature.name] !== feature.isEnabled);
			if (hasChanges) location.reload();
		},
		[initial],
	);

	return (
		<Popover modal onOpenChange={onOpenChange}>
			<PopoverTrigger asChild>
				<Button className="h-auto px-0 whitespace-nowrap" endIcon="chevron-down" size="lg" variant="text">
					{t("experimental-features.label")}
				</Button>
			</PopoverTrigger>
			<StyledPopoverContent align={isMobile ? "center" : "start"} avoidCollisions side="bottom">
				<div className="flex items-center justify-between" style={{ paddingBottom: "0.75rem" }}>
					<h4 className="font-medium leading-none">{t("experimental-features.label")}</h4>
				</div>
				<Divider />
				<FeatureList />
			</StyledPopoverContent>
		</Popover>
	);
};

export default ToggleFeatures;
