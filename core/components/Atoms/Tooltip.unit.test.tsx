/** @jest-environment node */
import { renderToString } from "react-dom/server";
import Tooltip from "./Tooltip";

describe("Tooltip on the server", () => {
	// jest.setup stubs a window even in the node environment; a server has none.
	const stubWindow = globalThis.window;
	beforeAll(() => {
		Reflect.deleteProperty(globalThis, "window");
	});
	afterAll(() => {
		Object.defineProperty(globalThis, "window", { value: stubWindow, writable: true, configurable: true });
	});

	test("renders its trigger, as the browser does until the tooltip opens", () => {
		const html = renderToString(
			<Tooltip content="Copy link">
				<i className="link-icon" />
			</Tooltip>,
		);

		expect(html).toBe('<i class="link-icon"></i>');
	});
});
