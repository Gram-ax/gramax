import AppError from "@ext/errorHandlers/client/components/AppError";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import { fireEvent, render, screen } from "@testing-library/react";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

const RAW =
	'PermissionDenied: Access denied. (os error 5);\nargs: { "path": "plugins/SearchMetricsPlugin/manifest.json" }';

describe("AppError", () => {
	test("an unrecognised failure says so in words and keeps its raw text under technical details", () => {
		const cause = new Error(RAW);
		render(<AppError error={new DefaultError(null, cause, { errorCode: ErrorCode.CommandFailed })} />);

		expect(screen.getByText("app.error.cannot-load")).toBeTruthy();
		expect(screen.getByText(/app\.error\.command-failed\.body/)).toBeTruthy();
		expect(screen.queryByText(/PermissionDenied/)).toBeNull();

		fireEvent.click(screen.getByText("technical-details"));
		expect(screen.getByText(/PermissionDenied/)).toBeTruthy();
	});

	test("a failure written for the reader shows its own text", () => {
		render(<AppError error={new DefaultError("The workspace folder is gone")} />);

		expect(screen.getByText("The workspace folder is gone")).toBeTruthy();
	});
});
