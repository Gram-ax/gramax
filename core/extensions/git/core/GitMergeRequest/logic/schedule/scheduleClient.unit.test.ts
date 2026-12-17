/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { renderHook } from "@testing-library/react";
import { useScheduleClient } from "./scheduleClient";

jest.mock("@ext/enterprise/EnterpriseApi", () => ({ __esModule: true, default: jest.fn(() => ({})) }));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (select: (store: object) => unknown) =>
		select({ data: { name: "cards", sourceName: "git.bank.ru", link: { pathname: "git.bank.ru/bank/cards" } } }),
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({ __esModule: true, default: { value: null } }));
jest.mock("@core-ui/ContextServices/SourceDataService", () => ({
	__esModule: true,
	default: { value: [{ sourceType: "GitLab", domain: "ges.bank.ru", token: "t" }] },
}));
jest.mock("@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData", () => ({
	getEnterpriseSourceData: (sources: { domain: string; token: string }[], gesUrl: string) =>
		sources.find((s) => gesUrl.includes(s.domain)),
}));

const withGes = (gesUrl: string | undefined) => {
	(PageDataContextService as unknown as { value: object }).value = { conf: { enterprise: { gesUrl } } };
};

describe("useScheduleClient", () => {
	it("is there with the server and a sign-in to it", () => {
		withGes("https://ges.bank.ru");
		expect(renderHook(() => useScheduleClient()).result.current).toEqual(
			expect.objectContaining({ gesUrl: "https://ges.bank.ru", token: "t", resourceId: "bank/cards" }),
		);
	});

	it.each([
		["there is no enterprise server", undefined],
		["the user is not signed in to it", "https://other.ru"],
	])("is not there when %s", (_, gesUrl) => {
		withGes(gesUrl);
		expect(renderHook(() => useScheduleClient()).result.current).toBeNull();
	});
});
