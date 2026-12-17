import Theme from "@ext/Theme/Theme";
import { gesCloudServer, gesServer, getClientServerUrl } from "./availableCatalogsServer";

const mockGes = { getAvailableCatalogs: jest.fn(), checkCatalogTitle: jest.fn(), getCatalogLogo: jest.fn() };
const mockGesCloud = { getAvailableCatalogs: jest.fn(), checkCatalogTitle: jest.fn(), getCatalogLogo: jest.fn() };

jest.mock("@ext/enterprise/EnterpriseApi", () => jest.fn().mockImplementation(() => mockGes));
jest.mock("@ext/enterprise-cloud/GesCloudApi", () => ({
	GesCloudApi: jest.fn().mockImplementation(() => mockGesCloud),
}));

describe("availableCatalogsServer", () => {
	beforeEach(() => jest.clearAllMocks());

	it("asks GES with the user's token", async () => {
		const server = gesServer("https://ges.example", "ges-token");

		await server.list();
		await server.checkTitle("Guide", ["docs/guide"]);
		await server.logo("docs/guide", Theme.dark);

		expect(mockGes.getAvailableCatalogs).toHaveBeenCalledWith("ges-token");
		expect(mockGes.checkCatalogTitle).toHaveBeenCalledWith("ges-token", {
			title: "Guide",
			excludeRepos: ["docs/guide"],
		});
		expect(mockGes.getCatalogLogo).toHaveBeenCalledWith("ges-token", "docs/guide", Theme.dark);
	});

	it("asks GES Cloud without a token", async () => {
		const server = gesCloudServer("https://org01.cloud.example");

		await server.list();
		await server.checkTitle("Guide", ["org01/ws1/docs"]);
		await server.logo("org01/ws1/docs", Theme.light);

		expect(mockGesCloud.getAvailableCatalogs).toHaveBeenCalledWith();
		expect(mockGesCloud.checkCatalogTitle).toHaveBeenCalledWith("Guide", ["org01/ws1/docs"]);
		expect(mockGesCloud.getCatalogLogo).toHaveBeenCalledWith("org01/ws1/docs", Theme.light);
	});

	describe("getClientServerUrl", () => {
		it("takes GES Cloud over the workspace's GES while GES Cloud is on", () => {
			expect(
				getClientServerUrl({ url: "https://org01.cloud.example", enabled: true }, "https://ges.example"),
			).toEqual({ url: "https://org01.cloud.example", isCloud: true });
		});

		it("takes the workspace's GES while GES Cloud is off", () => {
			expect(
				getClientServerUrl({ url: "https://org01.cloud.example", enabled: false }, "https://ges.example"),
			).toEqual({ url: "https://ges.example", isCloud: false });
		});

		it("finds nothing without GES Cloud and GES", () => {
			expect(getClientServerUrl({}, undefined)).toBeUndefined();
		});
	});
});
