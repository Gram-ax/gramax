/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import type { ReactNode } from "react";

jest.mock("@components/ContextProviders", () => ({
	__esModule: true,
	default: ({ children }: { children: ReactNode }) => <div data-providers>{children}</div>,
}));
jest.mock("@ext/enterprise/notifications/NotificationsInit", () => ({
	NotificationsInit: () => <div>NotificationsInit</div>,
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
jest.mock("../../../../core/components/Pages/components/DocportalPage", () => ({ DocportalPage: () => null }));
jest.mock("../../../web/src/components/Atoms/AppError", () => ({ __esModule: true, default: () => null }));
jest.mock("../../../web/src/logic/Api/useLocation", () => ({ __esModule: true, default: () => ["/", jest.fn()] }));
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
	// Without the GES notification socket the feed shows a new notification only after a reload.
	it("connects to the GES notifications inside the context providers", () => {
		render(<App initialData={{ context: {}, data: {} } as unknown as PageProps} />);

		expect(screen.getByText("NotificationsInit").closest("[data-providers]")).not.toBeNull();
	});
});
