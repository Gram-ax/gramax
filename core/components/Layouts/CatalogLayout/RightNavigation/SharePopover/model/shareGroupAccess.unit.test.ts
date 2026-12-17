import type { ResourcesSettings } from "@ext/enterprise/components/admin/settings/resources/types/ResourcesComponent";
import { GroupSource } from "@ext/enterprise/components/admin/settings/workspace/components/access/components/group/types/GroupTypes";
import {
	accessGroupsOf,
	exactGroup,
	groupAccessRows,
	isGuestDomainAllowed,
	knownGuests,
	localGroupCandidates,
	newGuestEmail,
	searchAccessGuests,
	searchGroupCandidates,
	searchGroups,
	searchGuests,
} from "./shareGroupAccess";

const groups = {
	team: { name: "Team", members: [] },
	old: { name: "Old team", members: [], archived: true },
};

const resource = (access: Partial<ResourcesSettings["access"]>): ResourcesSettings => ({
	id: "other",
	mainBranch: "master",
	mainBranchProtected: false,
	access: { users: [], groups: [], ...access },
});

describe("Groups of a catalog's access", () => {
	it("names workspace groups, marks archived ones and leaves disabled entries out", () => {
		expect(
			accessGroupsOf(
				{
					users: [],
					groups: [
						{ id: "team", role: "editor", source: GroupSource.GX_GROUPS },
						{ id: "old", role: "reader", source: GroupSource.GX_GROUPS },
						{ id: "gone", role: "reader", source: GroupSource.GX_GROUPS, disabled: true },
					],
					ssoGroups: [{ id: "cn=devs", name: "Developers", role: "reader", source: GroupSource.SSO_GROUPS }],
				},
				groups,
			),
		).toEqual([
			{ id: "team", name: "Team", source: GroupSource.GX_GROUPS, role: "editor", isArchived: false },
			{ id: "old", name: "Old team", source: GroupSource.GX_GROUPS, role: "reader", isArchived: true },
			{ id: "cn=devs", name: "Developers", source: GroupSource.SSO_GROUPS, role: "reader", isArchived: false },
		]);
	});
});

describe("Group search", () => {
	const candidates = localGroupCandidates(groups, [
		resource({
			groups: [{ id: "team", role: "reader", source: GroupSource.GX_GROUPS }],
			ssoGroups: [{ id: "cn=ops", name: "Ops", role: "reader", source: GroupSource.SSO_GROUPS }],
		}),
	]);

	it("offers the workspace's groups and the groups other configurable catalogs name, once each and without archived ones", () => {
		expect(candidates.map((group) => group.id)).toEqual(["team", "cn=ops"]);
	});

	it("finds groups by id or name, skips already added ones, and adds SSO groups found", () => {
		expect(
			searchGroupCandidates({
				query: "o",
				candidates,
				ssoGroups: [
					{ id: "cn=ops", name: "Ops" },
					{ id: "cn=docs", name: "Docs" },
				],
				taken: [{ id: "team", source: GroupSource.GX_GROUPS }],
			}).map((group) => group.id),
		).toEqual(["cn=ops", "cn=docs"]);
	});

	it("finds nothing for an empty query", () => {
		expect(searchGroupCandidates({ query: " ", candidates, ssoGroups: [], taken: [] })).toEqual([]);
	});
});

describe("A group named exactly", () => {
	const candidates = localGroupCandidates(groups, []);

	it.each([
		["its id", "TEAM", "team"],
		["its name", " team ", "team"],
		["part of its name", "tea", undefined],
	])("is found by %s", (_, query, id) => {
		expect(exactGroup(query, candidates)?.id).toBe(id);
	});
});

describe("External readers", () => {
	const guests = knownGuests([
		resource({ externalUsers: [{ value: "Anna@partner.com", role: "reader" }] }),
		resource({ externalUsers: [{ value: "anna@partner.com", role: "reader" }] }),
		resource({ externalUsers: [{ value: "boris@vendor.com", role: "reader" }] }),
	]);

	it("are known from every configurable catalog, once per email", () => {
		expect(guests).toEqual(["Anna@partner.com", "boris@vendor.com"]);
	});

	it("are found by part of the email, except those the catalog already has", () => {
		expect(searchGuests({ query: "PARTNER", guests, taken: [] })).toEqual(["Anna@partner.com"]);
		expect(searchGuests({ query: "partner", guests, taken: ["anna@partner.com"] })).toEqual([]);
	});

	it.each([
		["a new valid email", "new@client.com", "new@client.com"],
		["an invalid email", "new@", null],
		["a known guest", "ANNA@partner.com", null],
		["a guest the catalog already has", "taken@client.com", null],
	])("are added by email for %s", (_, query, expected) => {
		expect(newGuestEmail({ query, guests, taken: ["taken@client.com"] })).toBe(expected);
	});

	it("checks guest domain against the workspace whitelist when enabled", () => {
		expect(isGuestDomainAllowed("user@gmail.com", null)).toBe(true);
		expect(isGuestDomainAllowed("user@gmail.com", { whitelistEnabled: false, domains: ["partner.com"] })).toBe(
			true,
		);
		expect(isGuestDomainAllowed("user@PARTNER.com", { whitelistEnabled: true, domains: ["partner.com"] })).toBe(
			true,
		);
		expect(isGuestDomainAllowed("user@gmail.com", { whitelistEnabled: true, domains: ["partner.com"] })).toBe(
			false,
		);
		expect(isGuestDomainAllowed("user@gmail.com", { whitelistEnabled: true, domains: [] })).toBe(false);
	});
});

describe("Search in the catalog's access list", () => {
	const saved = {
		id: "team",
		name: "Team",
		source: GroupSource.GX_GROUPS,
		role: "editor" as const,
		isArchived: false,
	};
	const draft = { id: "cn=devs", name: "Developers", source: GroupSource.SSO_GROUPS, role: "reader" as const };
	const rows = groupAccessRows([draft], [saved]);

	it("lists group drafts before the saved groups", () => {
		expect(rows).toEqual([{ ...draft, isArchived: false }, saved]);
	});

	it("finds groups by part of the id or name, in any case", () => {
		expect(searchGroups("TEA", rows)).toEqual([saved]);
		expect(searchGroups("cn=", rows)).toEqual([{ ...draft, isArchived: false }]);
		expect(searchGroups("  ", rows)).toEqual([]);
	});

	it("finds external readers by part of the email, in any case", () => {
		const guests = [
			{ value: "Anna@partner.com", role: "reader" as const },
			{ value: "boris@vendor.com", role: "reader" as const },
		];
		expect(searchAccessGuests(" PARTNER", guests)).toEqual([guests[0]]);
		expect(searchAccessGuests("", guests)).toEqual([]);
	});
});
