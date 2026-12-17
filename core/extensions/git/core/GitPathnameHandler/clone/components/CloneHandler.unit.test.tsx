import type ShareData from "@ext/catalog/actions/share/model/ShareData";
import { fireEvent, render, screen } from "@testing-library/react";
import CloneHandler from "./CloneHandler";

const mockPushPath = jest.fn();
jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: mockPushPath }) }));
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isWeb: true }) }));
jest.mock("@core-ui/ContextServices/ModalToOpenService/ModalToOpenService", () => ({ resetValue: jest.fn() }));
jest.mock("@ext/localization/locale/translate", () => (key: string) => key);
jest.mock("@ext/catalog/actions/share/components/CloneWithShareData", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest module marker
	__esModule: true,
	default: ({ clonePath }: { clonePath: string }) => <output data-testid="clone-path">{clonePath}</output>,
}));
jest.mock("@ext/errorHandlers/client/OnNetworkApiErrorService", () => ({
	Provider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@ui-kit/AlertDialog", () => {
	const React = jest.requireActual<typeof import("react")>("react");
	const Container = ({ children }: { children?: React.ReactNode }) => React.createElement("div", null, children);
	return {
		AlertDialog: Container,
		AlertDialogAction: ({ children, onClick }: { children: React.ReactNode; onClick: () => void }) =>
			React.createElement("button", { onClick }, children),
		AlertDialogCancel: Container,
		AlertDialogContent: Container,
		AlertDialogDescription: Container,
		AlertDialogFooter: Container,
		AlertDialogHeader: Container,
		AlertDialogIcon: () => null,
		AlertDialogTitle: Container,
	};
});

it.each(["/dr/repo/main/-/article", "/dr/repo/main/-/article?mode=markdown&diff=1#section"])(
	"keeps the link when confirming the download after navigating home: %s",
	(path) => {
		jest.clearAllMocks();
		const url = new URL(path, "https://editor.example");
		Object.defineProperty(window, "location", {
			value: { pathname: url.pathname, search: url.search, hash: url.hash },
			writable: true,
		});
		render(<CloneHandler shareData={{ name: "repo" } as ShareData} />);
		expect(mockPushPath).toHaveBeenCalledWith("/");
		fireEvent.click(screen.getByRole("button", { name: "catalog.clone" }));
		expect(screen.getByTestId("clone-path").textContent).toBe(path);
	},
);
