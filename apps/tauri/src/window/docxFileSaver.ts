import rustCall from "@app/resolveModule/rustcall";
import type { DocxFileSaver } from "@ext/export/DocxFileSaver";
import { save } from "@tauri-apps/plugin-dialog";
import * as tauriCommands from "./commands";

export const splitFilePath = (filePath: string): { root: string; name: string } => {
	const slashIndex = Math.max(filePath.lastIndexOf("/"), filePath.lastIndexOf("\\"));
	if (slashIndex === -1) return { root: ".", name: filePath };

	const dir = filePath.slice(0, slashIndex);
	const name = filePath.slice(slashIndex + 1);
	const root = dir === "" || /^[a-zA-Z]:$/.test(dir) ? filePath.slice(0, slashIndex + 1) : dir;
	return { root, name };
};

export const createDesktopDocxFileSaver = (): DocxFileSaver => ({
	chooseDestination: (fileName) =>
		save({
			defaultPath: fileName,
			filters: [{ name: "DOCX", extensions: ["docx"] }],
		}),
	save: async (path, data) => {
		const { root, name } = splitFilePath(path);
		await rustCall("fs.write_file", { scope: { kind: "disk", root }, path: name, content: data });
	},
	showInFolder: tauriCommands.showInFolder,
});
