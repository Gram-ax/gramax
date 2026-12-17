import { act, renderHook } from "@testing-library/react";
import { Children, type ComponentProps, isValidElement } from "react";
import { makeAggregate, makeGroup } from "../../../__tests__/fixtures";
import { GroupSource } from "../../../workspace/components/access/components/group/types/GroupTypes";
import { AddGroupSheet } from "../../dialog/AddGroupSheet";
import { useGroupAccessPickerDialog } from "../useGroupAccessPickerDialog";
import { useGroupAccessPickerDialogContent } from "../useGroupAccessPickerDialogContent";

jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => ({ ssoGroupsEnabled: false }),
}));

describe("catalog group picker", () => {
	const aggregate = makeAggregate({
		groups: [
			makeGroup("active"),
			makeGroup("obsolete"),
			makeGroup("archived", { isArchived: true }),
			makeGroup("system", { isSystem: true }),
			makeGroup("sso", { source: GroupSource.SSO_GROUPS }),
		],
		groupToUsers: [
			["active", []],
			["archived", []],
		],
	});
	const preselected = new Set(["draft-in-card"]);

	const render = (onPicked = jest.fn()) => {
		const hook = renderHook(() => {
			const picker = useGroupAccessPickerDialog({ onPicked });
			const content = useGroupAccessPickerDialogContent({ ...picker, aggregate, preselected });
			return { picker, content };
		});
		const getAddGroupSheet = () => {
			const sheet = Children.toArray(hook.result.current.content.headerControls.props.children).find(
				(child) => isValidElement(child) && child.type === AddGroupSheet,
			);
			if (!isValidElement<ComponentProps<typeof AddGroupSheet>>(sheet)) throw new Error("Missing group form");
			return sheet.props;
		};
		return { ...hook, onPicked, getAddGroupSheet };
	};

	it("keeps configured active, system, and SSO groups in the list", () => {
		const { result } = render();

		expect(result.current.content.data.rows.map(({ group }) => group.id)).toEqual(["active", "system", "sso"]);
	});

	it("returns a creation draft for the selected new group and reserves the draft IDs", async () => {
		const { result, onPicked, getAddGroupSheet } = render();

		expect(getAddGroupSheet().existingKeys.has("draft-in-card")).toBe(true);
		act(() => getAddGroupSheet().onCreate("new-group"));
		expect(getAddGroupSheet().existingKeys.has("new-group")).toBe(true);
		expect(onPicked).not.toHaveBeenCalled();

		await act(() => result.current.picker.picked());
		expect(onPicked).toHaveBeenCalledWith([
			{ group: makeGroup("new-group", { pendingCreation: true }), role: "reader" },
		]);
	});
});
