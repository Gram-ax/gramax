import type { GesCloudMember } from "@ext/enterprise-cloud/components/organizationSettings/settings/members/types/GesCloudUsersComponentTypes";
import {
	addEditorSeats,
	appendDraftMembers,
	appendInvitationDrafts,
	changeDraftRole,
	defaultRoleForNewMember,
	draftInvitations,
	draftRoleForMember,
	freeEditorSeats,
	hasFreeEditorSeat,
	invitationEmails,
	isCurrentOwnerRow,
	promotedEmails,
	resolveOrganizationMembers,
	searchMembers,
	seatsWithDrafts,
} from "./shareDraftAccess";

const members: GesCloudMember[] = [
	{ email: "alice@example.com", name: "Alice", type: "user", aiAgentAccess: true },
	{ email: "pending@example.com", id: "invite-1", type: "invite", aiAgentAccess: false },
	{ email: "bob@example.com", name: "Bob", type: "user", aiAgentAccess: false },
];

describe("share draft access", () => {
	it("combines matching group members and directory results without duplicates, participants or administrators", () => {
		const group = [
			{ email: "editor1@example.com", type: "user" as const, aiAgentAccess: false },
			{ email: "editor2@example.com", type: "user" as const, aiAgentAccess: false },
			{ email: "admin@example.com", type: "user" as const, isAdmin: true, aiAgentAccess: false },
		];
		const directory = [
			{ email: "EDITOR1@example.com", type: "user" as const, aiAgentAccess: false },
			{ email: "other@example.com", type: "user" as const, aiAgentAccess: false },
			{ email: "admin@example.com", type: "user" as const, aiAgentAccess: false },
		];
		const result = searchMembers({
			query: "ed",
			organizationMembers: group,
			directoryMembers: directory,
			participants: [{ value: "editor2@example.com", role: "reader" }],
		});
		expect(result.organization.map(({ email }) => email)).toEqual(["editor1@example.com", "other@example.com"]);
	});
	it("searches each comma- or semicolon-separated term", () => {
		const result = searchMembers({ query: "alice; bob", organizationMembers: members, participants: [] });
		expect(result.organization.map((member) => member.email)).toEqual(["alice@example.com", "bob@example.com"]);
	});
	it("resolves only organization members from comma and semicolon separated emails and names", () => {
		expect(
			resolveOrganizationMembers(" ALICE@example.com ,  Bob ; missing@example.com ; Alice ", members).map(
				(x) => x.email,
			),
		).toEqual(["alice@example.com", "bob@example.com"]);
		expect(resolveOrganizationMembers("missing@example.com", members)).toEqual([]);
		expect(
			resolveOrganizationMembers(" alice @example.com ; pending@example.com", members).map((x) => x.email),
		).toEqual(["alice@example.com", "pending@example.com"]);
	});

	it("selects the first available email search result for a single partial input", () => {
		const candidates = [members[2], members[0]];
		expect(resolveOrganizationMembers("example", members, candidates)).toEqual([members[2]]);
		expect(resolveOrganizationMembers("ALI", members, [members[0]])).toEqual([members[0]]);
		expect(resolveOrganizationMembers("alice", members, [])).toEqual([members[0]]);
		expect(resolveOrganizationMembers("alice@", members, [])).toEqual([]);
		expect(resolveOrganizationMembers("bob@, missing", members, candidates)).toEqual([]);
		expect(resolveOrganizationMembers("  ", members, candidates)).toEqual([]);
	});

	it("adds matched members once and reserves editor seats across the batch", () => {
		const result = appendDraftMembers({
			drafts: [],
			additions: [members[0], members[2], members[0], { ...members[0], email: "unknown@example.com" }],
			participants: [],
			members,
			role: "editor",
			seats: { count: 1, editors: [] },
			canAssignEditorSeats: true,
		});
		expect(result.map(({ value, role }) => ({ value, role }))).toEqual([
			{ value: "alice@example.com", role: "editor" },
			{ value: "bob@example.com", role: "reader" },
		]);
	});
	it("preserves earlier editor assignments when saving again and deduplicates email case", () => {
		const first = addEditorSeats({ count: 3, editors: ["Alice@example.com"] }, ["bob@example.com"]);
		expect(addEditorSeats(first, ["BOB@example.com", "carol@example.com"]).editors).toEqual([
			"Alice@example.com",
			"bob@example.com",
			"carol@example.com",
		]);
	});

	it("separates organization results from existing catalog participants", () => {
		const result = searchMembers({
			query: "",
			organizationMembers: members,
			participants: [{ value: "ALICE@example.com", role: "reader", name: "Alice" }],
		});

		expect(result.organization.map((member) => member.email)).toEqual(["pending@example.com", "bob@example.com"]);
		expect(result.catalog.map((member) => member.value)).toEqual(["ALICE@example.com"]);
	});

	it("falls back to reader when an editor role cannot be allocated", () => {
		expect(
			draftRoleForMember({
				selectedRole: "editor",
				member: members[2],
				members,
				seats: { count: 1, editors: ["alice@example.com"] },
				canAssignEditorSeats: true,
			}),
		).toEqual({ role: "reader", readerReason: "no-seat" });
	});

	it("drafts an organization reader as a reader where catalog roles cannot grant seats", () => {
		expect(
			draftRoleForMember({
				selectedRole: "editor",
				member: members[2],
				members,
				seats: { count: 5, editors: ["alice@example.com"] },
				canAssignEditorSeats: false,
			}),
		).toEqual({ role: "reader", readerReason: "organization-reader" });
		expect(
			draftRoleForMember({
				selectedRole: "editor",
				member: members[0],
				members,
				seats: { count: 5, editors: ["alice@example.com"] },
				canAssignEditorSeats: false,
			}),
		).toEqual({ role: "editor" });
	});

	it("defaults new participants to editor only when the current user can allocate a free license", () => {
		expect(defaultRoleForNewMember({ canManageEditorSeats: true, seats: null })).toBe("reader");
		expect(defaultRoleForNewMember({ canManageEditorSeats: false, seats: { count: 10, editors: [] } })).toBe(
			"reader",
		);
		expect(
			defaultRoleForNewMember({
				canManageEditorSeats: true,
				seats: { count: 1, editors: ["alice@example.com"] },
			}),
		).toBe("reader");
		expect(
			defaultRoleForNewMember({
				canManageEditorSeats: true,
				seats: { count: 2, editors: ["alice@example.com"] },
			}),
		).toBe("editor");
	});

	it("reserves seats for unique draft editors and releases them when removed", () => {
		const seats = { count: 2, editors: ["Alice@example.com"] };
		const drafts = [{ value: "BOB@example.com", role: "editor" as const }];
		expect(seatsWithDrafts(seats, drafts)?.editors).toEqual(["Alice@example.com", "BOB@example.com"]);
		expect(seatsWithDrafts(seats, drafts, "bob@example.com")).toEqual(seats);
		expect(seatsWithDrafts(seats, [])).toEqual(seats);
		expect(seatsWithDrafts(null, drafts)).toBeNull();
	});

	it("falls back to reader when a non-admin cannot allocate an Enterprise license", () => {
		expect(
			draftRoleForMember({
				selectedRole: "editor",
				member: members[2],
				members,
				seats: null,
				canAssignEditorSeats: false,
			}),
		).toEqual({ role: "reader", readerReason: "organization-reader" });
	});

	it("keeps an available editor role and promotes the drafted member by email", () => {
		expect(
			draftRoleForMember({
				selectedRole: "catalogOwner",
				member: members[1],
				members,
				seats: { count: 2, editors: ["alice@example.com"] },
				canAssignEditorSeats: true,
			}),
		).toEqual({ role: "catalogOwner" });
		expect(
			promotedEmails({
				users: [{ value: "pending@example.com", role: "catalogOwner" }],
				draftEmails: new Set(["pending@example.com"]),
				members,
				seats: { count: 2, editors: ["alice@example.com"] },
			}),
		).toEqual(["pending@example.com"]);
	});
});

