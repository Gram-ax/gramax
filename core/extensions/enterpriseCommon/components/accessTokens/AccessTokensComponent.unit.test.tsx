import { render, screen, waitFor } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import AccessTokensComponent from "./AccessTokensComponent";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (key: string) => key,
	getCurrentLanguage: () => "en",
}));

const token = { id: "1", name: "ci-token", expiresAt: "2027-01-01", createdAt: "2026-11-01" };

test("shows its toolbar and table, loading in the table, and asks for the tokens only once nothing is pending", async () => {
	const getTokens = jest.fn(async () => [token]);
	const tokens = (pending: boolean) => (
		<TooltipProvider>
			<AccessTokensComponent
				createToken={jest.fn()}
				getTokens={getTokens}
				pending={pending}
				revokeToken={jest.fn()}
				serverUrl="https://ges.example"
			/>
		</TooltipProvider>
	);

	const view = render(tokens(true));
	expect(screen.getByPlaceholderText("enterprise-cloud.org-settings.tokens.placeholder")).toBeTruthy();
	expect(screen.getByText("loading")).toBeTruthy();
	expect(getTokens).not.toHaveBeenCalled();

	view.rerender(tokens(false));
	await waitFor(() => expect(screen.getByText("ci-token")).toBeTruthy());
	expect(getTokens).toHaveBeenCalledTimes(1);
});

test("keeps the one loader in the table: the title waits for the count without a loader of its own", async () => {
	const header = (title: React.ReactNode) => <h1 data-testid="title">{title}</h1>;
	render(
		<TooltipProvider>
			<AccessTokensComponent
				createToken={jest.fn()}
				getTokens={async () => [token]}
				renderHeader={({ title }) => header(title)}
				revokeToken={jest.fn()}
				serverUrl="https://ges.example"
			/>
		</TooltipProvider>,
	);

	expect(screen.getByText("loading")).toBeTruthy();
	expect(screen.getByTestId("title").querySelector(".animate-spin")).toBeNull();
	await waitFor(() => expect(screen.getByTestId("title").textContent).toContain("1"));
});
