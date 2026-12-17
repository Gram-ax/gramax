import ContextProviders from "@components/ContextProviders";
import type { PageProps } from "@components/Pages/models/Pages";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

jest.mock("@components/ContextProviderServices", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker
	__esModule: true,
	default: ({ children }: { children: ReactNode }) => <div data-testid="services">{children}</div>,
}));
jest.mock("@ext/errorHandlers/client/components/ErrorBoundary", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker
	__esModule: true,
	default: ({ children, resetKey }: { children: ReactNode; resetKey: string }) => (
		<div data-reset-key={resetKey} data-testid="errors">
			{children}
		</div>
	),
}));
jest.mock("@ext/enterprise/events/GesEvents", () => ({ GesEvents: () => <div>GES events</div> }));
jest.mock("@ext/enterprise/notifications/center/components/NotificationCenter", () => ({
	NotificationCenter: () => <div>Notification events</div>,
}));

const pageProps = { context: {} } as unknown as PageProps;

describe("ContextProviders event initialization", () => {
	test.each(["web", "tauri", "docportal"] as const)(
		"automatically initializes events once inside contexts and the error boundary on %s",
		(platform) => {
			render(
				<ContextProviders pageProps={pageProps} platform={platform} resetKey="/article">
					<span>Page</span>
				</ContextProviders>,
			);
			for (const label of ["GES events", "Notification events", "Page"]) {
				expect(screen.getAllByText(label)).toHaveLength(1);
				expect(screen.getByText(label).closest('[data-testid="services"]')).toBeTruthy();
				expect(screen.getByText(label).closest('[data-testid="errors"]')).toBeTruthy();
			}
			expect(screen.getByTestId("errors").dataset.resetKey).toBe("/article");
		},
	);

	test("the portal admin retains its content without notification polling, sockets or a new error boundary", () => {
		render(
			<ContextProviders isAdmin pageProps={pageProps} platform="docportal">
				<span>Admin</span>
			</ContextProviders>,
		);
		expect(screen.getByText("Admin").closest('[data-testid="services"]')).toBeTruthy();
		expect(screen.queryByText("GES events")).toBeNull();
		expect(screen.queryByText("Notification events")).toBeNull();
		expect(screen.queryByTestId("errors")).toBeNull();
	});
});
