/**
 * @jest-environment node
 */
import type { EnterpriseConfig } from "@app/config/AppConfig";
import type Cookie from "@ext/cookie/Cookie";
import EnterpriseClientAuthManager from "@ext/enterprise/EnterpriseClientAuthManager";
import type EnterpriseManager from "@ext/enterprise/EnterpriseManager";
import type EnterpriseUserJSONData from "@ext/enterprise/types/EnterpriseUserJSONData";
import PermissionType from "@ext/security/logic/Permission/model/PermissionType";
import { PermissionMapType } from "@ext/security/logic/PermissionMap/IPermissionMap";

const config = { gesUrl: "https://ges.example", refreshInterval: 10 * 60 * 1000 } as EnterpriseConfig;

const storedUser: EnterpriseUserJSONData = {
	info: { id: "user@test.com", name: "User", mail: "user@test.com" },
	type: "enterprise",
	isLogged: true,
	globalPermission: { permissions: "", type: PermissionType.plain },
	catalogPermissionType: PermissionMapType.strict,
	workspacePermissionType: PermissionMapType.strict,
	workspacePermissionKeys: [],
	token: "token",
	expiresAt: Date.now() + 60 * 60 * 1000,
};

const cookieWith = (values: Record<string, string>) => {
	const set = jest.fn((name: string, value: string) => {
		values[name] = value;
	});
	const cookie = { get: (name: string) => values[name] ?? null, set } as unknown as Cookie;
	return { cookie, set };
};

describe("EnterpriseClientAuthManager.getUser", () => {
	beforeEach(() => jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status: 503 })));
	afterEach(() => jest.restoreAllMocks());

	const manager = () => new EnterpriseClientAuthManager({ getConfig: () => config } as unknown as EnterpriseManager);

	it("leaves the user cookie alone when it already holds this user", async () => {
		const { cookie, set } = cookieWith({ user: JSON.stringify(storedUser) });
		const am = manager();

		await am.getUser(cookie);
		await am.getUser(cookie);

		expect(set).not.toHaveBeenCalledWith("user", expect.anything(), undefined);
	});

	it("writes the user cookie when the stored form differs", async () => {
		const { cookie, set } = cookieWith({ user: JSON.stringify({ ...storedUser, token: undefined }) });

		await manager().getUser(cookie);

		expect(set).toHaveBeenCalledWith("user", expect.stringContaining('"token":""'), undefined);
	});
});
