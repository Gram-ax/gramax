import startClone from "@app/commands/storage/startClone";
import * as env from "@app/resolveModule/env";
import RefusedCatalogNameError from "@ext/workspace/error/RefusedCatalogNameError";
import cloneCatalogs from "./cloneCatalogs";

const settings = (...repos: string[]) =>
	({ source: { sourceType: "GitLab" }, workspace: { git: { source: { repos } } } }) as never;

const withStartClone = (refuse: (name: string) => Error | undefined) => {
	const startClone = jest.fn(async ({ path }) => {
		const error = refuse(path.value);
		if (error) throw error;
		return { alreadyExist: false };
	});
	Reflect.set(cloneCatalogs, "_commands", { storage: { startClone: { do: startClone } } });
	return startClone;
};

describe("enterprise/cloneCatalogs", () => {
	test("clones the rest of the repositories when one of them has a reserved name", async () => {
		const startClone = withStartClone((name) =>
			name === "reserved" ? new RefusedCatalogNameError("This name is reserved") : undefined,
		);

		await cloneCatalogs.do({ ctx: null, userSettings: settings("g/first", "g/reserved", "g/last") });

		expect(startClone.mock.calls.map(([{ path }]) => path.value)).toEqual(["first", "reserved", "last"]);
	});

	test("reports any other refusal as before", async () => {
		withStartClone((name) => (name === "taken" ? new Error("already exists") : undefined));

		await expect(cloneCatalogs.do({ ctx: null, userSettings: settings("g/taken", "g/last") })).rejects.toThrow(
			"already exists",
		);
	});

	// startClone itself refuses a name that cannot be a folder of a catalog, so cloneCatalogs only has to go on.
	test("goes on past a repository whose name cannot be a catalog folder", async () => {
		const cloned: string[] = [];
		const clone = jest.fn(async (args: Parameters<typeof startClone.do>[0]) => {
			if (args.path.value.startsWith(".")) return startClone.do(args);
			cloned.push(args.path.value);
			return { alreadyExist: false };
		});
		Reflect.set(cloneCatalogs, "_commands", { storage: { startClone: { do: clone } } });

		await expect(
			cloneCatalogs.do({ ctx: null, userSettings: settings("g/first", "g/.hidden", "g/.storage", "g/last") }),
		).resolves.toBeUndefined();

		expect(clone.mock.calls.map(([{ path }]) => path.value)).toEqual(["first", ".hidden", ".storage", "last"]);
		expect(cloned).toEqual(["first", "last"]);
	});

	test.each([
		["web", true],
		["tauri", true],
		["test", false],
	] as const)("on %s clones with skipLfsPull = %s", async (environment, skipLfsPull) => {
		const spy = jest.spyOn(env, "getExecutingEnvironment").mockReturnValue(environment);
		const startClone = withStartClone(() => undefined);

		await cloneCatalogs.do({ ctx: null, userSettings: settings("g/first", "g/last") });

		expect(startClone.mock.calls.map(([args]) => args.skipLfsPull)).toEqual([skipLfsPull, skipLfsPull]);
		spy.mockRestore();
	});
});
