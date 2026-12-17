/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers use __esModule. */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { GesCorporateSignIn } from "./GesCorporateSignIn";

const mockConf: { activeGesUrl?: string } = {};
const mockCheck = jest.fn();
const mockSave = jest.fn();
const mockLogin = jest.fn();
const mockApiUrlCreator = { setGesUrl: (url: string) => url };

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	__esModule: true,
	default: {
		get value() {
			return { conf: mockConf };
		},
	},
}));
jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({}) }));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => mockApiUrlCreator,
}));
jest.mock("@app/resolveModule/frontend", () => ({ __esModule: true, default: () => mockLogin }));
jest.mock("@ext/localization/locale/translate", () => ({ __esModule: true, default: (key: string) => key }));
jest.mock("@ext/enterprise/EnterpriseApi", () => ({
	__esModule: true,
	default: jest.fn().mockImplementation(() => ({ check: mockCheck })),
}));
jest.mock("../../../../ui-logic/ApiServices/FetchService", () => ({
	__esModule: true,
	default: { fetch: (url: string) => mockSave(url) },
}));
// Use the real form controls without loading unrelated components from the UI barrels.
jest.mock("@ui-kit/Form", () => ({
	...jest.requireActual("ics-ui-kit/components/form"),
	FormField: jest.requireActual("@ui-kit/Form/FormField").FormField,
}));
jest.mock("@ui-kit/Input", () => jest.requireActual("ics-ui-kit/components/input"));
jest.mock("@ui-kit/Button", () => ({
	Button: ({ startIcon: _startIcon, ...props }) => require("react").createElement("button", props),
	LoadingButtonTemplate: () => require("react").createElement("button", { disabled: true }, "Loading"),
}));

const GES_URL = "https://ges.example.com";
const input = () => screen.getByRole("textbox") as HTMLInputElement;

describe("GesCorporateSignIn", () => {
	beforeEach(() => {
		delete mockConf.activeGesUrl;
		localStorage.clear();
		jest.clearAllMocks();
		mockCheck.mockResolvedValue(true);
		// jsdom's URL lacks the browser's canParse method.
		if (!URL.canParse)
			URL.canParse = (value: string) => {
				try {
					new URL(value);
					return true;
				} catch {
					return false;
				}
			};
	});

	test.each([
		[undefined, undefined, ""],
		[undefined, GES_URL, ""],
		["", GES_URL, ""],
		["https://active.example.com", GES_URL, "https://active.example.com"],
	])("initializes from the active address (%s) with legacy storage (%s)", (activeGesUrl, lastGesUrl, expected) => {
		mockConf.activeGesUrl = activeGesUrl;
		if (lastGesUrl) localStorage.setItem("lastGesUrl", lastGesUrl);
		render(<GesCorporateSignIn />);
		expect(input().value).toBe(expected);
	});

	test("submits the normalized address without saving it in browser storage", async () => {
		render(<GesCorporateSignIn />);
		fireEvent.change(input(), { target: { value: `  ${GES_URL}/some/path  ` } });
		fireEvent.submit(input().closest("form"));
		await waitFor(() => expect(mockLogin).toHaveBeenCalledTimes(1));
		expect(mockSave).toHaveBeenCalledWith(GES_URL);
		expect(localStorage.getItem("lastGesUrl")).toBeNull();
	});

	test("does not sign in when the server is unavailable", async () => {
		mockCheck.mockResolvedValue(false);
		render(<GesCorporateSignIn />);
		fireEvent.change(input(), { target: { value: "https://unavailable.example.com" } });
		fireEvent.submit(input().closest("form"));
		await screen.findByText("forms.sign-in-ges-tauri.errors.enterpriseServerIsNotAvailable");
		expect(mockSave).not.toHaveBeenCalled();
		expect(mockLogin).not.toHaveBeenCalled();
	});

	test("rejects a malformed address", async () => {
		render(<GesCorporateSignIn />);
		fireEvent.change(input(), { target: { value: "invalid-url" } });
		fireEvent.submit(input().closest("form"));
		await screen.findByText("forms.sign-in-ges-tauri.errors.urlIsNotValid");
		expect(mockSave).not.toHaveBeenCalled();
	});
});
