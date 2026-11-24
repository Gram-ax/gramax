/** biome-ignore-all lint/complexity/useLiteralKeys lint/suspicious/noExplicitAny lint/style/noParameterAssign: it's ok */
import agent from "@app/commands/agent";
import ai from "@app/commands/ai";
import enterprise from "@app/commands/enterprise";
import enterpriseCloud from "@app/commands/enterpriseCloud";
import inbox from "@app/commands/inbox";
import setLanguage from "@app/commands/language/set";
import pdf from "@app/commands/pdf";
import templates from "@app/commands/templates";
import workspace from "@app/commands/workspace";
import workspaceTools from "@app/commands/workspaceTools";
import type * as Debug from "../../apps/web/src/debug";
import type Application from "../types/Application";
import type { Command } from "../types/Command";
import article from "./article";
import catalog from "./catalog";
import debug from "./debug";
import download from "./download";
import elements from "./elements";
import fs from "./fs";
import healthcheck from "./healthcheck";
import item from "./item";
import mergeRequests from "./mergeRequests";
import operations from "./operations";
import page from "./pageData";
import quiz from "./quiz";
import review from "./review";
import search from "./search";
import resetSetting from "./settings/resetSetting";
import updateSetting from "./settings/updateSetting";
import storage from "./storage";
import versionControl from "./versionControl";
import word from "./word";

declare global {
	interface Window {
		debug: typeof Debug;
		app: Promise<Application>;
		commands: CommandTree;
		refreshPage: () => Promise<void>;
		wasm: any;
		desktopOpened?: boolean;
		resetIsFirstLoad?: () => void;
		navigateTo?: (path: string) => void;
	}
}

const commands = {
	agent,
	ai,
	enterprise,
	enterpriseCloud,
	setLanguage,
	article,
	catalog,
	review,
	elements,
	fs,
	healthcheck,
	download,
	item,
	page,
	storage,
	versionControl,
	mergeRequests,
	operations,
	word,
	pdf,
	debug,
	search,
	updateSetting,
	resetSetting,
	workspace,
	workspaceTools,
	inbox,
	templates,
	quiz,
};

type CommandTree = typeof commands;

const assign = (object: object, app: Application, deep?: number) => {
	if (!object || typeof object !== "object") return;
	if ("_app" in object) return assignCommand(object as any, app, commands);

	if (deep > 10) throw new Error("Commands structure are invalid");
	Object.values(object).forEach((x) => assign(x, app, ++deep));
};

const assignCommand = (command: Command<any, any>, app: Application, commandTree: CommandTree) => {
	command["_app"] = app;
	command["_commands"] = commandTree;
	return;
};

const findCommand = (commands: CommandTree, path: string): Command<unknown, any> => {
	const search = (object: any, d = 0) => {
		let deep = d;
		if (!object || deep > 100) return;
		if (object._c?.path === path) return object;
		deep += 1;
		for (const [key, value] of Object.entries(object)) {
			if (["_c", "_app", "_commands"].includes(key)) return;
			const found = search(value as any, deep);
			if (found) return found;
		}
	};

	return search(commands);
};

const createCommands = (app: Application) => {
	assign(commands, app);
	return commands;
};

export type { CommandTree };
export { assignCommand, createCommands, findCommand };
