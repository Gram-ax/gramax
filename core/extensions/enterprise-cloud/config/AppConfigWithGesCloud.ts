import type { EnterpriseCloudConfig } from "@app/config/AppConfig";
import type { GesCloudUserWithPermissions } from "@ext/enterprise-cloud/GesCloudApi";

export interface AppConfigWithGesCloud {
	cloud: EnterpriseCloudConfig;
	/** The user as Gramax Cloud last described them. */
	cloudUser?: GesCloudUserWithPermissions;
}
