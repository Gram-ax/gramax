import { fireEvent, render, screen } from "@testing-library/react";
import { normalizeToApprover, SelectApproversInput } from "./SelectApproversInput";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

const email = "krasovakse@eco.rshb.ru";

const renderInput = () => {
	const onChange = jest.fn();
	render(<SelectApproversInput approvers={[]} onChange={onChange} placeholder="email-input-hint" />);
	return { onChange, input: screen.getByPlaceholderText("email-input-hint") as HTMLInputElement };
};

describe("SelectApproversInput", () => {
	test("adds the typed email on Enter", () => {
		const { onChange, input } = renderInput();

		fireEvent.change(input, { target: { value: email } });
		fireEvent.keyDown(input, { key: "Enter" });

		expect(onChange).toHaveBeenCalledWith([normalizeToApprover(email)]);
		expect(input.value).toBe("");
	});

	test("adds the typed email when the input loses focus, so submit does not drop it", () => {
		const { onChange, input } = renderInput();

		fireEvent.change(input, { target: { value: email } });
		fireEvent.blur(input);

		expect(onChange).toHaveBeenCalledWith([normalizeToApprover(email)]);
		expect(input.value).toBe("");
	});

	test("keeps text that is not an email in the input on blur", () => {
		const { onChange, input } = renderInput();

		fireEvent.change(input, { target: { value: "krasovakse" } });
		fireEvent.blur(input);

		expect(onChange).not.toHaveBeenCalled();
		expect(input.value).toBe("krasovakse");
	});
});
