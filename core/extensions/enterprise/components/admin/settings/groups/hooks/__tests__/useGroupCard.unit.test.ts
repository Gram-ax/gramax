import { GroupSource } from "@ext/enterprise/components/admin/settings/workspace/components/access/components/group/types/GroupTypes";
import t from "@ext/localization/locale/translate";
import { act, renderHook } from "@testing-library/react";
import { makeAccess, makeAggregate, makeGroup, makeGuest, makeRepo, makeUser } from "../../../__tests__/fixtures";
import type { GroupMember } from "../../../members/model/Member";
import { useGroupCard } from "../useGroupCard";

jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => ({ settings: { resources: [] }, searchBranches: async () => [] }),
}));

type RenderDeps = Parameters<typeof makeAggregate>[0];

const render = (group: GroupMember | null, deps: RenderDeps = {}) => {
	const aggregate = makeAggregate(deps);
	const onApply = jest.fn().mockResolvedValue(true);
	const onClose = jest.fn();
	const result = renderHook(() => useGroupCard({ group, aggregate, onApply, onClose }));
	return { ...result, onApply, onClose };
};

describe("useGroupCard", () => {
	describe("archived group", () => {
		it("opens read-only: the name, the owner switch and the access roles cannot change", () => {
			const group = makeGroup("cards", { name: "Cards", isArchived: true });
			const { result } = render(group, {
				groups: [group],
				groupAccesses: [["cards", [makeAccess("repo-1", "reader")]]],
			});

			expect(result.current.readOnly).toBe(true);
			expect(result.current.data.nameReadonly).toBe(true);
			expect(result.current.data.isWorkspaceOwnerDisabled).toBe(true);

			const role = result.current.access.columns.find((x) => x.id === "role") as {
				cell: (ctx: unknown) => { props: { disabled: boolean } };
			};
			const [row] = result.current.access.rows;
			expect(role.cell({ row: { original: row } }).props.disabled).toBe(true);
		});

		it("saving the card of an archived group restores it and changes nothing else", async () => {
			const group = makeGroup("cards", { name: "Cards", isArchived: true });
			const { result, onApply, onClose } = render(group, { groups: [group] });

			await act(async () => {
				await result.current.form.submit();
			});

			expect(onApply).toHaveBeenCalledWith([{ kind: "setGroupArchived", groupId: "cards", archived: false }]);
			expect(onClose).toHaveBeenCalled();
		});

		it("an active group stays editable", () => {
			const group = makeGroup("cards", { name: "Cards" });
			const { result } = render(group, { groups: [group] });

			expect(result.current.readOnly).toBe(false);
			expect(result.current.data.nameReadonly).toBe(false);
		});

		it("a new group with the name of an archived one says it is in the archive", async () => {
			const archived = makeGroup("cards", { name: "Cards", isArchived: true });
			const { result, onApply } = render(null, { groups: [archived] });

			act(() => result.current.data.setName("Cards"));
			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).not.toHaveBeenCalled();
			expect(result.current.data.nameError).toBe(t("enterprise.admin.groups.archive.exists"));
		});
	});

	describe("rename", () => {
		it("renames display name while retaining the original group ID", async () => {
			const group = makeGroup("original-id", { name: "Display Name" });
			const { result, onApply } = render(group, { groups: [group] });
			expect(result.current.data.nameReadonly).toBe(false);

			act(() => result.current.data.setName("  Renamed Group  "));
			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).toHaveBeenCalledWith([
				{ kind: "renameGroup", groupId: "original-id", groupName: "Renamed Group" },
			]);
		});

		it.each(["", "   ", "Taken Name"])("rejects invalid name %j", async (name) => {
			const group = makeGroup("original-id", { name: "Display Name" });
			const other = makeGroup("different-id", { name: "Taken Name" });
			const { result, onApply } = render(group, { groups: [group, other] });

			act(() => result.current.data.setName(name));
			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).not.toHaveBeenCalled();
			expect(result.current.data.nameError).toBeTruthy();
		});

		it("accepts unchanged display name even when it differs from ID", async () => {
			const group = makeGroup("original-id", { name: "Display Name" });
			const { result, onApply } = render(group, { groups: [group] });
			let ok: boolean;
			await act(async () => {
				ok = await result.current.form.persist();
			});
			expect(ok).toBe(true);
			expect(onApply).not.toHaveBeenCalled();
			expect(result.current.data.nameError).toBeNull();
		});

		it.each([makeGroup("Everyone"), makeGroup("sso-id", { source: GroupSource.SSO_GROUPS })])(
			"keeps name read-only for $id",
			(group) => {
				const { result } = render(group, { groups: [group] });
				expect(result.current.data.nameReadonly).toBe(true);
			},
		);
	});

	describe("create", () => {
		it("calls onApply with createGroup change", async () => {
			const { result, onApply } = render(null);

			act(() => {
				result.current.data.setName("new-group");
			});

			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).toHaveBeenCalledWith([
				{ kind: "createGroup", groupId: "new-group", groupName: "new-group" },
			]);
		});
	});

	describe("create with users", () => {
		it("calls onApply with createGroup and setGroupUsers", async () => {
			const user = makeUser("user@test.com");
			const { result, onApply } = render(null, { users: [user] });

			act(() => {
				result.current.data.setName("new-group");
			});
			act(() => {
				result.current.user.picker.picked([user]);
			});

			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).toHaveBeenCalledWith([
				{ kind: "createGroup", groupId: "new-group", groupName: "new-group" },
				{ kind: "setGroupUsers", groupId: "new-group", emails: ["user@test.com"] },
			]);
		});
	});

	describe("create with accesses", () => {
		it("calls onApply with createGroup and setGroupAccess", async () => {
			const repo = makeRepo("repo-1");
			const { result, onApply } = render(null, { repos: [repo] });

			act(() => {
				result.current.data.setName("new-group");
			});
			act(() => {
				result.current.access.picker.picked([makeAccess("repo-1", "editor")]);
			});

			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).toHaveBeenCalledWith([
				{ kind: "createGroup", groupId: "new-group", groupName: "new-group" },
				{
					kind: "setGroupAccess",
					groupId: "new-group",
					resourceId: "repo-1",
					source: GroupSource.GX_GROUPS,
					role: "editor",
				},
			]);
		});
	});

	describe("add accesses", () => {
		it("calls onApply with setGroupAccess change", async () => {
			const group = makeGroup("group-1");
			const repo = makeRepo("repo-1");
			const { result, onApply } = render(group, { groups: [group], repos: [repo] });

			act(() => {
				result.current.access.picker.picked([makeAccess("repo-1", "reader")]);
			});

			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).toHaveBeenCalledWith([
				{
					kind: "setGroupAccess",
					groupId: "group-1",
					resourceId: "repo-1",
					source: GroupSource.GX_GROUPS,
					role: "reader",
				},
			]);
		});
	});

	describe("external readers", () => {
		it("lists an external reader among group users and keeps them on save", async () => {
			const group = makeGroup("group-1");
			const user = makeUser("user@test.com");
			const { result, onApply } = render(group, {
				groups: [group],
				users: [user],
				guests: [makeGuest("guest@test.com")],
				groupToUsers: [["group-1", ["guest@test.com"]]],
			});

			expect(result.current.user.rows).toEqual([
				{ value: "guest@test.com", isEditor: false, isWorkspaceOwner: false, isGuest: true },
			]);

			act(() => {
				result.current.user.picker.picked([user]);
			});

			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).toHaveBeenCalledWith([
				{ kind: "setGroupUsers", groupId: "group-1", emails: ["guest@test.com", "user@test.com"] },
			]);
		});
	});

	describe("add users", () => {
		it("calls onApply with setGroupUsers change", async () => {
			const group = makeGroup("group-1");
			const user = makeUser("user@test.com");
			const { result, onApply } = render(group, {
				groups: [group],
				users: [],
				groupToUsers: [["group-1", []]],
			});

			act(() => {
				result.current.user.picker.picked([user]);
			});

			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).toHaveBeenCalledWith([
				{ kind: "setGroupUsers", groupId: "group-1", emails: ["user@test.com"] },
			]);
		});
	});

	describe("remove accesses", () => {
		it("calls onApply with removeGroupAccess change", async () => {
			const group = makeGroup("group-1");
			const repo = makeRepo("repo-1");
			const access = makeAccess("repo-1", "editor");
			const { result, onApply } = render(group, {
				groups: [group],
				repos: [repo],
				groupAccesses: [["group-1", [access]]],
			});

			act(() => {
				result.current.access.setSelection({ [access.resourceId]: true });
			});
			act(() => {
				result.current.access.removeSelected();
			});

			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).toHaveBeenCalledWith([
				{ kind: "removeGroupAccess", groupId: "group-1", source: GroupSource.GX_GROUPS, resourceId: "repo-1" },
			]);
		});
	});

	describe("remove users", () => {
		it("calls onApply with setGroupUsers empty list", async () => {
			const group = makeGroup("group-1");
			const user = makeUser("user@test.com");
			const { result, onApply } = render(group, {
				groups: [group],
				users: [user],
				groupToUsers: [["group-1", ["user@test.com"]]],
			});

			act(() => {
				result.current.user.setSelection({ "user@test.com": true });
			});
			act(() => {
				result.current.user.removeSelected();
			});

			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).toHaveBeenCalledWith([{ kind: "setGroupUsers", groupId: "group-1", emails: [] }]);
		});
	});

	describe("grant workspaceOwner", () => {
		it("calls onApply with setGroupWorkspaceOwner owner=true", async () => {
			const group = makeGroup("group-1", { isWorkspaceOwner: false });
			const { result, onApply } = render(group, { groups: [group] });

			act(() => {
				result.current.data.setWorkspaceOwner(true);
			});

			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).toHaveBeenCalledWith([
				{ kind: "setGroupWorkspaceOwner", groupId: "group-1", source: GroupSource.GX_GROUPS, owner: true },
			]);
		});
	});

	describe("revoke workspaceOwner", () => {
		it("calls onApply with setGroupWorkspaceOwner owner=false", async () => {
			const group = makeGroup("group-1", { isWorkspaceOwner: true });
			const { result, onApply } = render(group, { groups: [group] });

			act(() => {
				result.current.data.setWorkspaceOwner(false);
			});

			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).toHaveBeenCalledWith([
				{ kind: "setGroupWorkspaceOwner", groupId: "group-1", source: GroupSource.GX_GROUPS, owner: false },
			]);
		});
	});

	describe("change access role", () => {
		it("calls onApply with setGroupAccess for changed role", async () => {
			const group = makeGroup("group-1");
			const repo = makeRepo("repo-1");
			const original = makeAccess("repo-1", "reader");
			const { result, onApply } = render(group, {
				groups: [group],
				repos: [repo],
				groupAccesses: [["group-1", [original]]],
			});

			act(() => {
				result.current.access.picker.picked([makeAccess("repo-1", "editor")]);
			});

			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).toHaveBeenCalledWith([
				{
					kind: "setGroupAccess",
					groupId: "group-1",
					resourceId: "repo-1",
					source: GroupSource.GX_GROUPS,
					role: "editor",
				},
			]);
		});
	});
});
