import type { GesCloudMember } from "@ext/enterprise-cloud/components/organizationSettings/settings/members/types/GesCloudUsersComponentTypes";
import { editorRoleAvailability, occupiesEditorSeat } from "./shareEditorRoles";

const members: GesCloudMember[] = [
	{ type: "user", email: "admin@example.com", isAdmin: true, aiAgentAccess: false },
	{ type: "user", email: "user@example.com", aiAgentAccess: false },
	{ type: "invite", id: "invite-1", email: "invite@example.com", aiAgentAccess: false },
];

const options = { members, canAssignEditorSeats: true };

describe("editor role availability", () => {
	it.each(["user@example.com", "invite@example.com"])("allows an admin to promote %s with a free seat", (email) => {
		expect(editorRoleAvailability({ ...options, email, seats: { count: 2, editors: ["other@example.com"] } })).toBe(
			"available",
		);
	});

	it.each(["user@example.com", "invite@example.com"])("blocks promotion of %s when seats are full", (email) => {
		expect(editorRoleAvailability({ ...options, email, seats: { count: 1, editors: ["other@example.com"] } })).toBe(
			"full",
		);
	});

	it("allows an existing editor to switch roles even when seats are full", () => {
		expect(
			editorRoleAvailability({
				...options,
				email: "USER@example.com",
				seats: { count: 1, editors: ["user@example.com"] },
			}),
		).toBe("existing");
	});

	it("does not let a non-admin allocate a seat", () => {
		expect(
			editorRoleAvailability({
				...options,
				canAssignEditorSeats: false,
				email: "user@example.com",
				seats: { count: 2, editors: [] },
			}),
		).toBe("required");
	});

	it("allows a non-admin to assign a role to an existing editor", () => {
		expect(
			editorRoleAvailability({
				...options,
				canAssignEditorSeats: false,
				email: "invite@example.com",
				seats: { count: 1, editors: ["invite@example.com"] },
			}),
		).toBe("existing");
	});

	it("fails closed for unknown members or unloaded seats", () => {
		expect(
			editorRoleAvailability({ ...options, email: "unknown@example.com", seats: { count: 1, editors: [] } }),
		).toBe("required");
		expect(editorRoleAvailability({ ...options, email: "user@example.com", seats: null })).toBe("required");
	});
});

describe("editor seats", () => {
	it("compares editor emails without case sensitivity", () => {
		expect(occupiesEditorSeat({ count: 1, editors: ["USER@example.com"] }, "user@example.com")).toBe(true);
	});
});
