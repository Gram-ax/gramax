import startClone from "@app/commands/storage/startClone";
import * as env from "@app/resolveModule/env";
import type UserSettings from "@ext/enterprise/types/UserSettings";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import RefusedCatalogNameError from "@ext/workspace/error/RefusedCatalogNameError";
import cloneCatalogs from "./cloneCatalogs";

const settings = (...repos: string[]) =>
	({ source: { sourceType: "GitLab" }, workspace: { git: { source: { repos } } } }) as unknown as UserSettings;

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
	const catalogs = new Map<string, { props: { isCloning?: boolean; redirectOnClone?: string } }>();
	const previousApp = Reflect.get(cloneCatalogs, "_app");
	beforeEach(() => {
		catalogs.clear();
		Reflect.set(cloneCatalogs, "_app", { wm: { current: () => ({ getAllCatalogs: () => catalogs }) } });
	});
	afterEach(() => Reflect.set(cloneCatalogs, "_app", previousApp));

	test.each([
		["team/repo", "other/repo", "team/first", "team/last"],
		["other/repo", "team/first", "team/last", "team/repo"],
	])("clones the linked repository first and assigns only its return address: %j", async (...repos) => {
		const clone = jest.fn(async (_args: Parameters<typeof startClone.do>[0]) => ({ alreadyExist: false }));
		Reflect.set(cloneCatalogs, "_commands", { storage: { startClone: { do: clone } } });
		const redirectOnClone = "/team/repo/feature%2Fdocs/-/статья?mode=markdown#раздел";
		const userSettings = settings(...repos);
		await cloneCatalogs.do({
			ctx: null,
			userSettings,
			redirectOnClone,
		});
		expect(
			clone.mock.calls.map(([args]) => {
				const { group, name } = args.data as GitStorageData;
				return `${group}/${name}`;
			}),
		).toEqual(["team/repo", "other/repo", "team/first", "team/last"]);
		expect(userSettings).toEqual(settings(...repos));
		expect(clone.mock.calls.map(([args]) => args.redirectOnClone)).toEqual([
			redirectOnClone,
			undefined,
			undefined,
			undefined,
		]);
		expect(clone.mock.calls.map(([args]) => args.branch)).toEqual([
			"feature/docs",
			undefined,
			undefined,
			undefined,
		]);
	});

	test("does not assign a redirect to default clones when the linked repository is not in the list", async () => {
		const clone = jest.fn(async (_args: Parameters<typeof startClone.do>[0]) => ({ alreadyExist: false }));
		Reflect.set(cloneCatalogs, "_commands", { storage: { startClone: { do: clone } } });
		await cloneCatalogs.do({
			ctx: null,
			userSettings: settings("team/first", "team/last"),
			redirectOnClone: "/team/manual/main/-/article?mode=markdown#section",
		});
		expect(clone.mock.calls.every(([args]) => args.redirectOnClone === undefined)).toBe(true);
	});

	test.each(["queued", "already loaded", "finished while queuing other catalogs"])(
		"reports the actual target state: %s",
		async (state) => {
			const redirectOnClone = "/team/repo/main/-/article?mode=markdown#section";
			const clone = jest.fn(async (args: Parameters<typeof startClone.do>[0]) => {
				if (args.redirectOnClone && state !== "already loaded")
					catalogs.set("repo", { props: { isCloning: true, redirectOnClone: args.redirectOnClone } });
				if (args.path.value === "other" && state === "finished while queuing other catalogs")
					catalogs.set("repo", { props: {} });
				return { alreadyExist: state === "already loaded" };
			});
			Reflect.set(cloneCatalogs, "_commands", { storage: { startClone: { do: clone } } });
			await expect(
				cloneCatalogs.do({ ctx: null, userSettings: settings("team/repo", "team/other"), redirectOnClone }),
			).resolves.toEqual({ cloningTargetName: state === "queued" ? "repo" : null });
		},
	);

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
		).resolves.toEqual({ cloningTargetName: null });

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
