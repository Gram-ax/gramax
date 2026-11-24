import { fireEvent, render, screen } from "@testing-library/react";
import { InlineValueInput } from "./InlineValueInput";

const renderInput = (value = "1") => {
	const onCommit = jest.fn();
	render(<InlineValueInput label="Min" onCommit={onCommit} value={value} />);
	return { onCommit, input: screen.getByRole("textbox", { name: "Min" }) };
};

describe("InlineValueInput", () => {
	test("commits the typed text when the author leaves the field", () => {
		const { onCommit, input } = renderInput();
		fireEvent.change(input, { target: { value: "18" } });
		expect(onCommit).not.toHaveBeenCalled();
		fireEvent.blur(input);
		expect(onCommit).toHaveBeenCalledWith("18");
	});

	test("Escape drops the draft", () => {
		const { onCommit, input } = renderInput();
		fireEvent.change(input, { target: { value: "18" } });
		fireEvent.keyDown(input, { key: "Escape" });
		fireEvent.blur(input);
		expect(onCommit).not.toHaveBeenCalled();
		expect(input).toHaveProperty("value", "1");
	});

	test("an unchanged value is not committed", () => {
		const { onCommit, input } = renderInput();
		fireEvent.blur(input);
		expect(onCommit).not.toHaveBeenCalled();
	});

	test("grows with its text", () => {
		const { input } = renderInput("1");
		fireEvent.change(input, { target: { value: "12345" } });
		expect(input).toHaveProperty("size", 5);
	});
});
