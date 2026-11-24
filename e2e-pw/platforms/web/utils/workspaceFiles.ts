import type { Page } from "@playwright/test";
import { evaluateOnApp } from "@utils/app";

export const fileExists = (page: Page, path: string) =>
	evaluateOnApp(
		page,
		async (path) => {
			const app = await window.app!;
			return app.wm.current().getFileProvider().exists(window.debug.intoPath(path));
		},
		path,
	);

export const readFile = (page: Page, path: string) =>
	evaluateOnApp(
		page,
		async (path) => {
			const app = await window.app!;
			return app.wm.current().getFileProvider().read(window.debug.intoPath(path));
		},
		path,
	);

export const readBytes = async (page: Page, path: string) =>
	Buffer.from(
		await evaluateOnApp(
			page,
			async (path) => {
				const app = await window.app!;
				return Array.from(await app.wm.current().getFileProvider().readAsBinary(window.debug.intoPath(path)));
			},
			path,
		),
	);

export const fileSize = (page: Page, path: string) =>
	evaluateOnApp(
		page,
		async (path) => {
			const app = await window.app!;
			return (await app.wm.current().getFileProvider().getStat(window.debug.intoPath(path))).size;
		},
		path,
	);

/** The workspace paths of the files under `dir`, at any depth; none when there is no `dir`. */
export const filesUnder = (page: Page, dir: string) =>
	evaluateOnApp(
		page,
		async (dir) => {
			const app = await window.app!;
			const fp = app.wm.current().getFileProvider();
			type Dir = ReturnType<typeof window.debug.intoPath>;
			const files: string[] = [];
			const walk = async (path: Dir) => {
				for (const item of await fp.getItems(path)) {
					if (item.type === "file") files.push(item.path.value);
					else await walk(item.path);
				}
			};
			const root = window.debug.intoPath(dir);
			if (await fp.exists(root)) await walk(root);
			return files;
		},
		dir,
	);
