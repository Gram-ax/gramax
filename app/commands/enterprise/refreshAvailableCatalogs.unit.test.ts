import refreshAvailableCatalogs from "@app/commands/enterprise/refreshAvailableCatalogs";
import type Context from "@core/Context/Context";
import { readAvailableCatalogs } from "@ext/enterprise/utils/availableCatalogsCache";

const mockGetAvailableCatalogs = jest.fn();
const mockGetCloudAvailableCatalogs = jest.fn();

jest.mock("@ext/enterprise/EnterpriseApi", () =>
	jest.fn().mockImplementation(() => ({ getAvailableCatalogs: mockGetAvailableCatalogs })),
);
jest.mock("@ext/enterprise-cloud/GesCloudApi", () => ({
	GesCloudApi: jest.fn().mockImplementation(() => ({ getAvailableCatalogs: mockGetCloudAvailableCatalogs })),
}));

const gesUrl = "https://refresh-available.example";
const gesCloudUrl = "https://org01.refresh-cloud.example";
const guide = { name: "guide", repo: "docs/guide", branch: "main" };
const gesSource = { sourceType: "enterprise", domain: "refresh-available.example", protocol: "https", token: "t" };

const setup = ({ sourceDatas = [] as unknown[], gesCloudEnabled = false } = {}) => {
	// biome-ignore lint/style/useNamingConvention: Command keeps its app in a private _app field
	const command = refreshAvailableCatalogs as unknown as { _app: unknown };
	command._app = {
		wm: { current: () => ({ path: () => "/mnt/main", config: async () => ({ enterprise: { gesUrl } }) }) },
		rp: { getSourceDatas: () => sourceDatas },
		enterpriseCloudManager: {
			isEnabled: () => gesCloudEnabled,
			getConfig: async () => ({ url: gesCloudUrl, enabled: gesCloudEnabled }),
		},
	};
};

const run = (user: { isLogged: boolean; info?: { mail: string } } = { isLogged: true, info: { mail: "u@test.com" } }) =>
	refreshAvailableCatalogs.do({ ctx: { user } as unknown as Context });

describe("enterprise/refreshAvailableCatalogs", () => {
	beforeEach(() => {
		mockGetAvailableCatalogs.mockReset();
		mockGetCloudAvailableCatalogs.mockReset();
	});

	it("skips the request when the workspace has no GES token", async () => {
		setup();

		await expect(run()).resolves.toEqual({ status: "ok", changed: false });
		expect(mockGetAvailableCatalogs).not.toHaveBeenCalled();
	});

	it("reports an error instead of throwing when GES fails", async () => {
		setup({ sourceDatas: [gesSource] });
		mockGetAvailableCatalogs.mockRejectedValue(new Error("timeout"));

		await expect(run()).resolves.toEqual({ status: "error", changed: false });
	});

	it("reports a change once, then no change for the same list", async () => {
		setup({ sourceDatas: [gesSource] });
		mockGetAvailableCatalogs.mockResolvedValue([guide]);

		await expect(run()).resolves.toEqual({ status: "ok", changed: true });
		await expect(run()).resolves.toEqual({ status: "ok", changed: false });
	});

	it("asks GES Cloud instead of the workspace's GES while GES Cloud is on, with no source needed", async () => {
		setup({ gesCloudEnabled: true });
		mockGetCloudAvailableCatalogs.mockResolvedValue([guide]);

		await expect(run({ isLogged: true, info: { mail: "cloud@test.com" } })).resolves.toEqual({
			status: "ok",
			changed: true,
		});
		expect(mockGetAvailableCatalogs).not.toHaveBeenCalled();
	});

	it("skips the request to GES Cloud until the user has signed in", async () => {
		setup({ gesCloudEnabled: true });

		await expect(run({ isLogged: false })).resolves.toEqual({ status: "ok", changed: false });
		expect(mockGetCloudAvailableCatalogs).not.toHaveBeenCalled();
	});

	it("preserves cached catalogs on failure without giving them to a different GES account", async () => {
		setup({ sourceDatas: [gesSource] });
		mockGetAvailableCatalogs.mockResolvedValue([guide]);
		await run();
		mockGetAvailableCatalogs.mockRejectedValue(new Error("offline"));
		await expect(run()).resolves.toEqual({ status: "error", changed: false });
		expect(readAvailableCatalogs(gesUrl, gesSource.token)).toEqual([guide]);

		setup({ sourceDatas: [{ ...gesSource, token: "other-account" }] });
		await expect(run()).resolves.toEqual({ status: "error", changed: false });
		expect(readAvailableCatalogs(gesUrl, "other-account")).toEqual([]);
		expect(readAvailableCatalogs(gesUrl, gesSource.token)).toEqual([guide]);
	});

	it("does not give a GES Cloud user cached catalogs from another user after a failed load", async () => {
		setup({ gesCloudEnabled: true });
		mockGetCloudAvailableCatalogs.mockResolvedValue([guide]);
		await run({ isLogged: true, info: { mail: "first@cloud.test" } });
		mockGetCloudAvailableCatalogs.mockRejectedValue(new Error("offline"));
		await expect(run({ isLogged: true, info: { mail: "second@cloud.test" } })).resolves.toEqual({
			status: "error",
			changed: false,
		});
		expect(readAvailableCatalogs(gesCloudUrl, "second@cloud.test")).toEqual([]);
		expect(readAvailableCatalogs(gesCloudUrl, "first@cloud.test")).toEqual([guide]);
	});
});
