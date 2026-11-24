import t from "@ext/localization/locale/translate";
import { act, renderHook } from "@testing-library/react";
import { useAddGroupSheet } from "../useAddGroupSheet";

describe("useAddGroupSheet", () => {
	const render = () => {
		const onCreate = jest.fn();
		const result = renderHook(() =>
			useAddGroupSheet({
				open: true,
				onOpenChange: jest.fn(),
				existingKeys: new Set(["cards", "team"]),
				archivedKeys: new Set(["cards"]),
				onCreate,
			}),
		);
		return { ...result, onCreate };
	};

	it.each([
		["cards", "enterprise.admin.groups.archive.exists"],
		["team", "enterprise.admin.groups.errors.exists"],
	])("refuses the name of an existing group %s with its own message", (name, key) => {
		const { result, onCreate } = render();

		act(() => result.current.handleChange(name));
		act(() => result.current.handleAdd());

		expect(result.current.error).toBe(t(key as Parameters<typeof t>[0]));
		expect(onCreate).not.toHaveBeenCalled();
	});
});
