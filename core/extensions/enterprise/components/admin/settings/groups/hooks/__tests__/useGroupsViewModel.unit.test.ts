import { GroupSource } from "@ext/enterprise/components/admin/settings/workspace/components/access/components/group/types/GroupTypes";
import t from "@ext/localization/locale/translate";
import { act, renderHook } from "@testing-library/react";
import { makeAggregate, makeGroup } from "../../../__tests__/fixtures";
import type { GroupMember } from "../../../members/model/Member";
import { useGroupsViewModel } from "../useGroupsViewModel";

const mockSettings = { ssoGroupsEnabled: false, searchGroups: jest.fn() };
const mockAccessPage = { isLoading: false, retry: jest.fn(), tabError: null };

const mockSnapshot = {
	aggregate: makeAggregate({}),
	isLoading: false,
	applyAndSave: jest.fn(),
};

jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => mockSettings,
}));
jest.mock("@ext/enterprise/components/admin/hooks/useAccessPage", () => ({
	useAccessPage: () => mockAccessPage,
}));
jest.mock("@ext/enterprise/components/admin/settings/members/hooks/useAccessSnapshot", () => ({
	useAccessSnapshot: () => mockSnapshot,
}));

const render = (groups: GroupMember[]) => {
	mockSnapshot.aggregate = makeAggregate({ groups });
	mockSnapshot.applyAndSave = jest.fn().mockResolvedValue(undefined);
	return renderHook(() => useGroupsViewModel());
};

const select = (result: { current: ReturnType<typeof useGroupsViewModel> }, ids: string[]) =>
	act(() => result.current.data.setSelection(Object.fromEntries(ids.map((id) => [id, true]))));

describe("useGroupsViewModel: archive", () => {
	it("archives the selected groups in one save and clears the selection", async () => {
		const { result } = render([makeGroup("cards"), makeGroup("pilot")]);
		select(result, ["cards", "pilot"]);

		await act(async () => {
			await result.current.data.archive.archiveSelected();
		});

		expect(mockSnapshot.applyAndSave).toHaveBeenCalledTimes(1);
		expect(mockSnapshot.applyAndSave).toHaveBeenCalledWith([
			{ kind: "setGroupArchived", groupId: "cards", archived: true },
			{ kind: "setGroupArchived", groupId: "pilot", archived: true },
		]);
		expect(result.current.data.selected).toEqual([]);
	});

	it("restores a group with the button in its row", async () => {
		const group = makeGroup("cards", { isArchived: true });
		const { result } = render([group]);
		act(() => result.current.data.filter.type.set("archived"));

		const column = result.current.data.columns.find((x) => x.id === "restore") as {
			cell: (ctx: unknown) => { props: { children: { props: { onClick: (e: unknown) => void } } } };
		};
		await act(async () => {
			column.cell({ row: { original: group } }).props.children.props.onClick({ stopPropagation: jest.fn() });
		});

		expect(mockSnapshot.applyAndSave).toHaveBeenCalledWith([
			{ kind: "setGroupArchived", groupId: "cards", archived: false },
		]);
	});

	it.each([
		[
			"a system group",
			makeGroup("Everyone", { isSystem: true }),
			"enterprise.admin.groups.archive.disabled-system",
		],
		[
			"an SSO group",
			makeGroup("ldap", { source: GroupSource.SSO_GROUPS }),
			"enterprise.admin.groups.archive.disabled-system",
		],
		[
			"a workspace owner",
			makeGroup("owners", { isWorkspaceOwner: true }),
			"enterprise.admin.groups.archive.disabled-owner",
		],
	])("will not archive %s and says why", (_title, group, key) => {
		const { result } = render([makeGroup("cards"), group]);
		select(result, ["cards", group.id]);

		expect(result.current.data.archive.disabledReason).toBe(t(key as Parameters<typeof t>[0]));
	});

	it("drops the selection when the filter changes and shows the restore column under Archived", () => {
		const { result } = render([makeGroup("cards"), makeGroup("pilot", { isArchived: true })]);
		select(result, ["cards"]);

		act(() => result.current.data.filter.type.set("archived"));

		expect(result.current.data.selected).toEqual([]);
		expect(result.current.data.rows.map((x) => x.id)).toEqual(["pilot"]);
		expect(result.current.data.columns.map((x) => x.id)).toContain("restore");
	});
});
