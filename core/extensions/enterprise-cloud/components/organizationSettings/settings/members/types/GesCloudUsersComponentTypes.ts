import type { AccessChange as SharedAccessChange } from "@ext/enterprise/components/admin/settings/members/model/AccessChange";
import type { GesCloudInviteMembershipRole, GesCloudInviteWorkspaceRole } from "@ext/enterprise-cloud/GesCloudApi";

export type GesCloudUsersSettings = {
	count: number;
	users: string[] | null;
};

export type MemberTarget = { type: "user"; email: string } | { type: "invite"; id: string };

export type GesCloudMember = {
	id?: string;
	email: string;
	name?: string;
	type: "user" | "invite";
	isOwner?: boolean;
	isAdmin?: boolean;
	aiAgentAccess: boolean;
};

export type UserAccessChange = Extract<SharedAccessChange, { kind: "setUserAccess" | "removeUserAccess" }>;

export type AccessChange =
	| { kind: "setMemberRoles"; role?: "reader" | "editor"; setAdmin?: boolean }
	| { kind: "setAiAgentAccess"; aiAgentAccess: boolean }
	| UserAccessChange;

export type InviteMemberPayload = {
	email: string;
	workspaceRole: GesCloudInviteWorkspaceRole;
	membershipRole: GesCloudInviteMembershipRole;
	aiAgentAccess: boolean;
	accessChanges: UserAccessChange[];
};
