import type { CommandTree } from "@app/commands";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import type Application from "@app/types/Application";
import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import ApiMiddleware from "@core/Api/middleware/ApiMiddleware";
import buildMiddleware from "@core/Api/middleware/buildMiddleware";
import type Context from "@core/Context/Context";
import type BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import catalogSubject from "@core/Operations/catalogSubject";
import type { OperationEvent } from "@core/Operations/Operation";
import OperationRegistry from "@core/Operations/OperationRegistry";
import EnterpriseUser from "@ext/enterprise/EnterpriseUser";
import Permission from "@ext/security/logic/Permission/Permission";
import { readPermission } from "@ext/security/logic/Permission/Permissions";
import User from "@ext/security/logic/User/User";
import operations from "./index";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(),
}));

const ctx = { user: new User(false) } as Context;
const subject = (name: string) => catalogSubject("workspace", name);
const entry = (name: string, isPrivate = false) =>
	({ name, perms: new Permission(isPrivate), props: {}, behavior: {} }) as BaseCatalog;

const restrictedReader = () => {
	const user = new EnterpriseUser(false);
	for (const name of ["docs", "public"]) user.addCatalogPermission(name, readPermission);
	return user;
};

const readEvent = async (iterator: AsyncGenerator<string, void, void>): Promise<OperationEvent> => {
	const item = await iterator.next();
	if (item.done === true) throw new Error("The stream ended");
	expect(item.value.endsWith("\n")).toBe(true);
	return JSON.parse(item.value);
};

describe("anonymous operation requests on the portal", () => {
	const request = async (
		command: typeof operations.watch | typeof operations.cancel,
		user = new User(false),
		registry = new OperationRegistry(),
	) => {
		const ctx = { user, ui: "en" } as Context;
		const catalogs = new Map([
			["docs", entry("docs")],
			["private", entry("private", true)],
			["hidden", { ...entry("hidden"), props: { hidden: true } } as BaseCatalog],
		]);
		const app = {
			conf: {},
			logger: { logError: jest.fn() },
			operations: registry,
			contextFactory: { fromNode: async () => ctx },
			wm: { maybeCurrent: () => ({ path: () => "workspace", getAllCatalogs: () => catalogs }) },
		} as unknown as Application;
		Reflect.set(command, "_app", app);
		const response = { statusCode: 200, setHeader: () => {}, send: jest.fn() };
		let stream: Awaited<ReturnType<typeof operations.watch.do>>;
		const final = new ApiMiddleware(async () => {
			stream = await operations.watch.do(operations.watch.params(ctx, {}, undefined));
		});
		await buildMiddleware(app, {} as CommandTree, command.middlewares, final).Process(
			{ query: {}, headers: {} } as unknown as ApiRequest,
			response as unknown as ApiResponse,
		);
		return { response, stream, registry, catalogs };
	};

	beforeEach(() => jest.mocked(getExecutingEnvironment).mockReturnValue("docportal"));

	test("streams clone completion to an anonymous reader through the request middleware", async () => {
		const { response, stream, registry } = await request(operations.watch);
		expect(response.statusCode).toBe(200);
		expect(await readEvent(stream.iterator)).toEqual({ type: "snapshot", operations: [] });
		await registry.run({ kind: "publish", subject: subject("private") }, async () => {});
		await registry.run({ kind: "clone", subject: subject("docs"), keepOutcome: true }, async () => {});
		expect(await readEvent(stream.iterator)).toMatchObject({
			type: "update",
			operation: { kind: "clone", subject: subject("docs"), status: "done" },
		});
		await stream.iterator.return();
	});

	test("excludes inaccessible, hidden and foreign catalogs from snapshots and updates", async () => {
		const registry = new OperationRegistry();
		for (const name of ["private", "hidden", "missing"])
			registry.start({ kind: "clone", subject: subject(name) }, () => new Promise(() => {}));
		registry.start(
			{ kind: "recover", subject: catalogSubject("other-workspace", "docs") },
			() => new Promise(() => {}),
		);
		registry.start({ kind: "clone", subject: "malformed" }, () => new Promise(() => {}));
		const { stream } = await request(operations.watch, restrictedReader(), registry);
		expect(await readEvent(stream.iterator)).toEqual({ type: "snapshot", operations: [] });
		await registry.run({ kind: "recover", subject: subject("private") }, async () => {});
		await registry.run({ kind: "recover", subject: subject("hidden") }, async () => {});
		await registry.run({ kind: "recover", subject: subject("docs") }, async () => {});
		expect(await readEvent(stream.iterator)).toMatchObject({
			operation: { kind: "recover", subject: subject("docs") },
		});
		await stream.iterator.return();
	});

	test("lets a signed-in reader follow recovery of a readable hidden catalog", async () => {
		const registry = new OperationRegistry();
		const recovery = registry.start({ kind: "recover", subject: subject("hidden") }, () => new Promise(() => {}));
		const user = new EnterpriseUser(true);
		user.addCatalogPermission("hidden", readPermission);
		const { stream } = await request(operations.watch, user, registry);
		expect(await readEvent(stream.iterator)).toMatchObject({ operations: [{ id: recovery.id }] });
		await stream.iterator.return();
	});

	test("delivers cancellation after a previously visible clone's catalog is removed", async () => {
		const registry = new OperationRegistry();
		const clone = registry.start(
			{ kind: "clone", subject: subject("docs"), cancellable: true },
			(op) => new Promise((_, reject) => op.signal.addEventListener("abort", () => reject(op.signal.reason))),
		);
		const { stream, catalogs } = await request(operations.watch, restrictedReader(), registry);
		expect(await readEvent(stream.iterator)).toMatchObject({ operations: [{ id: clone.id }] });
		catalogs.delete("docs");
		registry.cancel(clone.id);
		expect(await readEvent(stream.iterator)).toMatchObject({ operation: { id: clone.id, status: "cancelled" } });
		await stream.iterator.return();
	});

	test("rechecks permissions before sending a previously visible catalog's updates", async () => {
		const registry = new OperationRegistry();
		let report: () => void;
		registry.start({ kind: "clone", subject: subject("docs") }, (op) => {
			report = () => op.report({ type: "progress" });
			return new Promise(() => {});
		});
		const user = restrictedReader();
		const { stream, catalogs } = await request(operations.watch, user, registry);
		expect(await readEvent(stream.iterator)).toMatchObject({ operations: [{ subject: subject("docs") }] });
		user.addCatalogPermission("docs", new Permission());
		report();
		catalogs.set("public", entry("public"));
		await registry.run({ kind: "clone", subject: subject("public") }, async () => {});
		expect(await readEvent(stream.iterator)).toMatchObject({ operation: { subject: subject("public") } });
		await stream.iterator.return();
	});

	test("refuses cancellation by an anonymous reader", async () => {
		const { response, stream } = await request(operations.cancel);
		expect(response.statusCode).toBe(401);
		expect(stream).toBeUndefined();
	});
});

