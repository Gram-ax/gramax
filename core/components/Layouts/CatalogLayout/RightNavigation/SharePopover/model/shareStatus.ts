import type { ClientAccess } from "@ext/enterprise/components/admin/settings/resources/types/ResourcesComponent";
import { normalizeEmail } from "./normalizeEmail";

export type ShareStatus = "reader" | "unpublished" | "web" | "restricted" | "closed" | "loading" | "unknown";

export const hasOtherCatalogAccess = (access: ClientAccess, email?: string): boolean => {
	const currentEmail = email && normalizeEmail(email);
	return (
		[...(access.users ?? []), ...(access.externalUsers ?? [])].some(
			(user) => !user.disabled && (!currentEmail || normalizeEmail(user.value) !== currentEmail),
		) || [...(access.groups ?? []), ...(access.ssoGroups ?? [])].some((group) => !group.disabled)
	);
};

export const getShareStatus = ({
	isReadOnly,
	isReader,
	isUnpublished,
	isOpenSource,
	canLoadAccess,
	accessError,
	hasOtherAccess,
}: {
	isReadOnly: boolean;
	isReader: boolean;
	isUnpublished: boolean;
	isOpenSource: boolean;
	canLoadAccess: boolean;
	accessError: boolean;
	hasOtherAccess: boolean | undefined;
}): ShareStatus => {
	if (isReadOnly) return "reader";
	// GES grants no rights on a catalog it does not know yet, so a new local catalog reads as a reader's.
	if (isUnpublished) return "unpublished";
	if (isReader) return "reader";
	if (isOpenSource) return "restricted";
	if (!canLoadAccess) return "reader";
	if (accessError) return "unknown";
	if (hasOtherAccess === undefined) return "loading";
	return hasOtherAccess ? "restricted" : "closed";
};
