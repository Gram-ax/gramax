import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import Path from "@core/FileProvider/Path/Path";
import type Cookie from "@ext/cookie/Cookie";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import type EnterpriseManager from "@ext/enterprise/EnterpriseManager";
import type { AuthProvider } from "@ext/security/logic/AuthProviders/AuthProvider";
import EnterpriseAuth from "@ext/security/logic/AuthProviders/EnterpriseAuth";
import ServerAuthManager from "@ext/security/logic/ServerAuthManager";
import type { TicketManager } from "@ext/security/logic/TicketManager/TicketManager";
import type { Workspace } from "@ext/workspace/Workspace";

const em = { getConfig: () => ({ gesUrl: "https://enterprise.example.com" }) } as unknown as EnterpriseManager;
const createCookie = () => ({ get: jest.fn(), remove: jest.fn() }) as unknown as Cookie;

test("opening an access notification rechecks a signed-in reader and updates the permissions used by the portal", async () => {
	const manager = new ServerAuthManager(em, {} as AuthProvider, {} as TicketManager);
	const cookie = createCookie();
	const info = { mail: "reader@example.com", name: "Reader", id: "reader" };
	jest.mocked(cookie.get).mockReturnValue(
		JSON.stringify({ type: "enterprise", token: "reader-session", isLogged: true, info }),
	);
	const granted = { info, catalogsPermissions: { notes: ["reader"] }, workspacePermissions: [], catalogsProps: {} };
	const getUser = jest.spyOn(EnterpriseApi.prototype, "getUser").mockResolvedValue(granted);
	try {
		const read = (query = {}) => manager.getUser(cookie, query, {});
		expect((await read()).catalogPermission.keys).toContain("notes");
		getUser.mockResolvedValue({ ...granted, catalogsPermissions: {} });
		expect((await read({ checkCatalogAccess: "1" })).catalogPermission.keys).not.toContain("notes");
		expect((await read()).catalogPermission.keys).not.toContain("notes");
		expect(getUser).toHaveBeenCalledTimes(2);
		getUser.mockRejectedValue(new Error("GES unavailable"));
		await expect(read({ checkCatalogAccess: "1" })).rejects.toThrow("GES unavailable");
	} finally {
		getUser.mockRestore();
	}
});

describe("ServerAuthManager.logout", () => {
	it("clears the user cookie without a response to redirect, as the enterprise/logout command calls it", async () => {
		const provider = new EnterpriseAuth(new Path(""), em, () => ({}) as Workspace);
		const manager = new ServerAuthManager(em, provider, {} as TicketManager);
		const cookie = createCookie();

		await expect(manager.logout(cookie)).resolves.toBeUndefined();
		expect(cookie.remove).toHaveBeenCalledWith("user");
	});

	it("lets the auth provider answer the /api/auth/logout request", async () => {
		const providerLogout = jest.fn();
		const manager = new ServerAuthManager(
			em,
			{ logout: providerLogout } as unknown as AuthProvider,
			{} as TicketManager,
		);
		const cookie = createCookie();
		const req = { query: {} } as ApiRequest;
		const res = { redirect: jest.fn() } as unknown as ApiResponse;

		await manager.logout(cookie, req, res);

		expect(cookie.remove).toHaveBeenCalledWith("user");
		expect(providerLogout).toHaveBeenCalledWith(req, res);
	});
});
