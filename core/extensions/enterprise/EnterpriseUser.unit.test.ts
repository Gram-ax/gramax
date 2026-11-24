/**
 * @jest-environment node
 */
import type { EnterpriseConfig } from "@app/config/AppConfig";
import EnterpriseUser from "@ext/enterprise/EnterpriseUser";
import { GesError } from "@ext/enterprise/errors/GesError";
import { PermissionMapType } from "@ext/security/logic/PermissionMap/IPermissionMap";

const config = { gesUrl: "https://ges.example", refreshInterval: 10 * 60 * 1000 } as EnterpriseConfig;

const userRefreshedMinutesAgo = (minutes: number, expiresAt?: number): EnterpriseUser => {
	const user = EnterpriseUser.initInJSON(
		{
			type: "enterprise",
			isLogged: true,
			info: { id: "guest@test.com", name: "guest@test.com", mail: "guest@test.com" },
			token: "token",
			expiresAt,
			catalogPermissionType: PermissionMapType.strict,
			workspacePermissionType: PermissionMapType.strict,
			workspacePermissionKeys: [],
		},
		config,
	);
	user.setEnterpriseInfo({ ...user.getEnterpriseInfo(), updateDate: new Date(Date.now() - minutes * 60 * 1000) });
	return user;
};

describe("EnterpriseUser.updatePermissions", () => {
	let fetchMock: jest.SpyInstance;

	beforeEach(() => {
		fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status: 401 }));
	});

	afterEach(() => jest.restoreAllMocks());

	// A guest whose access GES took away is refused by get-user and logged out at the next refresh
	// (GES_REFRESH_INTERVAL, 10 minutes by default), the same as any other user.
	it("logs out a mail user GES refuses once the refresh interval has passed", async () => {
		const user = userRefreshedMinutesAgo(11, Date.now() + 60 * 60 * 1000);

		await expect(user.updatePermissions(false, { throwOnUnauthorized: true })).rejects.toEqual(
			new GesError("unauthorized"),
		);
	});

	it.each([
		["a mail user", Date.now() + 60 * 60 * 1000],
		["an SSO user", undefined],
	])("keeps the cached permissions of %s within the refresh interval", async (_, expiresAt) => {
		const user = userRefreshedMinutesAgo(2, expiresAt);

		await user.updatePermissions(false, { throwOnUnauthorized: true });

		expect(fetchMock).not.toHaveBeenCalled();
	});
});
