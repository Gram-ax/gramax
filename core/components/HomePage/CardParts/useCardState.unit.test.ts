import { setCardLoading } from "@components/HomePage/CardParts/CardStore";
import useCardState from "@components/HomePage/CardParts/useCardState";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { act, renderHook } from "@testing-library/react";

jest.mock("@ext/git/actions/Clone/logic/useRemoteProgress", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => ({
		isCloning: false,
		progress: null,
		error: null,
		start: jest.fn(),
		clear: jest.fn(),
		operationId: undefined,
	}),
}));

const link = { name: "docs", status: "ready" } as CatalogLink;

// The same catalog on the home page twice: once under "Unpublished changes", once in its own group.
const twoCards = () => [renderHook(() => useCardState(link)), renderHook(() => useCardState(link))];

describe("Home page card of a catalog shown twice", () => {
	test("only the clicked card shows that the catalog is opening", () => {
		const [clicked, other] = twoCards();

		act(() => clicked.result.current.markOpening());

		expect(clicked.result.current.state).toBe("opening");
		expect(other.result.current.state).toBe("ready");
	});

	test("the clicked card keeps opening when the other one leaves the page", () => {
		const [clicked, other] = twoCards();

		act(() => clicked.result.current.markOpening());
		other.unmount();

		expect(clicked.result.current.state).toBe("opening");
	});

	test("a catalog being moved shows on both cards", () => {
		const [first, second] = twoCards();

		act(() => setCardLoading(link.name, true));

		expect(first.result.current.state).toBe("opening");
		expect(second.result.current.state).toBe("opening");
	});
});
