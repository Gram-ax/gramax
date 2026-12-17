import { act, render } from "@testing-library/react";
import GesAccessTokensComponent from "./GesAccessTokensComponent";

let mockTokens: { pending: boolean } | null;
let mockResolveHealth: (healthy: boolean) => void = () => {};

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: { conf: { enterprise: { gesUrl: "https://ges.example" } } } },
}));
jest.mock("@core-ui/ContextServices/SourceDataService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: [] },
}));
jest.mock("@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData", () => ({
	getEnterpriseSourceData: () => ({ token: "t" }),
}));
jest.mock("@ext/enterprise/EnterpriseApi", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: class {
		healthcheckAccessTokens() {
			return new Promise<boolean>((resolve) => {
				mockResolveHealth = resolve;
			});
		}
	},
}));
jest.mock("@ext/enterpriseCommon/components/accessTokens/AccessTokensComponent", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (props: { pending: boolean }) => {
		mockTokens = props;
		return null;
	},
}));
jest.mock("../../hooks/useAdminHeader", () => ({ useAdminHeader: () => {} }));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (key: string) => key,
}));

beforeEach(() => {
	mockTokens = null;
});

test("shows the tokens' table while the token service is checked, and asks for tokens once it answers", async () => {
	render(<GesAccessTokensComponent />);
	expect(mockTokens?.pending).toBe(true);

	await act(async () => mockResolveHealth(true));
	expect(mockTokens?.pending).toBe(false);
});

test("replaces the table with the service message once the token service is known to be down", async () => {
	render(<GesAccessTokensComponent />);
	mockTokens = null;

	await act(async () => mockResolveHealth(false));
	expect(mockTokens).toBeNull();
});
