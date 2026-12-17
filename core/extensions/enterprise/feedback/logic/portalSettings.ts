import type { ModuleOptions } from "@ext/enterprise/types/UserSettings";

export const hasPortalSettings = (enterprise?: { gesUrl?: string; modules?: ModuleOptions }): boolean =>
	!!enterprise?.gesUrl && !!enterprise.modules?.feedback;
