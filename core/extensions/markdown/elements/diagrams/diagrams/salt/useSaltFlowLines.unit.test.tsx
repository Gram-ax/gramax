import { render } from "@testing-library/react";
import { arrowHead } from "../kit/geometry";
import { SaltMockup } from "./SaltDiagram";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

class ResizeObserverStub {
	observe() {}
	disconnect() {}
}

const screen = (name: string) => `:{{\nsalt\n{+ ${name} }\n}};`;
/** Back from the third screen to the first. */
const FLOW = `repeat\n${screen("Сборка")}\n${screen("Справка")}\n${screen("Ошибка")}\nrepeat while (Назад)`;

/** Where each card lies, by its screen; the flow itself is 300 px wide. jsdom lays nothing out. */
const lay = (cards: Record<string, [number, number, number, number]>) => {
	jest.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
		const node = this.closest<HTMLElement>("[data-node]");
		const [left, top, right, bottom] = this.classList.contains("salt-flow")
			? [0, 0, 300, 400]
			: (cards[node?.dataset.node] ?? [0, 0, 0, 0]);
		return { left, top, right, bottom, width: right - left, height: bottom - top, x: left, y: top } as DOMRect;
	});
};

/** Where the link leaves its screen, and the gutter: the corner its first turn rounds. */
const pathOf = (container: HTMLElement) => {
	const d = container.querySelector('.salt-flow-links g[data-of="link"] path')?.getAttribute("d") ?? "";
	const [, startX, gutter] = /^M([\d.-]+) [\d.-]+ L[\d.-]+ [\d.-]+ Q([\d.-]+)/.exec(d)?.map(Number) ?? [];
	return { startX, gutter };
};

beforeAll(() => {
	global.ResizeObserver = ResizeObserverStub as never;
	Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
		configurable: true,
		get(this: HTMLElement) {
			return this.classList.contains("salt-flow") ? 300 : 0;
		},
	});
});

afterAll(() => {
	delete (HTMLElement.prototype as { offsetWidth?: number }).offsetWidth;
});

afterEach(() => jest.restoreAllMocks());

describe("An arrow back beside the flow", () => {
	test("goes out on the side where it cuts through no other screen", () => {
		// The arrow leaves the third screen; a card stands right of it at the same height, nothing on the left.
		lay({ n0: [100, 0, 200, 60], n1: [260, 200, 290, 260], n2: [150, 200, 250, 260] });
		const { container } = render(<SaltMockup source={FLOW} />);
		const { startX, gutter } = pathOf(container);
		expect(startX).toBe(150);
		expect(gutter).toBeLessThan(100);
	});

	test("with nothing in the way, goes out on the side of the column it leaves from", () => {
		lay({ n0: [100, 0, 200, 60], n1: [100, 100, 200, 160], n2: [160, 200, 260, 260] });
		const { container } = render(<SaltMockup source={FLOW} />);
		const { startX, gutter } = pathOf(container);
		expect(startX).toBe(260);
		expect(gutter).toBeGreaterThan(260);
	});

	test("is drawn as every diagram's line: rounded corners and the chevron of the diagram kit", () => {
		lay({ n0: [100, 0, 200, 60], n1: [100, 100, 200, 160], n2: [160, 200, 260, 260] });
		const { container } = render(<SaltMockup source={FLOW} />);
		const [line, head] = container.querySelectorAll('.salt-flow-links g[data-of="link"] path');
		expect(line.getAttribute("d")).toContain(" Q");
		expect(head.getAttribute("d")).toBe(arrowHead("chevron").d);
		expect(head.getAttribute("transform")).toMatch(/rotate\(180\)/);
	});
});

describe("The lines down the column", () => {
	test("are the diagram kit's edges, one for every room the layout left, under the cards", () => {
		lay({ n0: [100, 0, 200, 60], n1: [100, 100, 200, 160], n2: [160, 200, 260, 260] });
		const { container } = render(<SaltMockup source={FLOW} />);
		const drawn = container.querySelector(".salt-flow-links");
		const rooms = container.querySelectorAll(".salt-flow-edge").length;
		expect(rooms).toBeGreaterThan(0);
		expect(drawn.querySelectorAll('g.gx-edge-group[data-of="column"]')).toHaveLength(rooms);
		expect(drawn.parentElement.firstElementChild).toBe(drawn);
	});

	test("mark the flow they are drawn on, so that the plain lines a page without scripts draws give way", () => {
		lay({ n0: [100, 0, 200, 60], n1: [100, 100, 200, 160], n2: [160, 200, 260, 260] });
		const { container, unmount } = render(<SaltMockup source={FLOW} />);
		const flow = container.querySelector<HTMLElement>(".salt-flow");
		expect(flow.hasAttribute("data-lines")).toBe(true);
		unmount();
		expect(flow.hasAttribute("data-lines")).toBe(false);
	});

	test("an arrow into a screen ends in the kit's chevron; the way into a fork has none", () => {
		const { container } = render(
			<SaltMockup source={`${screen("Сборка")}\nif (Собралось?) then (да)\n${screen("Готово")}\nendif`} />,
		);
		const heads = (selector: string) =>
			Array.from(container.querySelectorAll<SVGGElement>('g[data-of="column"]'))
				.filter((_, k) => container.querySelectorAll(".salt-flow-edge")[k].matches(selector))
				.map((line) => line.querySelectorAll("path").length);
		expect(heads(".to-question")).toEqual([1]);
		expect(heads(".to-screen")).toEqual([2]);
	});
});