describe("Invitations of new emails", () => {
	it("takes valid emails new to the organization and the catalog, once each", () => {
		expect(
			invitationEmails({
				input: "New@Example.com; alice@example.com, carol@example.com, new@example.com, not-an-email, bob",
				members,
				participants: [{ value: "CAROL@example.com", role: "reader" }],
			}),
		).toEqual(["new@example.com"]);
	});

	it("gives a new person the editor role while seats last and the reader role after", () => {
		const drafts = appendInvitationDrafts({
			drafts: [{ value: "bob@example.com", role: "editor" }],
			emails: ["first@example.com", "second@example.com", "bob@example.com"],
			role: "catalogOwner",
			seats: { count: 3, editors: ["alice@example.com"] },
		});

		expect(drafts.map(({ value, role, isInvitation }) => ({ value, role, isInvitation }))).toEqual([
			{ value: "bob@example.com", role: "editor", isInvitation: undefined },
			{ value: "first@example.com", role: "catalogOwner", isInvitation: true },
			{ value: "second@example.com", role: "reader", isInvitation: true },
		]);
	});

	it("invites an editor or an owner as an organization editor and leaves members out", () => {
		expect(
			draftInvitations([
				{ value: "bob@example.com", role: "editor" },
				{ value: "owner@example.com", role: "catalogOwner", isInvitation: true },
				{ value: "reader@example.com", role: "reader", isInvitation: true },
			]),
		).toEqual([
			{ email: "owner@example.com", workspaceRole: "editor" },
			{ email: "reader@example.com", workspaceRole: "reader" },
		]);
	});
});

