/**
 * @jest-environment jsdom
 */
/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */

jest.mock("@app/resolveModule/frontend", () => ({
	__esModule: true,
	default: jest.fn(),
}));

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	__esModule: true,
	default: { fetch: jest.fn() },
}));

jest.mock("@core-ui/downloadResource", () => ({
	downloadFile: jest.fn(),
}));

jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	__esModule: true,
	default: { notify: jest.fn() },
}));

jest.mock("@ui-kit/Toast", () => ({
	toast: jest.fn(),
}));

import resolveFrontendModule from "@app/resolveModule/frontend";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { downloadFile } from "@core-ui/downloadResource";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import t from "@ext/localization/locale/translate";
import { downloadDocxFile } from "@ext/wordExport/components/docxDownload";
import { render, screen } from "@testing-library/react";
import { toast } from "@ui-kit/Toast";

const resolveFrontendModuleMock = resolveFrontendModule as jest.Mock;
const fetchMock = FetchService.fetch as jest.Mock;
const downloadFileMock = downloadFile as jest.Mock;
const notifyErrorMock = ErrorConfirmService.notify as jest.Mock;
const showToastMock = toast as jest.Mock;

const exportParams = { titlePage: false, tocPage: false, titleNumber: false, articleTitle: true };

const apiUrlCreator = {
	getWordSaveUrl: jest.fn(() => ({ toString: () => "/api/word" })),
} as unknown as ApiUrlCreator;

const makeContext = (fileName: string, itemRefPath: string) => ({
	apiUrlCreator,
	isBufferPlatform: false,
	fileName,
	isCategory: false,
	itemRefPath,
});

const createDesktopSaver = (chosenPath: string | null = "/Users/me/Documents/User guide.docx") => {
	const saver = {
		chooseDestination: jest.fn().mockResolvedValue(chosenPath),
		save: jest.fn().mockResolvedValue(undefined),
		showInFolder: jest.fn().mockResolvedValue(undefined),
	};
	resolveFrontendModuleMock.mockImplementation((name: string) =>
		name === "docxFileSaver" ? () => saver : () => null,
	);
	return saver;
};

describe("DOCX export save confirmation on desktop", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		resolveFrontendModuleMock.mockReturnValue(() => null);
		fetchMock.mockResolvedValue({ ok: true, body: Buffer.from("docx-bytes") });
	});

	test("saves to the chosen path and shows a notification naming the file with a Show in folder action", async () => {
		const saver = createDesktopSaver("/Users/me/Documents/Guide v2.docx");

		const saved = await downloadDocxFile(
			makeContext("Guide v2.docx", "docs/guide.md"),
			exportParams,
			new AbortController().signal,
		);

		expect(saved).toBe(true);
		expect(saver.chooseDestination).toHaveBeenCalledWith("Guide v2.docx");
		expect(saver.save).toHaveBeenCalledTimes(1);
		expect(saver.save.mock.calls[0][0]).toBe("/Users/me/Documents/Guide v2.docx");
		expect(Array.from(saver.save.mock.calls[0][1])).toEqual(Array.from(Buffer.from("docx-bytes")));
		expect(downloadFileMock).not.toHaveBeenCalled();

		expect(showToastMock).toHaveBeenCalledTimes(1);
		const [title, options] = showToastMock.mock.calls[0];
		expect(title).toBe(t("export.docx.saved.title"));
		expect(options).toMatchObject({ status: "success", size: "lg", focus: "medium" });
		render(<>{options.description}</>);
		expect(screen.getByText("Guide v2.docx").tagName).toBe("CODE");
		expect(options.primaryAction.title).toBe(t("export.docx.saved.showInFolder"));

		options.primaryAction.onClick();
		expect(saver.showInFolder).toHaveBeenCalledWith("/Users/me/Documents/Guide v2.docx");
	});

	test("extracts the file name from Windows paths in the saved notification", async () => {
		const saver = createDesktopSaver("C:\\Users\\me\\Documents\\Release Notes.docx");

		await downloadDocxFile(
			makeContext("Release Notes.docx", "docs/release.md"),
			exportParams,
			new AbortController().signal,
		);

		const [, options] = showToastMock.mock.calls[0];
		render(<>{options.description}</>);
		expect(screen.getByText("Release Notes.docx").tagName).toBe("CODE");
		options.primaryAction.onClick();
		expect(saver.showInFolder).toHaveBeenCalledWith("C:\\Users\\me\\Documents\\Release Notes.docx");
	});

	test("cancelling the Save dialog starts no export and shows no notification", async () => {
		const saver = createDesktopSaver(null);

		const saved = await downloadDocxFile(
			makeContext("Guide.docx", "docs/guide.md"),
			exportParams,
			new AbortController().signal,
		);

		expect(saved).toBe(false);
		expect(fetchMock).not.toHaveBeenCalled();
		expect(saver.save).not.toHaveBeenCalled();
		expect(showToastMock).not.toHaveBeenCalled();
	});

	test("cancelling while the Save dialog is open prevents export after the dialog closes", async () => {
		let resolveDestination!: (path: string | null) => void;
		const saver = createDesktopSaver();
		saver.chooseDestination.mockImplementation(
			() =>
				new Promise<string | null>((resolve) => {
					resolveDestination = resolve;
				}),
		);
		const controller = new AbortController();

		const pending = downloadDocxFile(makeContext("Guide.docx", "docs/guide.md"), exportParams, controller.signal);
		controller.abort();
		resolveDestination("/Users/me/Documents/Guide.docx");
		expect(await pending).toBe(false);

		expect(fetchMock).not.toHaveBeenCalled();
		expect(saver.save).not.toHaveBeenCalled();
		expect(showToastMock).not.toHaveBeenCalled();
	});

	test("reports write failures through ErrorConfirmService and does not show the saved notification", async () => {
		const saver = createDesktopSaver("/Users/me/Documents/Locked.docx");
		const writeError = new Error("Permission denied (os error 13)");
		saver.save.mockRejectedValue(writeError);

		const saved = await downloadDocxFile(
			makeContext("Locked.docx", "docs/locked.md"),
			exportParams,
			new AbortController().signal,
		);

		expect(saved).toBe(false);
		expect(showToastMock).not.toHaveBeenCalled();
		expect(notifyErrorMock).toHaveBeenCalledTimes(1);
		const error = notifyErrorMock.mock.calls[0][0];
		expect(error.title).toBe(t("export.docx.saveError.title"));
		expect(error.message).toContain("Locked.docx");
		expect(error.cause).toBe(writeError);
	});

	test("does not write or notify when the export request fails", async () => {
		const saver = createDesktopSaver("/Users/me/Documents/Guide.docx");
		fetchMock.mockResolvedValue({ ok: false });

		const saved = await downloadDocxFile(
			makeContext("Guide.docx", "docs/guide.md"),
			exportParams,
			new AbortController().signal,
		);

		expect(saved).toBe(false);
		expect(saver.save).not.toHaveBeenCalled();
		expect(showToastMock).not.toHaveBeenCalled();
	});

	test("keeps browser download without a desktop toast when no desktop file saver is available", async () => {
		const saved = await downloadDocxFile(
			makeContext("Guide.docx", "docs/guide.md"),
			exportParams,
			new AbortController().signal,
		);

		expect(saved).toBe(true);
		expect(downloadFileMock).toHaveBeenCalledWith(Buffer.from("docx-bytes"), MimeTypes.docx, "Guide.docx");
		expect(showToastMock).not.toHaveBeenCalled();
	});
});
