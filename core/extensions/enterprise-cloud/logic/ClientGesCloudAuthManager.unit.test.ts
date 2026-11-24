import YamlFileConfig from "@core/utils/YamlFileConfig";
import type { AppConfigWithGesCloud } from "@ext/enterprise-cloud/config/AppConfigWithGesCloud";
import { GesCloudApi, type GesCloudUserWithPermissions } from "@ext/enterprise-cloud/GesCloudApi";
import { GesCloudManager } from "@ext/enterprise-cloud/GesCloudManager";
import localUser from "@ext/security/logic/User/localUser";
import { ClientGesCloudAuthManager } from "./ClientGesCloudAuthManager";

const cloudUser: GesCloudUserWithPermissions = {
	info: { id: "1", name: "Anna", mail: "anna@example.com" },
	workspacePermissions: ["read", "write"],
	catalogsPermissions: { docs: ["read", "write"] },
	catalogsProps: { docs: { mainBranch: "master", mainBranchProtected: false } },
};

const offline = () => Promise.reject(new TypeError("Load failed"));

// One app's file config across restarts: each test starts the auth manager over, as the app does when it opens.
const createApp = () => {
	const config = YamlFileConfig.dummy<AppConfigWithGesCloud>();
	const manager = new GesCloudManager({ url: "https://cloud.example.com", enabled: true }, config);
	return { start: () => new ClientGesCloudAuthManager(manager, () => "/workspace") };
};

describe("Signed in to Gramax Cloud", () => {
	const getUser = jest.spyOn(GesCloudApi.prototype, "getUser");
	afterEach(() => getUser.mockReset());

	test("opens without the network as the user the cloud described last time, with their rights", async () => {
		const app = createApp();
		getUser.mockResolvedValueOnce(cloudUser);
		await app.start().getUser();

		getUser.mockImplementationOnce(offline);
		const user = await app.start().getUser();

		expect(user.isLogged).toBe(true);
		expect(user.info.name).toBe("Anna");
		expect(user.type).toBe("ges-cloud");
	});

	test("opens without the network as the local user when the cloud was never reached", async () => {
		const app = createApp();
		getUser.mockImplementationOnce(offline);

		expect(await app.start().getUser()).toBe(localUser);
	});

	test("asks the cloud again once the network is back", async () => {
		const app = createApp();
		const auth = app.start();
		getUser.mockImplementationOnce(offline);
		await auth.getUser();

		getUser.mockResolvedValueOnce({ ...cloudUser, info: { ...cloudUser.info, name: "Anna Petrova" } });
		const user = await auth.getUser();

		expect(user.info.name).toBe("Anna Petrova");
	});

	test("signed out in the cloud, opens without the network as the local user, not the one stored before", async () => {
		const app = createApp();
		getUser.mockResolvedValueOnce(cloudUser);
		await app.start().getUser();
		getUser.mockResolvedValueOnce(null);
		await app.start().getUser();

		getUser.mockImplementationOnce(offline);

		expect(await app.start().getUser()).toBe(localUser);
	});
});
