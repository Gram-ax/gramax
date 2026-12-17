import type DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";
import { act, render } from "@testing-library/react";
import ErrorConfirmService from "./ErrorConfirmService";

let mockShownError: DefaultError = null;

jest.mock("./components/ErrorModal", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: ({ error }: { error: DefaultError }) => {
		mockShownError = error;
		return null;
	},
}));

const renderProvider = () =>
	render(
		<ErrorConfirmService.Provider>
			<div />
		</ErrorConfirmService.Provider>,
	);

describe("ErrorConfirmService", () => {
	beforeEach(() => {
		mockShownError = null;
	});

	test.each([
		["an empty message", { message: "" }],
		["no message", {}],
		["a blank message", { message: "  " }],
		["an empty message from a failed command", { message: "", props: { errorCode: "default" } }],
	])("shows the generic failure text for an error with %s", (_, error) => {
		renderProvider();

		act(() => ErrorConfirmService.notify(error as DefaultError));

		expect(mockShownError.title).toBe(t("app.error.command-failed.title"));
		expect(mockShownError.message).toBe(t("app.error.command-failed.body"));
	});

	test("keeps the technical details of an error with an empty message", () => {
		renderProvider();
		const cause = new Error("search server answered 502");
		const error = { message: "", cause, props: { errorCode: "default", showCause: true, version: "2026.10.1" } };

		act(() => ErrorConfirmService.notify(error as unknown as DefaultError));

		expect(mockShownError.cause).toBe(cause);
		expect(mockShownError.props).toMatchObject({ showCause: true, version: "2026.10.1", html: true });
	});

	test("keeps the technical details of an empty error with no cause: nothing else is known about it", () => {
		renderProvider();

		act(() => ErrorConfirmService.notify({ message: "", props: { errorCode: "default" } } as DefaultError));

		expect(mockShownError.props.showCause).toBe(true);
	});

	test("shows an error with text as it is", () => {
		renderProvider();
		const error = { message: "Catalog not found" } as DefaultError;

		act(() => ErrorConfirmService.notify(error));

		expect(mockShownError).toBe(error);
	});

	test("leaves an error with its own component as it is", () => {
		renderProvider();
		const error = { message: "", props: { errorCode: "git-merge-conflict" } } as unknown as DefaultError;

		act(() => ErrorConfirmService.notify(error));

		expect(mockShownError).toBe(error);
	});
});