describe("operations/watch", () => {
	let registry: OperationRegistry;
	const logError = jest.fn();

	beforeEach(() => {
		jest.mocked(getExecutingEnvironment).mockReturnValue("web");
		logError.mockReset();
		registry = new OperationRegistry();
		Reflect.set(operations.watch, "_app", {
			operations: registry,
			logger: { logError },
			wm: {
				maybeCurrent: () => ({
					path: () => "workspace",
					getAllCatalogs: () =>
						new Map([
							["docs", entry("docs")],
							["other", entry("other")],
						]),
				}),
			},
		});
	});

	test("streams the registry as NDJSON: a snapshot, then updates", async () => {
		const { mime, iterator } = await operations.watch.do(operations.watch.params(ctx, {}, undefined));
		expect(mime).toBe("application/x-ndjson");
		expect(await readEvent(iterator)).toEqual({ type: "snapshot", operations: [] });

		await registry.run({ kind: "publish", subject: "docs" }, async (op) => {
			op.report({ type: "push" });
		});

		expect(await readEvent(iterator)).toMatchObject({
			type: "update",
			operation: { kind: "publish", subject: "docs", status: "done", progress: { type: "push" } },
		});
	});

	test("on a server shows the clones and nothing else", async () => {
		jest.mocked(getExecutingEnvironment).mockReturnValue("docportal");
		void registry.start(
			{ kind: "clone", subject: subject("docs"), keepOutcome: true },
			() => new Promise(() => {}),
		);
		void registry.start({ kind: "publish", subject: "docs" }, () => new Promise(() => {}));

		const { iterator } = await operations.watch.do(operations.watch.params(ctx, {}, undefined));
		const snapshot = await readEvent(iterator);
		expect(snapshot).toMatchObject({ type: "snapshot", operations: [{ kind: "clone", subject: subject("docs") }] });

		await registry.run({ kind: "publish", subject: "other" }, async () => {});
		void registry.start({ kind: "recover", subject: subject("other") }, () => new Promise(() => {}));

		expect(await readEvent(iterator)).toMatchObject({ type: "update", operation: { kind: "recover" } });
	});

	test("ends the stream when the request is aborted", async () => {
		const controller = new AbortController();
		const { iterator } = await operations.watch.do(operations.watch.params(null, {}, undefined, controller.signal));
		await readEvent(iterator);
		const waiting = iterator.next();

		controller.abort();

		expect(await waiting).toEqual({ done: true, value: undefined });
	});

	test("ends the stream and reports the failure when an event cannot be sent", async () => {
		const { iterator } = await operations.watch.do(operations.watch.params(ctx, {}, undefined));
		await readEvent(iterator);

		const work = registry.run({ kind: "publish", subject: "docs" }, async (op) => {
			op.report({ bytes: BigInt(1) });
		});

		expect(await iterator.next()).toEqual({ done: true, value: undefined });
		expect(logError).toHaveBeenCalledTimes(1);
		await work;
	});
});

describe("operations/cancel", () => {
	let registry: OperationRegistry;

	beforeEach(() => {
		registry = new OperationRegistry();
		Reflect.set(operations.cancel, "_app", { operations: registry });
	});

	test("aborts the operation with that id", async () => {
		let signal!: AbortSignal;
		const { id } = registry.start({ kind: "clone", subject: "docs", cancellable: true }, (op) => {
			signal = op.signal;
			return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
		});

		await expect(operations.cancel.do(operations.cancel.params(null, { id }, undefined))).resolves.toBe(true);

		expect(signal.aborted).toBe(true);
	});

	test("does nothing for an id the registry does not know", async () => {
		await expect(operations.cancel.do({ id: "gone" })).resolves.toBe(false);
	});
});
