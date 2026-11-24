import { RepositoryPermissionModal } from "@ext/enterprise/components/RepositoryPermission/RepositoryPermissionModal";
import { GesCloudWsSettingsProvider } from "@ext/enterprise-cloud/components/organizationSettings/contexts/GesCloudWsSettingsProvider";
import type { ComponentProps } from "react";

type GesCloudRepositoryPermissionProps = Omit<
	ComponentProps<typeof RepositoryPermissionModal>,
	"showEnterpriseElements"
>;

const GesCloudRepositoryPermission = (props: GesCloudRepositoryPermissionProps) => (
	<GesCloudWsSettingsProvider>
		<RepositoryPermissionModal {...props} showEnterpriseElements={false} />
	</GesCloudWsSettingsProvider>
);

export default GesCloudRepositoryPermission;
