import Caption from "@components/controls/Caption";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { createRef } from "react";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

const renderCaption = (text = "") => {
	const onUpdate = jest.fn();
	const ref = createRef<HTMLTextAreaElement>();
	render(
		<Caption
			editor={{} as Editor}
			getPos={() => 0}
			onLoseFocus={jest.fn()}
			onUpdate={onUpdate}
			ref={ref}
			text={text}
			visible
		/>,
	);
	const input = screen.getByPlaceholderText("signature") as HTMLTextAreaElement;
	// jsdom leaves the caret of a textarea at the start; a person who clicks into the caption ends up at its end
	input.setSelectionRange(input.value.length, input.value.length);
	return { onUpdate, input };
};

const setNativeValue = (input: HTMLTextAreaElement, value: string) =>
	Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(input, value);

const typeChar = (input: HTMLTextAreaElement, char: string) => {
	const caret = input.selectionStart ?? input.value.length;
	setNativeValue(input, input.value.slice(0, caret) + char + input.value.slice(caret));
	input.setSelectionRange(caret + char.length, caret + char.length);
	fireEvent.input(input, { data: char, inputType: "insertText" });
};

describe("Caption", () => {
	test("turns a typed double hyphen into a dash, as the article text does", () => {
		const { onUpdate, input } = renderCaption("Схема ");

		typeChar(input, "-");
		typeChar(input, "-");

		expect(input.value).toBe("Схема —");
		expect(onUpdate).toHaveBeenLastCalledWith("Схема —");
	});

	test("puts typed quotes as guillemets", () => {
		const { onUpdate, input } = renderCaption("");

		for (const char of '"Рис"') typeChar(input, char);

		expect(input.value).toBe("«Рис»");
		expect(onUpdate).toHaveBeenLastCalledWith("«Рис»");
	});

	test("replaces in the middle of the caption and keeps the caret after the replacement", () => {
		const { input } = renderCaption("A B");
		input.setSelectionRange(1, 1);

		typeChar(input, "-");
		typeChar(input, ">");

		expect(input.value).toBe("A→ B");
		expect(input.selectionStart).toBe(2);
	});

	test("leaves pasted text as it is", () => {
		const { onUpdate, input } = renderCaption("");

		setNativeValue(input, "a--b");
		fireEvent.input(input, { inputType: "insertFromPaste" });

		expect(input.value).toBe("a--b");
		expect(onUpdate).toHaveBeenLastCalledWith("a--b");
	});
});
