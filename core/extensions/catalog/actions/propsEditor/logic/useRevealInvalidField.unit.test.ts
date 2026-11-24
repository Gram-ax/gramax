import { act, renderHook } from "@testing-library/react";
import type { FieldErrors } from "react-hook-form";
import type { FormData } from "./createFormSchema";
import { useRevealInvalidField } from "./useRevealInvalidField";

const setup = () => {
	const onActiveTabChange = jest.fn();
	const { result } = renderHook(() => useRevealInvalidField(onActiveTabChange));

	const form = document.createElement("form");
	form.innerHTML = '<input name="valid" /><div><input name="invalid" aria-invalid="true" /></div>';
	document.body.append(form);
	result.current.formRef.current = form;

	const reveal = (errors: FieldErrors<FormData>) => act(() => result.current.revealInvalidField(errors));
	return { reveal, onActiveTabChange, invalidInput: form.querySelector<HTMLInputElement>('[name="invalid"]') };
};

afterEach(() => {
	document.body.innerHTML = "";
});

describe("useRevealInvalidField", () => {
	it.each([
		[{ title: { type: "too_small" } }, "general"],
		[{ url: { type: "custom" } }, "storage"],
		[{ description: { type: "too_big" } }, "general"],
		[{ lfs: { patterns: { type: "custom" } } }, "lfs"],
	])("opens the tab of the invalid field %j", (errors, tab) => {
		const { reveal, onActiveTabChange } = setup();

		reveal(errors as FieldErrors<FormData>);

		expect(onActiveTabChange).toHaveBeenCalledWith(tab);
	});

	it("opens the tab of the first invalid field in form order", () => {
		const { reveal, onActiveTabChange } = setup();

		reveal({ url: { type: "custom" }, title: { type: "too_small" } } as FieldErrors<FormData>);

		expect(onActiveTabChange).toHaveBeenCalledWith("general");
	});

	it("focuses the first control marked invalid", () => {
		const { reveal, invalidInput } = setup();

		reveal({ url: { type: "custom" } } as FieldErrors<FormData>);

		expect(document.activeElement).toBe(invalidInput);
	});
});
