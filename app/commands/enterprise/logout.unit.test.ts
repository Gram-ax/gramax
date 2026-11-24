import EnterpriseUser from "@ext/enterprise/EnterpriseUser";
import logout from "./logout";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(() => "browser"),
}));

const mockRemoteLogout = jest.fn(async (_token: string) => {});
jest.mock("@ext/enterprise/EnterpriseApi", () =>
	jest.fn().mockImplementation(() => ({ logout: (token: string) => mockRemoteLogout(token) })),
);

const envModule = jest.requireMock("@app/resolveModule/env");

const GES_URL = "https://ges.example.com";
const WORKSPACE = "/workspace";

const signedIn = (sourceDatas: object[]) => {
	const removeSourceData = jest.fn(async () => {});
	const removeWorkspace = jest.fn(async () => {});
	const removeAiData = jest.fn(async () => {});
	const endSession = jest.fn(async () => {});
	const endLocalSession = jest.fn(async () => {});
	let gesUrl = GES_URL;
	const clearGesUrl = jest.fn(async () => {
		gesUrl = undefined;
	});

	// As ClientAuthManagerProvider: the enterprise manager serves only while a GES URL is set.
	Reflect.set(logout, "_app", {
		wm: {
			getWorkspaceConfig: () => ({ config: { inner: () => ({ enterprise: { gesUrl: GES_URL } }) } }),
		},
		em: { getConfig: () => ({ gesUrl }), clearGesUrl },
		rp: { getSourceDatas: () => sourceDatas },
		amp: { current: () => ({ logout: gesUrl ? endSession : endLocalSession }) },
	});
	Reflect.set(logout, "_commands", {
		storage: { removeSourceData: { do: removeSourceData } },
		workspace: { remove: { do: removeWorkspace } },
		ai: { server: { removeAiData: { do: removeAiData } } },
	});

	return { removeSourceData, removeWorkspace, removeAiData, endSession, endLocalSession, clearGesUrl };
};

const source = (props: { token: string; isInvalid?: boolean }) => ({
	sourceType: "GitLab",
	domain: "ges.example.com",
	...props,
});

const localUser = { type: "base", isLogged: true };
const enterpriseUser = (token: string) => new EnterpriseUser(true, undefined, null, null, null, undefined, token);

const run = (user: object = localUser) => logout.do({ ctx: { cookie: {}, user } as never, id: WORKSPACE });

describe("enterprise/logout", () => {
	beforeEach(() => {
		mockRemoteLogout.mockClear();
		envModule.getExecutingEnvironment.mockReturnValue("browser");
	});

	test("clears the local state when the workspace has no GES source", async () => {
		const local = signedIn([]);

		await expect(run()).resolves.toBeUndefined();

		expect(mockRemoteLogout).not.toHaveBeenCalled();
		expect(local.removeSourceData).not.toHaveBeenCalled();
		expect(local.removeAiData).toHaveBeenCalledWith({ ctx: expect.anything(), workspacePath: WORKSPACE });
		expect(local.endSession).toHaveBeenCalled();
	});

	// A sign-in that failed while saving the source had already put the GES token into the user cookie.
	test("ends the GES session with the signed-in user's token when the source was never saved", async () => {
		const local = signedIn([]);

		await run(enterpriseUser("cookie-token"));

		expect(mockRemoteLogout).toHaveBeenCalledWith("cookie-token");
		expect(local.removeSourceData).not.toHaveBeenCalled();
		expect(local.endSession).toHaveBeenCalled();
	});

	test("removes the workspace in the desktop app and signs out of the enterprise session", async () => {
		envModule.getExecutingEnvironment.mockReturnValue("tauri");
		const local = signedIn([]);

		await run();

		expect(local.removeWorkspace).toHaveBeenCalledWith({ ctx: expect.anything(), id: WORKSPACE });
		expect(local.clearGesUrl).toHaveBeenCalled();
		expect(local.endSession).toHaveBeenCalled();
		expect(local.endLocalSession).not.toHaveBeenCalled();
	});

	test("removes a source without a token without asking GES", async () => {
		const local = signedIn([source({ token: "" })]);

		await run();

		expect(mockRemoteLogout).not.toHaveBeenCalled();
		expect(local.removeSourceData).toHaveBeenCalledWith({ ctx: expect.anything(), sourceName: "ges.example.com" });
		expect(local.endSession).toHaveBeenCalled();
	});

	// A git refusal marks the source invalid, while its GES session may still be alive: GES ends it or answers 204.
	test.each([
		["a token", source({ token: "valid" })],
		["a token git refused", source({ token: "refused", isInvalid: true })],
	])("asks GES to end the session of %s before clearing the local state", async (_, signedInSource) => {
		const local = signedIn([signedInSource]);

		await run();

		expect(mockRemoteLogout).toHaveBeenCalledWith(signedInSource.token);
		expect(local.removeSourceData).toHaveBeenCalledWith({ ctx: expect.anything(), sourceName: "ges.example.com" });
		expect(local.endSession).toHaveBeenCalled();
	});
});
