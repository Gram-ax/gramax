import type {
	ClientAccess,
	ResourcesSettings,
} from "@ext/enterprise/components/admin/settings/resources/types/ResourcesComponent";
import EnterpriseService, { type ShareNotification } from "@ext/enterprise/EnterpriseService";
import { GesCloudApi, type GesCloudInviteWorkspaceRole } from "@ext/enterprise-cloud/GesCloudApi";
import { normalizeEmail } from "./normalizeEmail";
import { addEditorSeats } from "./shareDraftAccess";

export type CloudInvitation = { email: string; workspaceRole: GesCloudInviteWorkspaceRole };

export type SaveAccess = (
	access: ClientAccess,
	promoteToEditors?: string[],
	invitations?: CloudInvitation[],
	shareNotification?: ShareNotification,
	isInvitation?: boolean,
) => Promise<void>;

/** `accessSaved`: an earlier invitation already saved the catalog access without the people in `notInvited`. */
export class CloudInvitationError extends Error {
	constructor(
		readonly notInvited: string[],
		readonly accessSaved: boolean,
		options: { cause: unknown },
	) {
		super(`Could not invite ${notInvited[0]}`, options);
	}
}

// An invitation writes the whole catalog access with it, so each one carries everyone invited before it.
const inviteToCloudCatalog = async (api: GesCloudApi, resource: ResourcesSettings, invitations: CloudInvitation[]) => {
	const pending = new Set(invitations.map(({ email }) => normalizeEmail(email)));
	for (const [index, invitation] of invitations.entries()) {
		pending.delete(normalizeEmail(invitation.email));
		const access = {
			...resource.access,
			users: resource.access.users.filter((user) => !pending.has(normalizeEmail(user.value))),
		};
		try {
			await api.inviteMember({
				...invitation,
				membershipRole: "member",
				aiAgentAccess: false,
				resources: [{ ...resource, access }],
			});
		} catch (error) {
			const notInvited = invitations.slice(index).map(({ email }) => email);
			throw new CloudInvitationError(notInvited, index > 0, { cause: error });
		}
	}
};

export const saveResourceAccess = async ({
	resource,
	promotions,
	invitations,
	shareNotification,
	editorSeats,
	isCloud,
	cloudUrl,
	gesUrl,
	token,
}: {
	resource: ResourcesSettings;
	promotions: string[];
	invitations: CloudInvitation[];
	shareNotification?: ShareNotification;
	editorSeats: { count: number; editors: string[] } | null;
	isCloud: boolean;
	cloudUrl: string;
	gesUrl?: string;
	token?: string;
}) => {
	if (isCloud) {
		if (promotions.length) throw new Error("A GES Cloud catalog role cannot change the organization role");
		const api = new GesCloudApi(cloudUrl);
		if (invitations.length) return inviteToCloudCatalog(api, resource, invitations);
		return api.saveGitResource(resource);
	}
	if (invitations.length) throw new Error("GES has no invitations");
	if (!gesUrl || !token) throw new Error("The Enterprise connection is unavailable");
	const editors = promotions.length && editorSeats ? addEditorSeats(editorSeats, promotions) : undefined;
	return new EnterpriseService(gesUrl).saveAccess(token, {
		editors,
		shareNotification,
		resources: { upserts: [resource], deletes: [] },
		groups: { upserts: [], renames: [], deletes: [], archives: [] },
		users: { deletes: [] },
	});
};
