import { renderHook } from "@testing-library/react";
import { useHomepageLayoutStore } from "../store/homepageLayoutStore";
import { useHomeLink } from "./useHomeLink";

let mockPlatform = { isStatic: false, isStaticCli: false };
const mockPageDataContext = { conf: { logo: {} as { imageUrl?: string }, cloudServiceUrl: undefined as string } };

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ path: "/catalog/article", basePath: "" }) }));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	get value() {
		return mockPageDataContext;
	},
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({ current: () => ({ path: "workspace" }) }));
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => mockPlatform }));

describe("useHomeLink", () => {
	beforeEach(() => {
		mockPlatform = { isStatic: false, isStaticCli: false };
		mockPageDataContext.conf.logo = {};
		mockPageDataContext.conf.cloudServiceUrl = undefined;
		useHomepageLayoutStore.setState({ homeHref: "/", workspacePath: undefined });
	});

	it("leads to the root home page by default", () => {
		const { result } = renderHook(() => useHomeLink());

		expect(result.current?.pathname).toBe("/");
	});

	it("leads back to the folder last seen in the current workspace", () => {
		useHomepageLayoutStore.setState({ homeHref: "/home/docs/guides", workspacePath: "workspace" });

		const { result } = renderHook(() => useHomeLink());

		expect(result.current?.pathname).toBe("/home/docs/guides");
	});

	it("leads to the root home page when the folder was seen in another workspace", () => {
		useHomepageLayoutStore.setState({ homeHref: "/home/docs/guides", workspacePath: "other-workspace" });

		const { result } = renderHook(() => useHomeLink());

		expect(result.current?.pathname).toBe("/");
	});

	it("is hidden in a static build without a cloud service", () => {
		mockPlatform = { isStatic: true, isStaticCli: false };

		const { result } = renderHook(() => useHomeLink());

		expect(result.current).toBeNull();
	});

	it("is shown in a static build with a cloud service", () => {
		mockPlatform = { isStatic: true, isStaticCli: false };
		mockPageDataContext.conf.cloudServiceUrl = "https://cloud.example";

		const { result } = renderHook(() => useHomeLink());

		expect(result.current?.pathname).toBe("/");
	});

	it("is hidden when the workspace has a custom logo", () => {
		mockPageDataContext.conf.logo = { imageUrl: "/logo.svg" };

		const { result } = renderHook(() => useHomeLink());

		expect(result.current).toBeNull();
	});
});
