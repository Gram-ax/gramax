/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import type { ReactNode } from "react";

jest.mock("@components/ContextProviderServices", () => ({
	__esModule: true,
	default: ({ children }: { children: ReactNode }) => <div data-providers>{children}</div>,
}));
jest.mock("@ext/enterprise/notifications/center/components/NotificationCenter", () => ({
	NotificationCenter: () => <div>NotificationCenter</div>,
}));
jest.mock("@ext/enterprise/events/GesEvents", () => ({
	GesEvents: () => <div>GesEvents</div>,
}));
jest.mock("@ext/enterprise/components/SingInOut/hooks/useSessionExpirationToast", () => ({
	__esModule: true,
	default: () => undefined,
}));
jest.mock("@ext/errorHandlers/client/components/ErrorBoundary", () => ({
	__esModule: true,
	default: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
jest.mock("@ext/Theme/utils", () => ({ useApplyTheme: () => undefined }));
jest.mock("@plugins/api/events", () => ({ usePluginEvent: () => undefined }));
jest.mock("@ui-kit/Toast", () => ({ Toaster: () => null }));
jest.mock("../../../../core/components/Pages/components/DocportalPage", () => {
	const DocportalRouter = jest.requireActual("../logic/DocportalRouter").default;
	return { DocportalPage: () => <span data-router-path>{DocportalRouter.use([]).path}</span> };
});
jest.mock("@ext/errorHandlers/client/components/AppError", () => ({ __esModule: true, default: () => null }));
jest.mock("../logic/usePortalPageData", () => ({
	usePortalPageData: (_: string, initialData: unknown) => ({
		pageData: initialData,
		error: null,
		refresh: jest.fn(),
	}),
}));

import type { PageProps } from "@components/Pages/models/Pages";
import { render, screen } from "@testing-library/react";
import { App } from "./App";

describe("DocPortal App", () => {
	// Without the GES notification socket the center shows a new notification only after a reload.
	it("mounts the GES event components inside the context providers", () => {
		render(<App initialData={{ context: {}, data: {} } as unknown as PageProps} />);

		for (const label of ["NotificationCenter", "GesEvents"]) {
			expect(screen.getAllByText(label)).toHaveLength(1);
			expect(screen.getByText(label).closest("[data-providers]")).not.toBeNull();
		}
	});

	// The router base strips the base path from the location it reads, so the hook has to hand it the whole address.
	it("tells the router the path of the page without the base path", () => {
		window.__BASE_PATH__ = "/docs";
		window.history.replaceState(null, "", "/docs/catalog/article");

		const { container } = render(<App initialData={{ context: {}, data: {} } as unknown as PageProps} />);

		expect(container.querySelector("[data-router-path]")?.textContent).toBe("/catalog/article");
	});
});
