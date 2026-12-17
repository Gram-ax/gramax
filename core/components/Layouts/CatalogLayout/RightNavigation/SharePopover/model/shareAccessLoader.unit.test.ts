import EnterpriseService from "@ext/enterprise/EnterpriseService";
import { getResourceConfig } from "@ext/enterprise/notifications/getResourceConfig";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import { loadCloudAccess, loadResourceAccess } from "./shareAccessLoader";

jest.mock("@ext/enterprise/notifications/getResourceConfig", () => ({ getResourceConfig: jest.fn() }));
jest.mock("@ext/enterprise/EnterpriseService");
jest.mock("@ext/enterprise-cloud/GesCloudApi");

const resourceConfig = jest.mocked(getResourceConfig);
const getConfig = jest.mocked(EnterpriseService.prototype.getConfig);
const loadGesAccess = (canLoadEnterpriseAccessSettings = true, withPopoverData = true) =>
	loadResourceAccess({
		isCloud: false,
		cloudUrl: "",
		gesUrl: "https://ges.example",
		token: "token",
		resourceId: "group/catalog",
		canLoadEnterpriseAccessSettings,
		withPopoverData,
	});
const resource = {
	id: "group/catalog",
	mainBranch: "master",
	mainBranchProtected: false,
	access: { users: [], groups: [] },
};
const answerEditors = (editors: () => Promise<unknown>) =>
	getConfig.mockImplementation(((tab: string) =>
		tab === "editors" ? editors() : Promise.resolve({ data: {}, etag: null, notModified: false })) as never);

beforeEach(() => {
	getConfig.mockReset();
	resourceConfig.mockResolvedValue(resource);
});

describe("Editor seats of a GES catalog", () => {
	it("reads the seats from the editors config", async () => {
		answerEditors(() =>
			Promise.resolve({ data: { count: 3, editors: ["a@example.com"] }, etag: null, notModified: false }),
		);

		expect((await loadGesAccess()).editorSeats).toEqual({ count: 3, editors: ["a@example.com"] });
	});

	it("reads an editors.yaml with an empty editors key as no editors", async () => {
		answerEditors(() => Promise.resolve({ data: { count: 3, editors: null }, etag: null, notModified: false }));

		expect((await loadGesAccess()).editorSeats).toEqual({ count: 3, editors: [] });
	});

	it("leaves the seats unknown and the access loaded when GES refuses the editors config", async () => {
		answerEditors(() => Promise.reject(new Error("forbidden")));

		const access = await loadGesAccess();

		expect(access.editorSeats).toBeNull();
		expect(access.error).toBe(false);
		expect(access.resource).toEqual(resource);
	});

	it("does not ask for the seats of a user who cannot configure the access", async () => {
		const access = await loadGesAccess(false);

		expect(getConfig).not.toHaveBeenCalled();
		expect(access.editorSeats).toBeNull();
	});

	it("does not ask for the seats while the popover is closed", async () => {
		const access = await loadGesAccess(true, false);

		expect(getConfig).not.toHaveBeenCalled();
		expect(access.resource).toEqual(resource);
	});
});

describe("Access of a Cloud catalog", () => {
	const getRepositoryResource = jest.mocked(GesCloudApi.prototype.getRepositoryResource);
	const getRepositoryData = jest.mocked(GesCloudApi.prototype.getRepositoryData);
	const getMembers = jest.mocked(GesCloudApi.prototype.getMembers);
	const resource = {
		id: "group/catalog",
		mainBranch: "",
		mainBranchProtected: false,
		access: { users: [], groups: [] },
	};
	const loadCloudAccess = (withPopoverData: boolean) =>
		loadResourceAccess({
			isCloud: true,
			cloudUrl: "https://cloud.example",
			resourceId: "group/catalog",
			canLoadEnterpriseAccessSettings: true,
			withPopoverData,
		});

	beforeEach(() => {
		jest.clearAllMocks();
		getRepositoryResource.mockResolvedValue(resource);
		getRepositoryData.mockResolvedValue({ resources: [resource], editors: { count: 2, editors: [] } });
		getMembers.mockResolvedValue([]);
	});

	it("asks Cloud for this catalog alone while the popover is closed", async () => {
		const access = await loadCloudAccess(false);

		expect(getRepositoryResource).toHaveBeenCalledWith("group/catalog");
		expect(getRepositoryData).not.toHaveBeenCalled();
		expect(getMembers).not.toHaveBeenCalled();
		expect(access.resource).toEqual(resource);
		expect(access.error).toBe(false);
	});

	it("loads the organization's members and editor seats for the open popover", async () => {
		const access = await loadCloudAccess(true);

		expect(getRepositoryResource).not.toHaveBeenCalled();
		expect(getMembers).toHaveBeenCalled();
		expect(access.resource).toEqual(resource);
		expect(access.editorSeats).toEqual({ count: 2, editors: [] });
	});
});

describe("Repositories and members of a Cloud organization loaded together", () => {
	it("distinguishes a failed member request from an empty organization", async () => {
		const getMembers = jest.fn().mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce([]);
		const api = { getRepositoryData: jest.fn().mockResolvedValue({ resources: [] }), getMembers };
		await expect(loadCloudAccess(api)).resolves.toEqual([{ resources: [] }, { members: [], error: true }]);
		await expect(loadCloudAccess(api)).resolves.toEqual([{ resources: [] }, { members: [], error: false }]);
	});

	it("propagates repository errors", async () => {
		const error = new Error("repository unavailable");
		await expect(
			loadCloudAccess({ getRepositoryData: () => Promise.reject(error), getMembers: async () => [] }),
		).rejects.toBe(error);
	});
});
