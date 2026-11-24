import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type User from "@ext/security/logic/User/User";
import {
	isReadOnlyBranchByPermissions,
	isReadOnlyCatalogByPermissions,
} from "../../../enterpriseCommon/logic/Catalog/IsCatalogReadonly";
import { addEvent, Level } from "../../../loggers/opentelemetry";
import type { GesCloudUser } from "../User/GesCloudUser";

const isReadOnlyCatalogGesCloud = (user: User, catalog: ReadonlyCatalog) => {
	const { permissions } = (user as GesCloudUser).getCatalogSettings();
	return isReadOnlyCatalogByPermissions(catalog, permissions);
};

const isReadOnlyBranchGesCloud = (user: User, catalog: ReadonlyCatalog) => {
	const { permissions, props } = (user as GesCloudUser).getCatalogSettings();
	return isReadOnlyBranchByPermissions(catalog, permissions, props);
};

export const isReadOnlyGesCloud = async (user: User, catalog: ReadonlyCatalog) => {
	if (user.type !== "ges-cloud") {
		addEvent("ges-cloud-catalog-invalid-user-type", Level.Important, { userType: user.type });
		return true;
	}

	const [readOnly, readOnlyBranch] = await Promise.all([
		isReadOnlyCatalogGesCloud(user, catalog),
		isReadOnlyBranchGesCloud(user, catalog),
	]);

	return readOnly || readOnlyBranch;
};