describe("Draft role changes", () => {
	const drafts = [
		{ value: "a@example.com", role: "reader" as const },
		{ value: "b@example.com", role: "reader" as const },
	];
	const isA = (draft: (typeof drafts)[number]) => draft.value === "a@example.com";

	it("sets the role of the matching draft only", () => {
		expect(changeDraftRole(drafts, isA, "editor")).toEqual([
			{ value: "a@example.com", role: "editor" },
			{ value: "b@example.com", role: "reader" },
		]);
	});

	it("drops the matching draft on remove", () => {
		expect(changeDraftRole(drafts, isA, "remove")).toEqual([{ value: "b@example.com", role: "reader" }]);
	});
});

describe("Current owner row", () => {
	it("matches the catalog owner row of the current user regardless of email case", () => {
		expect(isCurrentOwnerRow({ value: "Owner@Example.com", role: "catalogOwner" }, "owner@example.com")).toBe(true);
	});

	it("does not match another role, another person or an unknown current user", () => {
		expect(isCurrentOwnerRow({ value: "owner@example.com", role: "editor" }, "owner@example.com")).toBe(false);
		expect(isCurrentOwnerRow({ value: "other@example.com", role: "catalogOwner" }, "owner@example.com")).toBe(
			false,
		);
		expect(isCurrentOwnerRow({ value: "owner@example.com", role: "catalogOwner" }, undefined)).toBe(false);
	});
});

describe("Free editor seats", () => {
	it("counts the seats left and never goes below zero", () => {
		expect(freeEditorSeats({ count: 3, editors: ["a@example.com"] })).toBe(2);
		expect(freeEditorSeats({ count: 1, editors: ["a@example.com", "b@example.com"] })).toBe(0);
	});

	it("has a free seat only while seats are left", () => {
		expect(hasFreeEditorSeat({ count: 2, editors: ["a@example.com"] })).toBe(true);
		expect(hasFreeEditorSeat({ count: 1, editors: ["a@example.com"] })).toBe(false);
		expect(hasFreeEditorSeat(null)).toBe(false);
	});
});
