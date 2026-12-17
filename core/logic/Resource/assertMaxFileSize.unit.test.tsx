import assertMaxFileSize, { MAX_FILE_SIZE, MAX_FILE_SIZE_MB } from "@core/Resource/assertMaxFileSize";
import { ErrorDialog } from "@ext/errorHandlers/client/components/ErrorDialog";
import describeError from "@ext/errorHandlers/client/logic/describeError";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import serializeError from "@ext/errorHandlers/logic/serializeError";
import en from "@ext/localization/locale/locale.en";
import ru from "@ext/localization/locale/locale.ru";
import t from "@ext/localization/locale/translate";
import { render, screen } from "@testing-library/react";
import { Dialog } from "@ui-kit/Dialog";

// `jest.setup.js` stubs only the dialog parts it needs; the error dialog's header is not one of them.
jest.mock("@ui-kit/Dialog", () => ({
	...jest.requireActual("@ui-kit/Dialog"),
	DialogHeader: "div",
}));

// Simulate web/desktop with a diagnostics receiver where tracing and send-logs controls appear on unexpected failures.
jest.mock("@ext/loggers/diagnostics/logic/sessionDiagnostics", () => ({
	...jest.requireActual("@ext/loggers/diagnostics/logic/sessionDiagnostics"),
	canRecordDiagnostics: () => true,
}));

jest.mock("@ext/loggers/diagnostics/logic/uploadDiagnostics", () => ({
	...jest.requireActual("@ext/loggers/diagnostics/logic/uploadDiagnostics"),
	useDiagnosticsReceiverUrl: () => "https://diagnostics.example.com",
}));

const catchOverLimit = (): DefaultError => {
	try {
		assertMaxFileSize(MAX_FILE_SIZE + 1);
	} catch (error) {
		return error as DefaultError;
	}
	throw new Error("expected assertMaxFileSize to throw");
};

describe("assertMaxFileSize", () => {
	test("allows files up to the limit inclusive", () => {
		expect(() => assertMaxFileSize(MAX_FILE_SIZE)).not.toThrow();
	});

	test("marks an oversized attachment as an expected user-action error across the API", () => {
		const error = catchOverLimit();
		expect(error).toBeInstanceOf(DefaultError);
		expect(error.isWarning).toBe(true);

		const overTheWire = JSON.parse(JSON.stringify(serializeError(error))) as DefaultError;
		const described = describeError(overTheWire);
		expect(described.kind).toBe("user-action");
		expect(described.showCause).toBe(false);
		expect(described.template).toEqual({
			key: "article.error.resource-too-large.desc",
			values: { maxSizeMb: String(MAX_FILE_SIZE_MB) },
		});
	});

	test("renders ErrorDialog without tracing hint or send-logs actions", () => {
		const overTheWire = JSON.parse(JSON.stringify(serializeError(catchOverLimit()))) as DefaultError;

		render(
			<Dialog open>
				<ErrorDialog error={overTheWire} />
			</Dialog>,
		);

		expect(screen.getByText(t("article.error.resource-too-large.title"))).toBeTruthy();
		expect(screen.getByText(String(MAX_FILE_SIZE_MB))).toBeTruthy();
		expect(screen.queryByText(t("app-settings.diagnostics.retry-hint"))).toBeNull();
		expect(screen.queryByRole("button", { name: t("app-settings.diagnostics.enable") })).toBeNull();
		expect(screen.queryByRole("button", { name: t("app-settings.diagnostics.send-logs") })).toBeNull();
		expect(screen.getByRole("button", { name: t("close") })).toBeTruthy();
	});

	test("keeps RU and EN resource-too-large copy concise and formatted in two paragraphs", () => {
		expect(ru.article.error["resource-too-large"].desc).not.toMatch(/а это|поменьше/i);
		expect(ru.article.error["resource-too-large"].desc.split("\n")).toHaveLength(2);
		expect(en.article.error["resource-too-large"].desc).not.toMatch(/which is the attachment limit/i);
		expect(en.article.error["resource-too-large"].desc.split("\n")).toHaveLength(2);
	});
});
