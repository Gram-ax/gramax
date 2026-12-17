import { type CommandTree, createCommands } from "@app/commands";
import getApp from "@app/node/app";
import TestContext from "@app/test/TestContext";
import type Application from "@app/types/Application";
import { Command } from "@app/types/Command";
import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import ApiMiddleware from "@core/Api/middleware/ApiMiddleware";
import buildMiddleware from "@core/Api/middleware/buildMiddleware";
import type Query from "@core/Api/Query";
import Cookie from "@ext/cookie/Cookie";
import Permission from "@ext/security/logic/Permission/Permission";
import StrictPermissionMap from "@ext/security/logic/PermissionMap/StrictPermissionMap";
import User from "@ext/security/logic/User/User";
import { execSync } from "child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { dirname, join } from "path";

class MemoryCookie extends Cookie {
	private readonly _values = new Map<string, string>();

	constructor() {
		super("");
	}

	set(name: string, value: string) {
		this._values.set(name, value);
	}

	remove(name: string) {
		this._values.delete(name);
	}

	get(name: string) {
		return this._values.get(name);
	}

	exist(name: string) {
		return this._values.has(name);
	}

	getAllNames() {
		return Array.from(this._values.keys());
	}
}

/** A request context whose cookies live for one call, as a browser without stored cookies sends them. */
export class PortalContext extends TestContext {
	private readonly _cookie = new MemoryCookie();

	override get cookie(): Cookie {
		return this._cookie;
	}
}

type PortalUserRights = {
	catalogs?: Record<string, string[]>;
	workspace?: Record<string, string[]>;
	signedIn?: boolean;
};

/** A DocPortal user whose rights come from GES, the way `EnterpriseAuth` builds one; signed in unless told. */
export class PortalUser extends User {
	constructor({ catalogs = {}, workspace = {}, signedIn = true }: PortalUserRights) {
		const toMap = (perms: Record<string, string[]>) =>
			new StrictPermissionMap(
				Object.fromEntries(Object.entries(perms).map(([key, values]) => [key, new Permission(values)])),
			);
		super(signedIn, undefined, undefined, toMap(workspace), toMap(catalogs));
	}

	override get type() {
		return "enterprise" as const;
	}
}

export const docRoot = (title: string, extra = "") => `title: ${title}\nurl: ${title}\n${extra}\n`;

export const articleMd = (title: string, body = "body") => `---\ntitle: ${title}\n---\n\n${body}\n`;

type CommandGroup = { [name: string]: Command<unknown, unknown> | CommandGroup };

export const collectCommands = (tree: CommandGroup): Command<unknown, unknown>[] =>
	Object.values(tree).flatMap((entry) => (entry instanceof Command ? [entry] : collectCommands(entry)));

/** A throwaway directory holding `workspace/` (the served workspace root) and files next to it. */
export const createSandbox = (workspaceFiles: Record<string, string>, outsideFiles: Record<string, string> = {}) => {
	const sandbox = mkdtempSync(join(tmpdir(), "gx-server-access-"));
	const root = join(sandbox, "workspace");
	const write = (base: string, files: Record<string, string>) => {
		for (const [path, content] of Object.entries(files)) {
			mkdirSync(dirname(join(base, path)), { recursive: true });
			writeFileSync(join(base, path), content);
		}
	};
	mkdirSync(root, { recursive: true });
	write(root, workspaceFiles);
	write(sandbox, outsideFiles);
	return { sandbox, root, dispose: () => rmSync(sandbox, { recursive: true, force: true }) };
};

/** Makes `dir` a Git repository whose `origin` is `url`, the way a cloned catalog looks. */
export const addGitRemote = (dir: string, url: string) => {
	execSync(`git init -q && git remote add origin ${url}`, { cwd: dir, stdio: "pipe" });
};

// Whether the app boots as an enterprise portal is read from the environment, and the CI `tests` job runs with
// `GES_URL` set, so a suite says which mode it wants instead of inheriting the one around it.
const ENTERPRISE_ENV = ["GES_URL", "GES_CLOUD_URL"];
let restoreEnterpriseEnv: () => void;

const pinEnterpriseEnv = (gesUrl?: string) => {
	const before = ENTERPRISE_ENV.map((name) => [name, process.env[name]] as const);
	for (const [name] of before) delete process.env[name];
	if (gesUrl) process.env.GES_URL = gesUrl;

	return () => {
		for (const [name, value] of before) {
			if (value === undefined) delete process.env[name];
			else process.env[name] = value;
		}
	};
};

export const resetServerApp = () => {
	restoreEnterpriseEnv?.();
	restoreEnterpriseEnv = undefined;
	delete global.app;
	delete global.commands;
	delete global.config;
};

/**
 * The DocPortal application served from `root`; the test env runs it read-only, as the portal does.
 * Without `gesUrl` it boots as a portal without GES, where a visitor who is not signed in reads public catalogs.
 */
export const startServerApp = async (
	root: string,
	{ gesUrl }: { gesUrl?: string } = {},
): Promise<{ app: Application; commands: CommandTree }> => {
	resetServerApp();
	restoreEnterpriseEnv = pinEnterpriseEnv(gesUrl);
	process.env.ROOT_PATH = root;
	const app = await getApp();
	const commands = createCommands(app);
	return { app, commands };
};

class RecordingResponse implements ApiResponse {
	statusCode = 200;
	headers: Record<string, string> = {};
	body: unknown;

	get ok() {
		return this.statusCode === 200;
	}

	setHeader(name: string, value: string) {
		this.headers[name] = value;
	}

	getHeader(name: string) {
		return this.headers[name];
	}

	redirect() {}

	arrayBuffer() {
		return Promise.resolve(new Uint8Array());
	}

	send(body: unknown) {
		this.body = body;
	}

	end(body?: unknown) {
		if (this.body === undefined) this.body = body;
	}
}

/** Runs a command the way `apps/docportal/server/handlers/api.ts` does: its middlewares, then `params` and `do`. */
export const callAsPortal = async <O>(
	app: Application,
	commands: CommandTree,
	// biome-ignore lint/suspicious/noExplicitAny: any command of the tree
	command: Command<any, O>,
	user: User,
	query: ApiRequest["query"],
	body?: unknown,
	// A request that arrives with cookies of its own; by default it arrives with none.
	ctx = new PortalContext({ user }),
): Promise<{ status: number; result?: O; body?: unknown }> => {
	const fromNode = jest.spyOn(app.contextFactory, "fromNode").mockResolvedValue(ctx);
	const res = new RecordingResponse();
	let result: O;
	const runCommand = new ApiMiddleware(async (req) => {
		result = await command.do(command.params(ctx, req.query as Query, req.body));
	});

	try {
		await buildMiddleware(app, commands, command.middlewares, runCommand).Process(
			{ headers: {}, query, body },
			res,
		);
	} finally {
		fromNode.mockRestore();
	}

	return { status: res.statusCode, result, body: res.body };
};
