import type { ResourcesSettings } from "@ext/enterprise/components/admin/settings/resources/types/ResourcesComponent";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import { type CloudInvitation, CloudInvitationError, saveResourceAccess } from "./shareAccessSave";

jest.mock("@ext/enterprise-cloud/GesCloudApi");

const saveGitResource = jest.mocked(GesCloudApi.prototype.saveGitResource);
const updateMember = jest.mocked(GesCloudApi.prototype.updateMember);
const inviteMember = jest.mocked(GesCloudApi.prototype.inviteMember);
const resource: ResourcesSettings = {
	id: "group/catalog",
	mainBranch: "main",
	mainBranchProtected: false,
	access: {
		users: [
			{ value: "editor@example.com", role: "editor" },
			{ value: "first@example.com", role: "editor" },
			{ value: "second@example.com", role: "reader" },
		],
		groups: [],
	},
};
const invitations: CloudInvitation[] = [
	{ email: "first@example.com", workspaceRole: "editor" },
	{ email: "second@example.com", workspaceRole: "reader" },
];
const saveCloud = (promotions: string[], cloudInvitations: CloudInvitation[] = []) =>
	saveResourceAccess({
		resource,
		promotions,
		invitations: cloudInvitations,
		editorSeats: null,
		isCloud: true,
		cloudUrl: "https://cloud.example",
	});
const invitedUsers = (call: number) =>
	inviteMember.mock.calls[call][0].resources[0].access.users.map(({ value }) => value);

beforeEach(() => jest.resetAllMocks());

it("sends the explicitly selected GES recipients with the access save and returns its separate notification status", async () => {
	const previousFetch = global.fetch;
	const fetchMock = jest.fn().mockResolvedValue({
		ok: true,
		status: 200,
		headers: { get: () => "application/json" },
		json: async () => ({ shareNotification: "failed" }),
	});
	global.fetch = Object.assign(fetchMock, { preconnect: jest.fn() });
	const shareNotification = { eventId: "7dba899a-e393-45b2-84d8-26c37faba128" };
	try {
		const result = await saveResourceAccess({
			resource,
			promotions: [],
			invitations: [],
			shareNotification,
			editorSeats: null,
			isCloud: false,
			cloudUrl: "",
			gesUrl: "https://ges.example",
			token: "token",
		});
		expect(result).toEqual({ shareNotification: "failed" });
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0];
		expect(url).toBe("https://ges.example/enterprise/config/access/set");
		expect(JSON.parse(init.body)).toMatchObject({ resources: { upserts: [resource] }, shareNotification });
	} finally {
		global.fetch = previousFetch;
	}
});

describe("Saving GES Cloud catalog access", () => {
	it("saves the catalog access alone", async () => {
		await saveCloud([]);

		expect(saveGitResource).toHaveBeenCalledWith(resource);
		expect(updateMember).not.toHaveBeenCalled();
	});

	it("refuses to change an organization role and saves nothing", async () => {
		await expect(saveCloud(["reader@example.com"])).rejects.toThrow();

		expect(saveGitResource).not.toHaveBeenCalled();
		expect(updateMember).not.toHaveBeenCalled();
	});

	it("invites new people one by one, each with the catalog access of everyone invited before", async () => {
		await saveCloud([], invitations);

		expect(saveGitResource).not.toHaveBeenCalled();
		expect(inviteMember.mock.calls.map(([invite]) => [invite.email, invite.workspaceRole])).toEqual([
			["first@example.com", "editor"],
			["second@example.com", "reader"],
		]);
		expect(inviteMember.mock.calls[0][0]).toMatchObject({ membershipRole: "member", aiAgentAccess: false });
		expect(invitedUsers(0)).toEqual(["editor@example.com", "first@example.com"]);
		expect(invitedUsers(1)).toEqual(["editor@example.com", "first@example.com", "second@example.com"]);
	});

	it.each([
		[0, false, ["first@example.com", "second@example.com"]],
		[1, true, ["second@example.com"]],
	])("reports who is not invited when invitation %i fails", async (failed, accessSaved, notInvited) => {
		inviteMember.mockImplementation(async ({ email }) => {
			if (email === invitations[failed].email) throw new Error("seat purchase required");
		});

		const error = await saveCloud([], invitations).catch((reason: unknown) => reason);

		expect(error).toBeInstanceOf(CloudInvitationError);
		expect(error).toMatchObject({ accessSaved, notInvited });
		expect(inviteMember).toHaveBeenCalledTimes(failed + 1);
	});
});
