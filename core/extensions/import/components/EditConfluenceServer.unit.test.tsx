import { FooterPortalProvider, useGetFooterButtons } from "@core-ui/hooks/useFooterPortal";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import EditConfluenceServer from "@ext/import/components/EditConfluenceServer";
import t from "@ext/localization/locale/translate";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const mockHttpFetch = jest.fn();
jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest uses this flag for ES module mocks.
	__esModule: true,
	default: (name: string) => (name === "httpFetch" ? mockHttpFetch : undefined),
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest uses this flag for ES module mocks.
	__esModule: true,
	default: { notify: jest.fn() },
}));

const Footer = () => {
	const { primaryButton } = useGetFooterButtons();
	return <>{primaryButton}</>;
};

const renderForm = () => {
	const onSubmit = jest.fn();
	render(
		<FooterPortalProvider>
			<EditConfluenceServer
				data={{ domain: "https://example.com/confluence/", token: "token" }}
				onSubmit={onSubmit}
			/>
			<Footer />
		</FooterPortalProvider>,
	);
	return onSubmit;
};

describe("EditConfluenceServer", () => {
	beforeEach(() => jest.clearAllMocks());

	test.each([
		[401, "unauthorized", "token"],
		[403, "forbidden", "token"],
		[404, "not-found", "url"],
		[429, "rate-limit", "url"],
		[500, "server", "url"],
	] as const)("explains HTTP %s as %s on the %s field", async (status, reason, field) => {
		mockHttpFetch.mockResolvedValueOnce({
			status,
			body: {},
			headers: { get: () => "application/json" },
			text: async () => "{}",
		});
		const onSubmit = renderForm();

		fireEvent.click(screen.getByRole("button", { name: t("add") }));

		const message = t(`confluence.connection.${reason}`, { status });
		await screen.findByText(message);
		const placeholder =
			field === "token"
				? t("forms.confluence-server-source-data.props.token.placeholder")
				: t("forms.confluence-server-source-data.props.domain.placeholder");
		expect(screen.getByPlaceholderText(placeholder).getAttribute("aria-invalid")).toBe("true");
		expect(onSubmit).not.toHaveBeenCalled();
	});

	test("saves the full context path after a successful check", async () => {
		mockHttpFetch.mockResolvedValueOnce({
			status: 200,
			body: {},
			headers: { get: () => "application/json" },
			text: async () =>
				JSON.stringify({ displayName: "User", username: "user", profilePicture: { path: "/avatar.png" } }),
		});
		const onSubmit = renderForm();

		fireEvent.click(screen.getByRole("button", { name: t("add") }));

		await waitFor(() =>
			expect(onSubmit).toHaveBeenCalledWith(
				expect.objectContaining({ domain: "https://example.com/confluence" }),
			),
		);
	});

	test("sends unexpected failures to the generic error dialog", async () => {
		const cause = new Error("Unexpected invariant failure");
		mockHttpFetch.mockRejectedValueOnce(cause);
		const onSubmit = renderForm();

		fireEvent.click(screen.getByRole("button", { name: t("add") }));

		await waitFor(() =>
			expect(ErrorConfirmService.notify).toHaveBeenCalledWith(
				expect.objectContaining({
					cause,
					props: expect.objectContaining({ errorCode: "command-failed" }),
				}),
			),
		);
		expect(onSubmit).not.toHaveBeenCalled();
	});
});
