import type { GroupsSettings } from "@ext/enterprise/components/admin/settings/groups/types/GroupsComponentTypes";
import type { GuestsSettings } from "@ext/enterprise/components/admin/settings/guests/types/GuestsComponent";
import type { ResourcesSettings } from "@ext/enterprise/components/admin/settings/resources/types/ResourcesComponent";
import EnterpriseService from "@ext/enterprise/EnterpriseService";
import { getResourceConfig, type ResourceAccessConfig } from "@ext/enterprise/notifications/getResourceConfig";
import type { GesCloudMember } from "@ext/enterprise-cloud/components/organizationSettings/settings/members/types/GesCloudUsersComponentTypes";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import { normalizeEmail } from "./normalizeEmail";
import type { EditorSeats } from "./shareEditorRoles";

export const mergeEnterpriseMembers = (groups: GroupsSettings, administrators: string[]): GesCloudMember[] => {
	const admins = new Set(administrators.map(normalizeEmail));
	const emails = new Map<string, string>();
	for (const group of Object.values(groups)) {
		if (group.archived) continue;
		for (const member of group.members ?? []) {
			const email = member.value.trim();
			if (email.includes("@")) emails.set(normalizeEmail(email), email);
		}
	}
	for (const email of administrators) emails.set(normalizeEmail(email), email.trim());
	return [...emails].map(([key, email]) => ({ email, type: "user", isAdmin: admins.has(key), aiAgentAccess: false }));
};

export const loadCloudAccess = async <T>(api: {
	getRepositoryData: () => Promise<T>;
	getMembers: () => Promise<GesCloudMember[]>;
}) =>
	Promise.all([
		api.getRepositoryData(),
		api.getMembers().then(
			(members) => ({ members, error: false }),
			() => ({ members: [] as GesCloudMember[], error: true }),
		),
	]);

// A GES released before catalog owners could read the editors config answers them 403: the seats stay unknown.
const loadEditorSeats = (service: EnterpriseService, token: string): Promise<EditorSeats> =>
	service.getConfig("editors", token).then(
		({ data }) => (data ? { count: data.count, editors: data.editors ?? [] } : null),
		() => null,
	);

const loadGuestsSettings = (service: EnterpriseService, token: string): Promise<GuestsSettings | null> =>
	service.getConfig("guests", token).then(
		({ data }) => data ?? null,
		() => null,
	);

export interface LoadedResourceAccess {
	resource: ResourceAccessConfig | null;
	editorSeats: EditorSeats;
	error: boolean;
	membersError: boolean;
	members: GesCloudMember[];
	groups: GroupsSettings;
	guestsSettings?: GuestsSettings | null;
}

export const loadResourceAccess = async ({
	isCloud,
	cloudUrl,
	gesUrl,
	token,
	resourceId,
	canLoadEnterpriseAccessSettings,
	withPopoverData,
}: {
	isCloud: boolean;
	cloudUrl: string;
	gesUrl?: string;
	token?: string;
	resourceId: string;
	canLoadEnterpriseAccessSettings: boolean;
	withPopoverData: boolean;
}): Promise<LoadedResourceAccess> => {
	if (isCloud && !withPopoverData) {
		const resource = await new GesCloudApi(cloudUrl).getRepositoryResource(resourceId);
		return {
			resource,
			editorSeats: null,
			error: false,
			membersError: false,
			members: [] as GesCloudMember[],
			groups: {} as GroupsSettings,
			guestsSettings: null as GuestsSettings | null,
		};
	}
	if (isCloud) {
		const [data, members] = await loadCloudAccess(new GesCloudApi(cloudUrl));
		const resource =
			(data.resources?.find((item) => item.id === resourceId) as ResourceAccessConfig | undefined) ?? null;
		return {
			resource,
			editorSeats: data.editors,
			error: !resource,
			membersError: members.error,
			members: members.members,
			groups: {} as GroupsSettings,
			guestsSettings: null as GuestsSettings | null,
		};
	}
	const service = gesUrl ? new EnterpriseService(gesUrl) : null;
	const canLoadSettings = canLoadEnterpriseAccessSettings && withPopoverData && service && token;
	const [resource, groupsResult, editorSeats, guestsSettings] = await Promise.all([
		gesUrl && token ? getResourceConfig(gesUrl, resourceId, token) : null,
		canLoadSettings
			? service
					.getConfig("groups", token)
					.then(({ data }) => {
						if (!data) throw new Error("Enterprise groups are unavailable");
						return data;
					})
					.then(
						(groups) => ({ groups, error: false }),
						() => ({ groups: {} as GroupsSettings, error: true }),
					)
			: Promise.resolve({ groups: {} as GroupsSettings, error: false }),
		canLoadSettings ? loadEditorSeats(service, token) : null,
		canLoadSettings ? loadGuestsSettings(service, token) : null,
	]);
	const enterpriseResource = resource as ResourceAccessConfig | null;
	return {
		resource: enterpriseResource,
		editorSeats,
		error: !resource,
		membersError: groupsResult.error,
		members: mergeEnterpriseMembers(groupsResult.groups, enterpriseResource?.administrators ?? []),
		groups: groupsResult.groups,
		guestsSettings,
	};
};

export const loadConfigurableResources = async (gesUrl: string, token: string): Promise<ResourcesSettings[]> => {
	const { data } = await new EnterpriseService(gesUrl).getConfig("resources", token);
	return data ?? [];
};
