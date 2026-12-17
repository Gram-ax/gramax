import t from "@ext/localization/locale/translate";
import { SettingsEmptyState } from "@ext/settings/components/shared";

const SERVICES = {
	styleguide: { icon: "server-off", key: "settings-empty.styleguide-unavailable" },
	tokens: { icon: "server-off", key: "settings-empty.tokens-unavailable" },
	database: { icon: "database", key: "settings-empty.database-unavailable" },
} as const;

type ServiceUnavailableStateProps = { service: keyof typeof SERVICES; onRetry: () => void };

export const ServiceUnavailableState = ({ service, onRetry }: ServiceUnavailableStateProps) => {
	const { icon, key } = SERVICES[service];

	return (
		<SettingsEmptyState
			action={{ label: t("settings-empty.retry"), onClick: onRetry, icon: "rotate-ccw" }}
			description={t(`${key}.description`)}
			icon={icon}
			title={t(`${key}.title`)}
		/>
	);
};
