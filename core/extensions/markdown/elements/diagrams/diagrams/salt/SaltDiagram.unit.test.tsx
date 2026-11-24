import { fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { DIAGRAM_CSS_VARS } from "../kit/cssVars";
import { SaltMockup } from "./SaltDiagram";

const mockRender = { fail: false };

jest.mock("./renderSalt", () => {
	const actual = jest.requireActual("./renderSalt");
	return {
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		default: (source: string) => {
			if (mockRender.fail) throw new Error("broken renderer");
			return actual.default(source);
		},
	};
});
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

class ResizeObserverStub {
	observe() {}
	disconnect() {}
}

beforeAll(() => {
	global.ResizeObserver = ResizeObserverStub as never;
});

afterEach(() => {
	mockRender.fail = false;
});

describe("Salt mockup in the article", () => {
	test("is in the server HTML, so a page shows it before any script runs", () => {
		const html = renderToString(<SaltMockup source="[Сохранить]" />);
		expect(html).toContain('<div class="salt" inert style="contain:paint">');
		expect(html).toContain('<span class="salt-button">Сохранить</span>');
	});

	test("a renderer failure shows the source and the error instead of breaking the article", () => {
		mockRender.fail = true;
		const { container } = render(<SaltMockup source="{+ [OK] }" />);
		expect(container.querySelector("pre")?.textContent).toBe("{+ [OK] }");
		expect(screen.getByText(/broken renderer/)).toBeTruthy();
		expect(container.querySelector(".salt")).toBeNull();
	});

	test("a double click opens the editor when one is given", () => {
		const openEditor = jest.fn();
		const { container } = render(<SaltMockup onDoubleClick={openEditor} source="[OK]" />);
		fireEvent.doubleClick(container.querySelector(".salt-canvas"));
		expect(openEditor).toHaveBeenCalledTimes(1);
	});

	test("its canvas carries the diagram kit's values, so a flow's lines and labels look as in every diagram", () => {
		const { container } = render(<SaltMockup source={"@startsalt\n{ Login }\n@endsalt"} />);
		const frame = container.querySelector<HTMLElement>(".salt-canvas");
		for (const [name, value] of Object.entries(DIAGRAM_CSS_VARS))
			expect(frame.style.getPropertyValue(name)).toBe(value);
		expect(frame.style.getPropertyValue("--gx-diagram-edge-line")).not.toBe("");
	});
});
