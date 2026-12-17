import { env } from "@app/resolveModule/env";
import getApp from "@app/web/app";
import getCommands from "@app/web/commands";
import type { UnsubscribeToken } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import { downloadZipArchive, type ZipArchiveOptions } from "@core/FileProvider/utils/createZipArchive";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import { events as apiEvents } from "@core-ui/hooks/useApi";
import { setAgentChatHealthcheck } from "@ext/agent/components/store/AgentChatHealthcheckStore";
import { setAgentChatIsOpen } from "@ext/agent/components/store/AgentChatIsOpenStore";
import { AGENT_SKILLS_PANEL_ID } from "@ext/agent/components/types/constants";
import * as git from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";
import GitStash from "@ext/git/core/model/GitStash";
import WebStashCache from "@ext/git/core/WebStashCache/WebStashCache";
import ConsoleLogger from "@ext/loggers/ConsoleLogger";
import { LogLevel } from "@ext/loggers/Logger";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import type { Editor } from "@tiptap/core";
import { useFloatingPanelStore } from "@ui-kit/FloatingPanel";

export const agentChat = (isOpen = true) => setAgentChatIsOpen(isOpen);

export { setAgentChatHealthcheck };

export const agentSkills = (isOpen = true) => useFloatingPanelStore.getState().setIsOpen(AGENT_SKILLS_PANEL_ID, isOpen);

export const clear = async () => {
	console.log("Delete all");
	const app = await getApp();
	const fp = app.wm.current().getFileProvider();

	const items = await fp.getItems(Path.empty);

	await Promise.all(items.map((item) => fp.delete(item.path)));
	await fp.getItems(Path.empty);
};

export const items = async () => {
	const app = await getApp();
	const fp = app.wm.current().getFileProvider();

	let str = "Files of \n";
	const showFiles = async (path: Path, deep: number) => {
		const items = await fp.getItems(path);
		for (const item of items) {
			for (let i = 0; i < deep; i++) str += "\t";
			if (!item.isDirectory()) {
				const stats = await fp.getStat(item.path);
				str += `📄 ${item.name} ${stats.size}B\n`;
				continue;
			}
			str += `📂 ${item.name}\n`;
			await showFiles(item.path, deep + 1);
		}
	};

	await showFiles(Path.empty, 0);
	console.log(str);
};

export { RouterPathProvider };

export const app = async () => await getApp();

export const fs = {
	read: async (path: string) => {
		const app = await getApp();
		const fp = app.wm.current().getFileProvider();
		if ((await fp.getStat(new Path(path))).isDirectory()) {
			const items = await fp.getItems(new Path(path));
			items.forEach((i) => console.log(i.path.value));
		} else {
			const content = await fp.read(new Path(path));
			console.log(content);
		}
	},
	delete: async (path: string) => {
		const app = await getApp();
		const fp = app.wm.current().getFileProvider();
		await fp.delete(new Path(path));
	},
};

export const status = async (repoPath: string) => {
	return await git.status({ repoPath, index: false });
};

export const commands = async () => getCommands(await app());

export const intoPath = (path: string) => new Path(path);

export { env };

export const logger = new ConsoleLogger();

logger.setLogLevel(LogLevel.error);

export const clearLockFiles = async (catalogName: string) => {
	const app = await getApp();
	const fp = app.wm.current().getFileProvider();
	const remotesPath = new Path([catalogName, ".git/refs/remotes/origin"]);
	const gxLock = new Path([catalogName, ".git/.gx-lock"]);

	const deleteLocks = async (path: Path) => {
		const items = await fp.readdir(path);
		for (const item of items) {
			const itemPath = path.join(new Path(item));
			if (await fp.isFolder(itemPath)) {
				await deleteLocks(itemPath);
			} else {
				if (item.endsWith(".lock")) {
					await fp.delete(itemPath);
				}
			}
		}
	};

	if (await fp.exists(gxLock)) await fp.delete(gxLock);
	await deleteLocks(remotesPath);
};

const isNotFound = (error: unknown) => {
	const { name, code } = (error ?? {}) as { name?: string; code?: string };
	return name === "NotFound" || code === "NotFound" || name === "ENOENT" || code === "ENOENT";
};

export const clearGxLock = async () => {
	const app = await getApp();
	const fp = app.wm.current().getFileProvider();
	let i = 0;

	for (const [name] of app.wm.current().getAllCatalogs()) {
		const gxLock = new Path([name, ".git/.gx-lock"]);
		if (!(await fp.exists(gxLock))) continue;
		// The lock belongs to a git operation that may be finishing right now: it can go away between
		// the check and the delete, and a lock that is gone is exactly the state wanted here.
		await fp.delete(gxLock).catch((error) => {
			if (!isNotFound(error)) throw error;
		});
		i++;
	}
	console.log(`deleted ${i} gx-lock files`);
};

export const gitAddAll = async (catalogName: string) => {
	const app = await getApp();
	const { gvc } = (await app.wm.current().getContextlessCatalog(catalogName)).repo;
	await gvc?.add();
};

export const gitStashes = (catalogName?: string) => {
	return catalogName ? WebStashCache.getStashCache(catalogName) : WebStashCache.getAllStashCaches();
};

export const gitApplyStash = async (catalogName: string, stashOid: string) => {
	const app = await getApp();
	const { gvc } = (await app.wm.current().getContextlessCatalog(catalogName)).repo;
	await gvc?.applyStash(new GitStash(stashOid));
};

/**
 * The stashes the repository actually holds, newest first — `git stash list`.
 *
 * Not the same question as `gitStashes`, which reads `WebStashCache`: that is a log of stashes ever
 * created and keeps naming ones that were dropped long ago.
 */
export const gitStashList = async (catalogName: string) => {
	const app = await getApp();
	const { gvc } = (await app.wm.current().getContextlessCatalog(catalogName)).repo;
	return (await gvc?.listStashes()) ?? [];
};

/** Whether the repository still holds this stash. */
export const gitStashExists = async (catalogName: string, stashOid: string) => {
	return (await gitStashList(catalogName)).some((stash) => stash.oid === stashOid);
};

export const initZip = async () => {
	const JSZip = await import("jszip");
	return new JSZip.default();
};
export const zip = async (catalogName: string, options?: ZipArchiveOptions): Promise<boolean> => {
	const app = await getApp();
	const workspace = app.wm.current();
	const catalog = await workspace.getBaseCatalog(catalogName);
	return await downloadZipArchive(workspace.getFileProvider(), catalog.basePath, catalogName, options);
};

export const setWorkspaceAi = async (apiUrl: string, token: string) => {
	const application = await getApp();
	const ctx = await application.contextFactory.fromWeb({ language: "ru" });
	application.adp.setEditorAiData(ctx, application.wm.current().path(), { apiUrl, token });
};

export const setSourceData = async (data: SourceData) => {
	const app = await getApp();
	const ctx = await app.contextFactory.fromWeb({ language: "ru" });
	return app.rp.setSourceData(ctx, data);
};

// The emitter holds listeners via `WeakRef` to their token; without a strong ref here GC silently drops e2e listeners.
const commandSubscriptions = new Set<UnsubscribeToken>();

export const onCommand = (callback: (command: string) => void) => {
	const token = apiEvents.on("on-will-command", ({ command }) => callback(command));
	commandSubscriptions.add(token);
	return () => {
		commandSubscriptions.delete(token);
		apiEvents.off(token);
	};
};

// biome-ignore lint/style/useConst: reassinged from ArticleEditRenderer
export let forceSave: () => void = null;
// biome-ignore lint/style/useConst: reassinged from ArticleEditRenderer
export let editor: Editor | null = null;
