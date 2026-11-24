import type { ServicesConfig } from "@app/config/AppConfig";
import type { EnterpriseWorkspaceConfig } from "@ext/enterprise/types/UserSettings";
import type { WorkspaceConfig } from "@ext/workspace/WorkspaceConfig";

type StoredSettings = NonNullable<WorkspaceConfig["settings"]>;
type ServiceKey = "git-proxy" | "auth" | "diagram-renderer" | "web-editor";
type GesServices = Pick<EnterpriseWorkspaceConfig, "services" | "webEditorUrl">;

const GES_SERVICES: [ServiceKey, keyof ServicesConfig][] = [
	["git-proxy", "gitProxy"],
	["auth", "auth"],
	["diagram-renderer", "diagramRenderer"],
];

/**
 * GES states every service on every sync, so only an address it changed since `previous` replaces the user's own one.
 * A service GES leaves without an address falls back to the app level; an empty Git Proxy stays off via `services`.
 */
const applyWorkspaceServiceSettings = (
	current: StoredSettings | undefined,
	previous: GesServices,
	config: GesServices,
): StoredSettings => {
	const services: Partial<Record<ServiceKey, { endpoint?: string }>> = { ...current?.services };
	const takeChange = (key: ServiceKey, previousUrl: string | null | undefined, url: string | null | undefined) => {
		if (url === undefined || url === (previousUrl ?? null)) return;
		if (url) services[key] = { endpoint: url };
		else delete services[key];
	};

	for (const [key, legacyKey] of GES_SERVICES) {
		takeChange(key, previous.services?.[legacyKey]?.url, config.services?.[legacyKey]?.url);
	}
	takeChange("web-editor", previous.webEditorUrl, config.webEditorUrl);

	return { ...current, services };
};

export default applyWorkspaceServiceSettings;
