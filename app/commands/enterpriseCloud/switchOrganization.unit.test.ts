import { GesError } from "@ext/enterprise/errors/GesError";
import enterGesCloudOrganization from "@ext/enterprise-cloud/desktop/enterGesCloudOrganization";
import { GesCloudHandoffRefusal } from "@ext/enterprise-cloud/GesCloudApi";
import switchOrganization from "./switchOrganization";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "tauri",
}));
jest.mock("@ext/enterprise-cloud/desktop/enterGesCloudOrganization", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn(),
}));

const enterMock = enterGesCloudOrganization as jest.Mock;
const removeWorkspace = jest.fn(async () => {});
const setGesCloudUrl = jest.fn(async () => {});

Reflect.set(switchOrganization, "_app", {
	enterpriseCloudManager: { getDesktopAppUrl: async () => "https://app.gram.ax" },
	wm: { current: () => ({ path: () => "/workspaces/abc12" }) },
});
Reflect.set(switchOrganization, "_commands", {
	workspace: { remove: { do: removeWorkspace } },
	enterpriseCloud: { setGesCloudUrl: { do: setGesCloudUrl } },
});

const run = () => switchOrganization.do({ ctx: {} as never, redirectUrl: "", organizationId: "6dtad" });

describe("enterpriseCloud/switchOrganization", () => {
	afterEach(() => jest.clearAllMocks());

	it("enters the organization and replaces the workspace", async () => {
		enterMock.mockResolvedValue("https://6dtad.gram.ax");

		expect(await run()).toBe("switched");
		expect(removeWorkspace).toHaveBeenCalled();
		expect(setGesCloudUrl).toHaveBeenCalledWith({ gesCloudUrl: "https://6dtad.gram.ax" });
	});

	it.each(["forbidden", "unauthorized"] as const)("keeps the workspace when the handoff is %s", async (reason) => {
		enterMock.mockRejectedValue(new GesCloudHandoffRefusal(reason));

		expect(await run()).toBe(reason);
		expect(removeWorkspace).not.toHaveBeenCalled();
		expect(setGesCloudUrl).not.toHaveBeenCalled();
	});

	it("rethrows other handoff failures and keeps the workspace", async () => {
		const failure = new GesError("unavailable");
		enterMock.mockRejectedValue(failure);

		await expect(run()).rejects.toBe(failure);
		expect(removeWorkspace).not.toHaveBeenCalled();
	});
});
