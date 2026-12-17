jest.mock("@app/resolveModule/rustcall", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn(),
}));

jest.mock("@tauri-apps/plugin-dialog", () => ({
	save: jest.fn(),
}));

jest.mock("../commands", () => ({
	showInFolder: jest.fn(),
}));

import rustCall from "@app/resolveModule/rustcall";
import { save } from "@tauri-apps/plugin-dialog";
import * as tauriCommands from "../commands";
import { createDesktopDocxFileSaver, splitFilePath } from "../docxFileSaver";

const rustCallMock = rustCall as jest.Mock;
const dialogSaveMock = save as jest.Mock;
const showInFolderMock = tauriCommands.showInFolder as jest.Mock;

describe("desktop DOCX file saver", () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	test.each([
		["/Users/me/Documents/Guide.docx", { root: "/Users/me/Documents", name: "Guide.docx" }],
		["/Guide.docx", { root: "/", name: "Guide.docx" }],
		["C:\\Users\\me\\Documents\\Guide.docx", { root: "C:\\Users\\me\\Documents", name: "Guide.docx" }],
		["C:\\Guide.docx", { root: "C:\\", name: "Guide.docx" }],
		["\\\\server\\share\\Guide.docx", { root: "\\\\server\\share", name: "Guide.docx" }],
	])("splits %s into disk scope root and file name", (filePath, expected) => {
		expect(splitFilePath(filePath)).toEqual(expected);
	});

	test("opens the native Save dialog with the suggested DOCX name and filter", async () => {
		dialogSaveMock.mockResolvedValue("/Users/me/Documents/Guide.docx");
		const saver = createDesktopDocxFileSaver();

		const chosen = await saver.chooseDestination("Guide.docx");

		expect(chosen).toBe("/Users/me/Documents/Guide.docx");
		expect(dialogSaveMock).toHaveBeenCalledWith({
			defaultPath: "Guide.docx",
			filters: [{ name: "DOCX", extensions: ["docx"] }],
		});
	});

	test("writes bytes through fs.write_file into the chosen folder", async () => {
		rustCallMock.mockResolvedValue(undefined);
		const saver = createDesktopDocxFileSaver();
		const bytes = new Uint8Array([1, 2, 3]);

		await saver.save("C:\\Users\\me\\Documents\\Guide.docx", bytes);

		expect(rustCallMock).toHaveBeenCalledWith("fs.write_file", {
			scope: { kind: "disk", root: "C:\\Users\\me\\Documents" },
			path: "Guide.docx",
			content: bytes,
		});
	});

	test("delegates showInFolder directly to the desktop command on all platforms", async () => {
		showInFolderMock.mockResolvedValue(undefined);
		const saver = createDesktopDocxFileSaver();

		await saver.showInFolder("/Users/me/Documents/Guide.docx");
		await saver.showInFolder("C:\\Users\\me\\Documents\\Guide.docx");
		await saver.showInFolder("/home/me/Documents/Guide.docx");

		expect(showInFolderMock).toHaveBeenNthCalledWith(1, "/Users/me/Documents/Guide.docx");
		expect(showInFolderMock).toHaveBeenNthCalledWith(2, "C:\\Users\\me\\Documents\\Guide.docx");
		expect(showInFolderMock).toHaveBeenNthCalledWith(3, "/home/me/Documents/Guide.docx");
	});
});
