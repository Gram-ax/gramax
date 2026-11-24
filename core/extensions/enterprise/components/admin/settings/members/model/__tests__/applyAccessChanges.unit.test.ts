import { GroupSource } from "@ext/enterprise/components/admin/settings/workspace/components/access/components/group/types/GroupTypes";
import type { AccessChange } from "../AccessChange";
import { type AccessSnapshot, applyAccessChanges } from "../applyAccessChanges";
import { buildMemberAggregate } from "../buildMemberAggregate";
import type { AccessDraftMutators } from "../flushAccessDraft";
import { flushAccessDraft } from "../flushAccessDraft";

const emptySnapshot = (): AccessSnapshot => ({
	resources: [],
	groups: {},
});

const snapshotWithResource = (): AccessSnapshot => ({
	resources: [
		{
			id: "repo-1",
			mainBranch: "main",
			mainBranchProtected: true,
			access: {
				users: [],
				groups: [],
				externalUsers: [],
				ssoGroups: [],
			},
		},
	],
	groups: {},
});

describe("applyAccessChanges", () => {
	it("returns snapshot unchanged when changes array is empty", () => {
		const snapshot = snapshotWithResource();
		const result = applyAccessChanges(snapshot, []);
		expect(result).toEqual(snapshot);
	});

	describe("removeResource", () => {
		it("removes resource by id", () => {
			const snapshot = snapshotWithResource();
			const changes: AccessChange[] = [{ kind: "removeResource", resourceId: "repo-1" }];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources).toHaveLength(0);
		});

		it("does nothing if resource id does not exist", () => {
			const snapshot = snapshotWithResource();
			const changes: AccessChange[] = [{ kind: "removeResource", resourceId: "nonexistent" }];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources).toHaveLength(1);
		});
	});

	describe("setResource", () => {
		it("updates mainBranch and mainBranchProtected on existing resource", () => {
			const snapshot = snapshotWithResource();
			const changes: AccessChange[] = [
				{
					kind: "setResource",
					resourceId: "repo-1",
					mainBranch: "develop",
					branchProtected: false,
				},
			];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources[0].mainBranch).toBe("develop");
			expect(result.resources[0].mainBranchProtected).toBe(false);
		});

		it("creates resource if it does not exist", () => {
			const snapshot = emptySnapshot();
			const changes: AccessChange[] = [
				{
					kind: "setResource",
					resourceId: "new-repo",
					mainBranch: "main",
					branchProtected: true,
				},
			];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources).toHaveLength(1);
			expect(result.resources[0].id).toBe("new-repo");
			expect(result.resources[0].mainBranch).toBe("main");
			expect(result.resources[0].mainBranchProtected).toBe(true);
		});
	});

	describe("setGroupAccess", () => {
		it("adds gx group access to resource", () => {
			const snapshot = snapshotWithResource();
			const changes: AccessChange[] = [
				{
					kind: "setGroupAccess",
					groupId: "group-1",
					source: GroupSource.GX_GROUPS,
					resourceId: "repo-1",
					role: "editor",
				},
			];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources[0].access.groups).toEqual([
				{ id: "group-1", role: "editor", source: GroupSource.GX_GROUPS },
			]);
		});

		it("adds sso group access to resource", () => {
			const snapshot = snapshotWithResource();
			const changes: AccessChange[] = [
				{
					kind: "setGroupAccess",
					groupId: "sso-group-1",
					source: GroupSource.SSO_GROUPS,
					resourceId: "repo-1",
					role: "reader",
				},
			];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources[0].access.ssoGroups).toEqual([
				{ id: "sso-group-1", role: "reader", source: GroupSource.SSO_GROUPS },
			]);
		});

		it("upserts existing group access instead of duplicating", () => {
			const snapshot: AccessSnapshot = {
				resources: [
					{
						id: "repo-1",
						mainBranch: "main",
						mainBranchProtected: false,
						access: {
							users: [],
							groups: [{ id: "group-1", role: "reader", source: GroupSource.GX_GROUPS }],
							externalUsers: [],
							ssoGroups: [],
						},
					},
				],
				groups: {},
			};
			const changes: AccessChange[] = [
				{
					kind: "setGroupAccess",
					groupId: "group-1",
					source: GroupSource.GX_GROUPS,
					resourceId: "repo-1",
					role: "editor",
				},
			];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources[0].access.groups).toHaveLength(1);
			expect(result.resources[0].access.groups[0].role).toBe("editor");
		});
	});

	describe("removeGroupAccess", () => {
		it("removes group access from resource", () => {
			const snapshot: AccessSnapshot = {
				resources: [
					{
						id: "repo-1",
						mainBranch: "main",
						mainBranchProtected: false,
						access: {
							users: [],
							groups: [{ id: "group-1", role: "editor", source: GroupSource.GX_GROUPS }],
							externalUsers: [],
							ssoGroups: [],
						},
					},
				],
				groups: {},
			};
			const changes: AccessChange[] = [
				{
					kind: "removeGroupAccess",
					groupId: "group-1",
					source: GroupSource.GX_GROUPS,
					resourceId: "repo-1",
				},
			];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources[0].access.groups).toHaveLength(0);
		});

		it("removes sso group access from resource", () => {
			const snapshot: AccessSnapshot = {
				resources: [
					{
						id: "repo-1",
						mainBranch: "main",
						mainBranchProtected: false,
						access: {
							users: [],
							groups: [{ id: "group-1", role: "editor", source: GroupSource.GX_GROUPS }],
							externalUsers: [],
							ssoGroups: [{ id: "sso-group-1", role: "reader", source: GroupSource.SSO_GROUPS }],
						},
					},
				],
				groups: {},
			};
			const changes: AccessChange[] = [
				{
					kind: "removeGroupAccess",
					groupId: "sso-group-1",
					source: GroupSource.SSO_GROUPS,
					resourceId: "repo-1",
				},
			];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources[0].access.ssoGroups).toHaveLength(0);
			expect(result.resources[0].access.groups).toHaveLength(1);
		});
	});

	describe("setUserAccess", () => {
		it("adds user access to resource", () => {
			const snapshot = snapshotWithResource();
			const changes: AccessChange[] = [
				{ kind: "setUserAccess", userId: "user@test.com", resourceId: "repo-1", role: "editor" },
			];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources[0].access.users).toEqual([
				{ value: "user@test.com", role: "editor", props: undefined },
			]);
		});

		it("adds user access with branches", () => {
			const snapshot = snapshotWithResource();
			const changes: AccessChange[] = [
				{
					kind: "setUserAccess",
					userId: "user@test.com",
					resourceId: "repo-1",
					role: "editor",
					branches: ["feature/*"],
				},
			];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources[0].access.users[0].props).toEqual({ branches: ["feature/*"] });
		});

		it("upserts existing user access", () => {
			const snapshot: AccessSnapshot = {
				resources: [
					{
						id: "repo-1",
						mainBranch: "main",
						mainBranchProtected: false,
						access: {
							users: [{ value: "user@test.com", role: "reader" }],
							groups: [],
							externalUsers: [],
							ssoGroups: [],
						},
					},
				],
				groups: {},
			};
			const changes: AccessChange[] = [
				{ kind: "setUserAccess", userId: "user@test.com", resourceId: "repo-1", role: "editor" },
			];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources[0].access.users).toHaveLength(1);
			expect(result.resources[0].access.users[0].role).toBe("editor");
		});
	});

	describe("removeUserAccess", () => {
		it("removes user access from resource", () => {
			const snapshot: AccessSnapshot = {
				resources: [
					{
						id: "repo-1",
						mainBranch: "main",
						mainBranchProtected: false,
						access: {
							users: [{ value: "user@test.com", role: "editor" }],
							groups: [],
							externalUsers: [],
							ssoGroups: [],
						},
					},
				],
				groups: {},
			};
			const changes: AccessChange[] = [
				{ kind: "removeUserAccess", userId: "user@test.com", resourceId: "repo-1" },
			];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources[0].access.users).toHaveLength(0);
		});
	});

	describe("createGroup", () => {
		it("creates a new group if it does not exist", () => {
			const snapshot = emptySnapshot();
			const changes: AccessChange[] = [{ kind: "createGroup", groupId: "group-1", groupName: "My Group" }];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.groups).toEqual({ "group-1": { name: "My Group", members: [] } });
		});

		it("does not overwrite an existing group", () => {
			const snapshot: AccessSnapshot = {
				resources: [],
				groups: { "group-1": { name: "Original", members: [{ value: "u@test.com" }] } },
			};
			const changes: AccessChange[] = [{ kind: "createGroup", groupId: "group-1", groupName: "New Name" }];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.groups["group-1"].name).toBe("Original");
		});
	});

	describe("renameGroup", () => {
		it.each([false, true])(
			"preserves ID, permissions and members; membership changed: %s",
			async (changeMembers) => {
				const snapshot = snapshotWithResource();
				snapshot.groups["original-id"] = { name: "Old Name", members: [{ value: "member@test.com" }] };
				snapshot.resources[0].access.groups = [
					{ id: "original-id", role: "editor", source: GroupSource.GX_GROUPS },
				];
				const original = structuredClone(snapshot);
				const changes: AccessChange[] = [
					{ kind: "renameGroup", groupId: "original-id", groupName: "New Name" },
				];
				if (changeMembers)
					changes.push({ kind: "setGroupUsers", groupId: "original-id", emails: ["new@test.com"] });
				const draft = applyAccessChanges(snapshot, changes);
				const members = changeMembers ? [{ value: "new@test.com" }] : snapshot.groups["original-id"].members;

				expect(draft.groups).toEqual({ "original-id": { name: "New Name", members } });
				expect(draft.resources).toEqual(snapshot.resources);
				expect(snapshot).toEqual(original);
				const aggregate = await buildMemberAggregate({
					draft,
					searchUsersByEmails: async () => [],
					searchGroupsByIds: async () => [],
				});
				expect(aggregate.groupsById.get("original-id")?.name).toBe("New Name");
				expect(aggregate.groupToUsers.get("original-id")).toEqual(members.map((member) => member.value));
				expect(aggregate.groupAccesses.get("original-id")).toEqual([{ resourceId: "repo-1", role: "editor" }]);

				const mutators: jest.Mocked<AccessDraftMutators> = {
					addResource: jest.fn(),
					deleteResources: jest.fn(),
					addGroup: jest.fn(),
					renameGroup: jest.fn(),
					deleteGroups: jest.fn(),
					update: jest.fn(),
					ensureLoaded: jest.fn(),
				};
				await flushAccessDraft(snapshot, draft, mutators);
				if (changeMembers) {
					expect(mutators.addGroup).toHaveBeenCalledWith({
						groupId: "original-id",
						groupName: "New Name",
						groupValue: members,
					});
					expect(mutators.renameGroup).not.toHaveBeenCalled();
				} else {
					expect(mutators.renameGroup).toHaveBeenCalledWith("original-id", "New Name");
					expect(mutators.addGroup).not.toHaveBeenCalled();
				}
				expect(mutators.addResource).not.toHaveBeenCalled();
				expect(mutators.deleteGroups).not.toHaveBeenCalled();
				expect(mutators.ensureLoaded).toHaveBeenCalledWith("groups", true);
			},
		);
	});

	describe("removeGroupEverywhere", () => {
		const createSnapshot = (): AccessSnapshot => ({
			groups: {
				removed: { name: "Removed", members: [{ value: "member@example.com" }] },
				kept: { name: "Kept", members: [{ value: "member@example.com" }] },
			},
			resources: ["docs", "guide"].map((id) => ({
				id,
				mainBranch: "main",
				mainBranchProtected: true,
				access: {
					groups: [
						{ id: "removed", role: "editor", source: GroupSource.GX_GROUPS },
						{ id: "kept", role: "reader", source: GroupSource.GX_GROUPS },
					],
					ssoGroups: [{ id: "removed", role: "reader", source: GroupSource.SSO_GROUPS }],
					users: [{ value: "member@example.com", role: "reviewer", props: { branches: ["main"] } }],
					externalUsers: [{ value: "guest@example.com", role: "reader" }],
				},
			})),
			workspace: {
				name: "Workspace",
				git: { source: { url: "https://example.com", type: "GitLab", repos: [] } },
				wordTemplates: [],
				pdfTemplates: [],
				access: {
					workspaceOwner: {
						gxGroups: ["removed", "kept"],
						ssoGroups: ["removed"],
						users: [{ value: "owner@example.com" }],
					},
					reader: { gxGroups: ["removed"], users: [] },
				},
			},
			editors: { count: 1, editors: ["member@example.com"] },
		});

		const createMutators = (): jest.Mocked<AccessDraftMutators> => ({
			addResource: jest.fn(),
			deleteResources: jest.fn(),
			addGroup: jest.fn(),
			deleteGroups: jest.fn(),
			renameGroup: jest.fn(),
			update: jest.fn(),
			ensureLoaded: jest.fn(),
		});

		const removeGroup = (snapshot: AccessSnapshot) =>
			applyAccessChanges(snapshot, [{ kind: "removeGroupEverywhere", groupId: "removed" }]);

		it("deletes groups by ids", () => {
			const snapshot: AccessSnapshot = {
				resources: [],
				groups: {
					"group-1": { name: "G1", members: [] },
					"group-2": { name: "G2", members: [] },
				},
			};
			const changes: AccessChange[] = [{ kind: "removeGroupEverywhere", groupId: "group-1" }];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.groups).toEqual({ "group-2": { name: "G2", members: [] } });
		});

		it("silently ignores nonexistent group ids", () => {
			const snapshot: AccessSnapshot = {
				resources: [],
				groups: { "group-1": { name: "G1", members: [] } },
			};
			const changes: AccessChange[] = [{ kind: "removeGroupEverywhere", groupId: "nonexistent" }];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.groups).toEqual({ "group-1": { name: "G1", members: [] } });
		});

		it("removes local group references while preserving other access and the original snapshot", () => {
			const base = createSnapshot();
			const original = structuredClone(base);
			const draft = removeGroup(base);

			expect(draft.groups).toEqual({ kept: base.groups.kept });
			expect(draft.resources).toEqual(
				base.resources.map((resource) => ({
					...resource,
					access: {
						...resource.access,
						groups: [{ id: "kept", role: "reader", source: GroupSource.GX_GROUPS }],
					},
				})),
			);
			expect(draft.workspace).toEqual({
				...base.workspace,
				access: {
					workspaceOwner: {
						gxGroups: ["kept"],
						ssoGroups: ["removed"],
						users: [{ value: "owner@example.com" }],
					},
					reader: { gxGroups: [], users: [] },
				},
			});
			expect(draft.editors).toEqual(base.editors);
			expect(base).toEqual(original);
		});

		it("cleans orphaned references when the group definition is already missing", () => {
			const base = createSnapshot();
			delete base.groups.removed;
			const draft = removeGroup(base);

			expect(
				draft.resources.every((resource) => resource.access.groups.every((group) => group.id !== "removed")),
			).toBe(true);
			expect(draft.workspace.access.workspaceOwner.gxGroups).toEqual(["kept"]);
		});

		it("does not reconstruct deleted groups from catalog grants or workspace ownership", async () => {
			const base = createSnapshot();
			for (const resource of base.resources) resource.access.ssoGroups = [];
			base.workspace.access.workspaceOwner.ssoGroups = [];
			const draft = applyAccessChanges(base, [
				{ kind: "removeGroupEverywhere", groupId: "removed" },
				{ kind: "removeGroupEverywhere", groupId: "kept" },
			]);
			const aggregate = await buildMemberAggregate({
				draft,
				searchUsersByEmails: async () => [],
				searchGroupsByIds: async () => [],
			});

			for (const id of ["removed", "kept"]) {
				expect(aggregate.groupsById.has(id)).toBe(false);
				expect(aggregate.groupAccesses.has(id)).toBe(false);
				expect(aggregate.groupToUsers.has(id)).toBe(false);
			}
		});

		it("saves catalog and workspace cleanup before deleting group definitions", async () => {
			const base = createSnapshot();
			const draft = removeGroup(base);
			const mutators = createMutators();

			await flushAccessDraft(base, draft, mutators);

			expect(mutators.addResource.mock.calls).toEqual(draft.resources.map((resource) => [resource]));
			expect(mutators.update).toHaveBeenCalledWith("workspace", draft.workspace);
			expect(mutators.deleteGroups).toHaveBeenCalledWith(["removed"]);
			const deletionOrder = mutators.deleteGroups.mock.invocationCallOrder[0];
			for (const order of mutators.addResource.mock.invocationCallOrder)
				expect(order).toBeLessThan(deletionOrder);
			expect(mutators.update.mock.invocationCallOrder[0]).toBeLessThan(deletionOrder);
			expect(mutators.ensureLoaded.mock.calls).toEqual([
				["groups", true],
				["resources", true],
			]);
		});

		it.each(["addResource", "update"] as const)("keeps group definitions when %s cleanup fails", async (method) => {
			const base = createSnapshot();
			const mutators = createMutators();
			const error = new Error("Cleanup failed");
			mutators[method].mockRejectedValueOnce(error);

			await expect(flushAccessDraft(base, removeGroup(base), mutators)).rejects.toThrow(error);
			expect(mutators.deleteGroups).not.toHaveBeenCalled();
		});
	});

	describe("setGroupUsers", () => {
		it("sets members for a group", () => {
			const snapshot: AccessSnapshot = {
				resources: [],
				groups: { "group-1": { name: "G1", members: [] } },
			};
			const changes: AccessChange[] = [
				{ kind: "setGroupUsers", groupId: "group-1", emails: ["a@test.com", "b@test.com"] },
			];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.groups["group-1"].members).toEqual([{ value: "a@test.com" }, { value: "b@test.com" }]);
		});

		it("does nothing if group does not exist", () => {
			const snapshot = emptySnapshot();
			const changes: AccessChange[] = [{ kind: "setGroupUsers", groupId: "nonexistent", emails: ["a@test.com"] }];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.groups).toEqual({});
		});
	});

	describe("setUserGroups", () => {
		it("adds user to specified groups and removes from others", () => {
			const snapshot: AccessSnapshot = {
				resources: [],
				groups: {
					"group-1": { name: "G1", members: [{ value: "u@test.com" }] },
					"group-2": { name: "G2", members: [{ value: "u@test.com" }] },
					"group-3": { name: "G3", members: [] },
				},
			};
			const changes: AccessChange[] = [
				{ kind: "setUserGroups", email: "u@test.com", groupIds: ["group-1", "group-3"] },
			];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.groups["group-1"].members).toEqual([{ value: "u@test.com" }]);
			expect(result.groups["group-2"].members).toEqual([]);
			expect(result.groups["group-3"].members).toEqual([{ value: "u@test.com" }]);
		});
	});

	describe("setEditorSlots", () => {
		it("sets editor list and marks editors as touched", () => {
			const snapshot: AccessSnapshot = {
				resources: [],
				groups: {},
				editors: { count: 3, editors: ["old@test.com"] },
			};
			const changes: AccessChange[] = [{ kind: "setEditorSlots", editors: ["a@test.com", "b@test.com"] }];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.editors).toEqual({ count: 3, editors: ["a@test.com", "b@test.com"] });
		});

		it("returns snapshot editors if not touched", () => {
			const snapshot: AccessSnapshot = {
				resources: [],
				groups: {},
				editors: { count: 2, editors: ["e@test.com"] },
			};
			const result = applyAccessChanges(snapshot, []);
			expect(result.editors).toBe(snapshot.editors);
		});
	});

	describe("group workspace owner", () => {
		it("sets group workspace owner", () => {
			const snapshot: AccessSnapshot = {
				resources: [],
				groups: {},
				workspace: {
					name: "ws",
					git: { source: { url: "", type: "GitLab", repos: [] } },
					wordTemplates: [],
					pdfTemplates: [],
					access: { workspaceOwner: { gxGroups: [], ssoGroups: [], users: [] } },
				},
			};
			const changes: AccessChange[] = [
				{
					kind: "setGroupWorkspaceOwner",
					groupId: "group-1",
					source: GroupSource.GX_GROUPS,
					owner: true,
				},
			];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.workspace?.access?.workspaceOwner?.gxGroups).toContain("group-1");
		});
	});

	describe("user workspace owner", () => {
		it("sets user workspace owner", () => {
			const snapshot: AccessSnapshot = {
				resources: [],
				groups: {},
				workspace: {
					name: "ws",
					git: { source: { url: "", type: "GitLab", repos: [] } },
					wordTemplates: [],
					pdfTemplates: [],
					access: { workspaceOwner: { gxGroups: [], users: [] } },
				},
			};
			const changes: AccessChange[] = [{ kind: "setUserWorkspaceOwner", userId: "user@test.com", owner: true }];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.workspace?.access?.workspaceOwner?.users).toEqual([{ value: "user@test.com" }]);
		});
	});

	describe("removeUserEverywhere", () => {
		it("removes workspace roles case-insensitively, saves cleanup, and does not restore the owner", async () => {
			const snapshot: AccessSnapshot = {
				...emptySnapshot(),
				workspace: {
					name: "Workspace",
					git: { source: { url: "https://example.com", type: "GitLab", repos: [] } },
					wordTemplates: [],
					pdfTemplates: [],
					access: {
						workspaceOwner: {
							gxGroups: ["owners"],
							ssoGroups: ["sso-owners"],
							users: [{ value: "User@Test.com" }, { value: "other@test.com" }],
						},
						reader: { gxGroups: [], users: [{ value: "USER@test.com" }] },
					},
				},
			};
			const original = structuredClone(snapshot);
			const result = applyAccessChanges(snapshot, [{ kind: "removeUserEverywhere", userId: "user@test.com" }]);

			expect(result.workspace).toEqual({
				...snapshot.workspace,
				access: {
					workspaceOwner: {
						gxGroups: ["owners"],
						ssoGroups: ["sso-owners"],
						users: [{ value: "other@test.com" }],
					},
					reader: { gxGroups: [], users: [] },
				},
			});
			expect(snapshot).toEqual(original);

			const aggregate = await buildMemberAggregate({
				draft: result,
				searchUsersByEmails: async () => [],
				searchGroupsByIds: async () => [],
			});
			expect(aggregate.usersByValue.has("user@test.com")).toBe(false);
			expect(aggregate.usersByValue.get("other@test.com")?.isWorkspaceOwner).toBe(true);

			const update = jest.fn();
			await flushAccessDraft(snapshot, result, {
				update,
				addResource: jest.fn(),
				deleteResources: jest.fn(),
				addGroup: jest.fn(),
				deleteGroups: jest.fn(),
				renameGroup: jest.fn(),
				ensureLoaded: jest.fn(),
			});
			expect(update).toHaveBeenCalledTimes(1);
			expect(update).toHaveBeenCalledWith("workspace", result.workspace);
		});

		it("removes user from all resources, groups, and editors", () => {
			const snapshot: AccessSnapshot = {
				resources: [
					{
						id: "repo-1",
						mainBranch: "main",
						mainBranchProtected: false,
						access: {
							users: [{ value: "user@test.com", role: "editor" }],
							groups: [],
							externalUsers: [],
							ssoGroups: [],
						},
					},
					{
						id: "repo-2",
						mainBranch: "main",
						mainBranchProtected: false,
						access: {
							users: [{ value: "user@test.com", role: "reader" }],
							groups: [],
							externalUsers: [],
							ssoGroups: [],
						},
					},
				],
				groups: {
					"group-1": { name: "G1", members: [{ value: "user@test.com" }] },
				},
				editors: { count: 3, editors: ["user@test.com", "other@test.com"] },
			};
			const changes: AccessChange[] = [{ kind: "removeUserEverywhere", userId: "user@test.com" }];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources[0].access.users).toHaveLength(0);
			expect(result.resources[1].access.users).toHaveLength(0);
			expect(result.groups["group-1"].members).toHaveLength(0);
			expect(result.editors?.editors).toEqual(["other@test.com"]);
		});
	});

	describe("guest access", () => {
		it("sets guest access on resource", () => {
			const snapshot = snapshotWithResource();
			const changes: AccessChange[] = [
				{ kind: "setGuestAccess", userId: "guest@test.com", resourceId: "repo-1" },
			];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources[0].access.externalUsers).toEqual([{ value: "guest@test.com", role: "reader" }]);
		});

		it("removes guest access from resource", () => {
			const snapshot: AccessSnapshot = {
				resources: [
					{
						id: "repo-1",
						mainBranch: "main",
						mainBranchProtected: false,
						access: {
							users: [],
							groups: [],
							externalUsers: [{ value: "guest@test.com", role: "reader" }],
							ssoGroups: [],
						},
					},
				],
				groups: {},
			};
			const changes: AccessChange[] = [
				{ kind: "removeGuestAccess", userId: "guest@test.com", resourceId: "repo-1" },
			];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources[0].access.externalUsers).toHaveLength(0);
		});
	});

	describe("removeGuestEverywhere", () => {
		it("removes guest from all resources", () => {
			const snapshot: AccessSnapshot = {
				resources: [
					{
						id: "repo-1",
						mainBranch: "main",
						mainBranchProtected: false,
						access: {
							users: [],
							groups: [],
							externalUsers: [{ value: "guest@test.com", role: "reader" }],
							ssoGroups: [],
						},
					},
					{
						id: "repo-2",
						mainBranch: "main",
						mainBranchProtected: false,
						access: {
							users: [],
							groups: [],
							externalUsers: [{ value: "guest@test.com", role: "reader" }],
							ssoGroups: [],
						},
					},
				],
				groups: {},
			};
			const changes: AccessChange[] = [{ kind: "removeGuestEverywhere", userId: "guest@test.com" }];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources[0].access.externalUsers).toHaveLength(0);
			expect(result.resources[1].access.externalUsers).toHaveLength(0);
		});

		it("removes guest from every group", () => {
			const snapshot: AccessSnapshot = {
				resources: [],
				groups: {
					mincifry: {
						name: "Минцифры",
						members: [{ value: "Guest@test.com" }, { value: "other@test.com" }],
					},
				},
			};
			const changes: AccessChange[] = [{ kind: "removeGuestEverywhere", userId: "guest@test.com" }];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.groups.mincifry.members).toEqual([{ value: "other@test.com" }]);
		});
	});

	describe("email casing", () => {
		it("removes user access when change email casing differs from config", () => {
			const snapshot: AccessSnapshot = {
				resources: [
					{
						id: "repo-1",
						mainBranch: "main",
						mainBranchProtected: false,
						access: {
							users: [{ value: "ivan@corp.ru", role: "editor" }],
							groups: [],
							externalUsers: [],
							ssoGroups: [],
						},
					},
				],
				groups: {},
			};
			const changes: AccessChange[] = [
				{ kind: "removeUserAccess", userId: "IVAN@corp.ru", resourceId: "repo-1" },
			];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources[0].access.users).toHaveLength(0);
		});

		it("does not duplicate user access when change email casing differs from config", () => {
			const snapshot: AccessSnapshot = {
				resources: [
					{
						id: "repo-1",
						mainBranch: "main",
						mainBranchProtected: false,
						access: {
							users: [{ value: "ivan@corp.ru", role: "reader" }],
							groups: [],
							externalUsers: [],
							ssoGroups: [],
						},
					},
				],
				groups: {},
			};
			const changes: AccessChange[] = [
				{ kind: "setUserAccess", userId: "IVAN@corp.ru", resourceId: "repo-1", role: "editor" },
			];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources[0].access.users).toHaveLength(1);
			expect(result.resources[0].access.users[0].role).toBe("editor");
		});

		it("does not duplicate guest access when change email casing differs from config", () => {
			const snapshot: AccessSnapshot = {
				resources: [
					{
						id: "repo-1",
						mainBranch: "main",
						mainBranchProtected: false,
						access: {
							users: [],
							groups: [],
							externalUsers: [{ value: "guest@corp.ru", role: "reader" }],
							ssoGroups: [],
						},
					},
				],
				groups: {},
			};
			const changes: AccessChange[] = [
				{ kind: "setGuestAccess", userId: "GUEST@corp.ru", resourceId: "repo-1" },
				{ kind: "removeGuestAccess", userId: "Guest@Corp.ru", resourceId: "repo-1" },
			];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources[0].access.externalUsers).toHaveLength(0);
		});

		it("keeps user group membership stable when casing differs from config", () => {
			const snapshot: AccessSnapshot = {
				resources: [],
				groups: {
					"group-1": { name: "G1", members: [{ value: "ivan@corp.ru" }] },
					"group-2": { name: "G2", members: [{ value: "ivan@corp.ru" }] },
				},
			};
			const changes: AccessChange[] = [{ kind: "setUserGroups", email: "IVAN@corp.ru", groupIds: ["group-1"] }];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.groups["group-1"].members).toEqual([{ value: "ivan@corp.ru" }]);
			expect(result.groups["group-2"].members).toEqual([]);
		});

		it("removes user everywhere when casing differs from config", () => {
			const snapshot: AccessSnapshot = {
				resources: [
					{
						id: "repo-1",
						mainBranch: "main",
						mainBranchProtected: false,
						access: {
							users: [{ value: "ivan@corp.ru", role: "editor" }],
							groups: [],
							externalUsers: [],
							ssoGroups: [],
						},
					},
				],
				groups: { "group-1": { name: "G1", members: [{ value: "ivan@corp.ru" }] } },
				editors: { count: 3, editors: ["ivan@corp.ru", "other@corp.ru"] },
			};
			const changes: AccessChange[] = [{ kind: "removeUserEverywhere", userId: "IVAN@corp.ru" }];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources[0].access.users).toHaveLength(0);
			expect(result.groups["group-1"].members).toHaveLength(0);
			expect(result.editors?.editors).toEqual(["other@corp.ru"]);
		});

		it("removes guest everywhere when casing differs from config", () => {
			const snapshot: AccessSnapshot = {
				resources: [
					{
						id: "repo-1",
						mainBranch: "main",
						mainBranchProtected: false,
						access: {
							users: [],
							groups: [],
							externalUsers: [{ value: "guest@corp.ru", role: "reader" }],
							ssoGroups: [],
						},
					},
				],
				groups: {},
			};
			const changes: AccessChange[] = [{ kind: "removeGuestEverywhere", userId: "GUEST@corp.ru" }];
			const result = applyAccessChanges(snapshot, changes);
			expect(result.resources[0].access.externalUsers).toHaveLength(0);
		});
	});

	it("does not mutate the original snapshot", () => {
		const snapshot = snapshotWithResource();
		const originalResources = snapshot.resources;
		const changes: AccessChange[] = [
			{ kind: "setUserAccess", userId: "u@test.com", resourceId: "repo-1", role: "editor" },
		];
		applyAccessChanges(snapshot, changes);
		expect(snapshot.resources).toBe(originalResources);
	});
});
