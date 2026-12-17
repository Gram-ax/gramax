import { GroupSource } from "@ext/enterprise/components/admin/settings/workspace/components/access/components/group/types/GroupTypes";
import { applyCatalogAccessChanges, draftAccessChanges, groupRoleChange, memberRoleChange } from "./shareAccessChanges";

const devs = { id: "cn=devs", name: "Developers", role: "reader" as const, source: GroupSource.SSO_GROUPS };
const access = {
	users: [{ value: "anna@example.com", role: "reader" as const }],
	groups: [{ id: "team", role: "reader" as const, source: GroupSource.GX_GROUPS }],
	ssoGroups: [devs],
	externalUsers: [{ value: "guest@partner.com", role: "reader" as const }],
};

describe("Changes to a catalog's access", () => {
	it("changes a person's role and keeps everyone else", () => {
		const next = applyCatalogAccessChanges(access, [memberRoleChange(access, "anna@example.com", "editor")]);

		expect(next.users).toEqual([{ value: "anna@example.com", role: "editor" }]);
		expect(next.externalUsers).toEqual(access.externalUsers);
	});

	it("keeps an external reader a reader whatever role is chosen", () => {
		const next = applyCatalogAccessChanges(access, [memberRoleChange(access, "guest@partner.com", "editor")]);

		expect(next.externalUsers).toEqual([{ value: "guest@partner.com", role: "reader" }]);
		expect(next.users).toEqual(access.users);
	});

	it("removes an external reader from the external readers alone", () => {
		const next = applyCatalogAccessChanges(access, [memberRoleChange(access, "guest@partner.com", "remove")]);

		expect(next.externalUsers).toEqual([]);
		expect(next.users).toEqual(access.users);
	});

	it("keeps an SSO group's name when its role changes", () => {
		const next = applyCatalogAccessChanges(access, [groupRoleChange(devs, "editor")]);

		expect(next.ssoGroups).toEqual([{ ...devs, role: "editor" }]);
	});

	it("removes a workspace group and leaves the SSO groups", () => {
		const next = applyCatalogAccessChanges(access, [groupRoleChange(access.groups[0], "remove")]);

		expect(next.groups).toEqual([]);
		expect(next.ssoGroups).toEqual([devs]);
	});

	it("adds the drafts of every tab, each to its own list", () => {
		const next = applyCatalogAccessChanges(
			{ users: [], groups: [] },
			draftAccessChanges({
				users: [{ value: "new@example.com", role: "editor" }],
				groups: [{ id: "cn=ops", source: GroupSource.SSO_GROUPS, role: "reader" }],
				guests: [{ value: "new@partner.com", role: "reader" }],
			}),
		);

		expect(next).toEqual({
			users: [{ value: "new@example.com", role: "editor" }],
			groups: [],
			ssoGroups: [{ id: "cn=ops", role: "reader", source: GroupSource.SSO_GROUPS }],
			externalUsers: [{ value: "new@partner.com", role: "reader" }],
		});
	});
});
