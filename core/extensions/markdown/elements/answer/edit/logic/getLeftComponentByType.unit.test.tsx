import { fireEvent, render } from "@testing-library/react";
import { getLeftComponentByType } from "./getLeftComponentByType";

describe("getLeftComponentByType", () => {
	test.each(["radio", "checkbox"] as const)(
		"%s is not editable, so arrow keys in the editor skip it instead of landing after the answer",
		(type) => {
			const { container } = render(getLeftComponentByType({ type, value: false, onChange: () => {} }));
			expect(container.firstElementChild?.getAttribute("contenteditable")).toBe("false");
		},
	);

	test.each(["radio", "checkbox"] as const)("%s without onChange renders a disabled, inert mark", (type) => {
		const { getByRole } = render(getLeftComponentByType({ type, value: false, disabled: true }));
		const mark = getByRole(type);

		expect(mark.hasAttribute("disabled")).toBe(true);
		expect(() => {
			fireEvent.pointerDown(mark);
			fireEvent.click(mark);
		}).not.toThrow();
	});
});
