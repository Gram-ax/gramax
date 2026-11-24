/** @jest-environment node */
import type { ApprovalSignature } from "@ext/git/core/GitMergeRequest/model/MergeRequest";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import type Storage from "@ext/storage/logic/Storage";
import initReviewers from "./initReviewers";

const mockAddReviews = jest.fn();
jest.mock("@ext/enterprise/EnterpriseApi", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn().mockImplementation(() => ({ addReviews: mockAddReviews })),
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
	getCurrentLanguage: () => "ru",
}));

const GES_URL = "https://ges.example.com";
const BRANCH = "feature";
const source = { sourceType: SourceType.gitLab, domain: "ges.example.com", token: "token" } as unknown as SourceData;
const storage = {
	getType: async () => SourceType.gitLab,
	getGroup: async () => "space",
	getName: async () => "catalog",
} as unknown as Storage;
const approvers = [{ email: "reviewer@example.com" }] as ApprovalSignature[];

describe("initReviewers", () => {
	beforeEach(() => {
		mockAddReviews.mockReset().mockResolvedValue({ data: true });
	});

	test("asks GES add-reviews to give the approvers the reviewer role on the branch", async () => {
		await initReviewers(GES_URL, source, storage, approvers, BRANCH);

		expect(mockAddReviews).toHaveBeenCalledWith("token", "space/catalog", ["reviewer@example.com"], BRANCH);
	});

	test("a merge request without approvers asks GES nothing", async () => {
		await initReviewers(GES_URL, source, storage, [], BRANCH);

		expect(mockAddReviews).not.toHaveBeenCalled();
	});

	test("a storage the workspace GES does not manage is skipped", async () => {
		await initReviewers("https://docs.other.org", source, storage, approvers, BRANCH);

		expect(mockAddReviews).not.toHaveBeenCalled();
	});

	test("a refused request is an error", async () => {
		mockAddReviews.mockResolvedValue({ data: false });

		await expect(initReviewers(GES_URL, source, storage, approvers, BRANCH)).rejects.toThrow(
			"enterprise.add-reviews.failed-to-add-message",
		);
	});
});
