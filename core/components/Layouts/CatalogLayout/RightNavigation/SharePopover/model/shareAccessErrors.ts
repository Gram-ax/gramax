import { toGesErrorCode } from "@ext/enterprise/errors/GesError";
import { getInviteErrorMessage } from "@ext/enterprise-cloud/components/organizationSettings/settings/components/inviteMemberErrors";
import { InviteMemberError } from "@ext/enterprise-cloud/GesCloudApi";
import t from "@ext/localization/locale/translate";
import { toast } from "@ui-kit/Toast";
import { CloudInvitationError } from "./shareAccessSave";

const failureReason = (error: unknown): string => {
	if (error instanceof InviteMemberError) return getInviteErrorMessage(error.reason);
	const code = toGesErrorCode(error);
	if (code === "offline" || !navigator.onLine) return t("catalog.share.share-toggle.access.save-error-description");
	if (code === "unauthorized" || code === "not-found")
		return t("catalog.share.share-toggle.access.save-error-no-rights");
	if (code === "catalog-access-conflict") return t("catalog.share.share-toggle.access.save-error-conflict");
	if (code === "workspace-editor-required") return t("catalog.share.share-toggle.access.save-error-editor-required");
	return t("catalog.share.share-toggle.access.save-error-try-later");
};

/** After a later invitation fails, the people invited before it keep their access: only the rest are named. */
export const accessSaveError = (error: unknown): { title: string; description: string } => {
	if (!(error instanceof CloudInvitationError))
		return { title: t("catalog.share.share-toggle.access.save-error"), description: failureReason(error) };
	const description = failureReason(error.cause);
	if (!error.accessSaved) return { title: t("catalog.share.share-toggle.access.save-error"), description };
	const title = t("catalog.share.share-toggle.access.not-invited", { emails: error.notInvited.join(", ") });
	return { title, description };
};

export const showAccessSaveError = (error?: unknown) => {
	const { title, description } = accessSaveError(error);
	toast(title, { description, icon: "triangle-alert", status: "error" });
};
