import { renderHook } from "@testing-library/react";
import { makeAggregate, makeGroup } from "../../../__tests__/fixtures";
import { useGroupPickerDialogContent } from "../useGroupPickerDialogContent";

const mockSettings = { ssoGroupsEnabled: false, searchGroups: jest.fn() };

jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => mockSettings,
}));

describe("useGroupPickerDialogContent", () => {
	it("offers active groups from the group configuration even if they have no members", () => {
		const aggregate = makeAggregate({
			groups: [makeGroup("team"), makeGroup("old", { isArchived: true }), makeGroup("referenced-only")],
			groupToUsers: [
				["team", []],
				["old", []],
			],
		});
		const { result } = renderHook(() =>
			useGroupPickerDialogContent({
				aggregate,
				preselected: new Set(),
				setRowsMap: jest.fn(),
			}),
		);

		expect(result.current.data.rows.map((x) => x.id)).toEqual(["team"]);
	});
});
