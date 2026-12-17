/**
 * @jest-environment jsdom
 */

import { fireEvent, render, screen } from "@testing-library/react";
import SendDiagnosticsConfirm from "./SendDiagnosticsConfirm";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

const onCancel = jest.fn();
const confirm = (sending: boolean) =>
	render(<SendDiagnosticsConfirm onCancel={onCancel} onSend={jest.fn()} sending={sending} />);

beforeEach(() => onCancel.mockClear());

describe("the confirmation before sending logs", () => {
	test("says the logs are on their way while they are", () => {
		confirm(true);

		const button = screen.getByRole("button", { name: "app-settings.diagnostics.confirm.sending" });
		expect(button).toHaveProperty("disabled", true);
	});

	test("offers to send before the reader confirms", () => {
		confirm(false);

		expect(screen.getByRole("button", { name: "app-settings.diagnostics.confirm.submit" })).toHaveProperty(
			"disabled",
			false,
		);
	});

	test("cannot be cancelled while the logs are on their way: they would leave anyway", () => {
		confirm(true);

		expect(screen.getByRole("button", { name: "cancel" })).toHaveProperty("disabled", true);
		fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
		expect(onCancel).not.toHaveBeenCalled();
	});

	test("is cancelled by Escape before the reader confirms", () => {
		confirm(false);

		fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
		expect(onCancel).toHaveBeenCalledTimes(1);
	});
});
