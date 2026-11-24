import { renderHook } from "@testing-library/react";
import { makeAggregate, makeGroup } from "../../../__tests__/fixtures";
import { useGroupPickerDialogContent } from "../useGroupPickerDialogContent";

const mockSettings = { ssoGroupsEnabled: false, searchGroups: jest.fn() };

jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => mockSettings,
}));

describe("useGroupPickerDialogContent", () => {
	it("does not offer archived groups", () => {
		const aggregate = makeAggregate({ groups: [makeGroup("team"), makeGroup("old", { isArchived: true })] });
		const setRowsMap = jest.fn();
		const setSelection = jest.fn();

		const { result } = renderHook(() =>
			useGroupPickerDialogContent({
				aggregate,
				preselected: new Set(),
				rowsMap: new Map(),
				setRowsMap,
				setSelection,
			}),
		);

		expect(result.current.data.rows.map((x) => x.id)).toEqual(["team"]);
	});
});
