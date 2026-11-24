/**
 * @jest-environment jsdom
 */
import waitForOpenApiBlocks from "../waitForOpenApiBlocks";

const source = (): { root: HTMLElement; doc: HTMLElement & { model?: unknown } } => {
	const root = document.createElement("div");
	root.innerHTML = '<div data-testid="open-api"><div class="openapi-block"><openapi-doc></openapi-doc></div></div>';
	return { root, doc: root.querySelector("openapi-doc") as HTMLElement & { model?: unknown } };
};

const track = (promise: Promise<void>) => {
	const state = { ready: false };
	const settled = promise.then(() => {
		state.ready = true;
	});
	return { state, settled };
};

describe("Print waits for every OpenAPI block to be drawn", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	test("a model without the render marker is not ready yet", async () => {
		const { root, doc } = source();
		doc.model = { validationErrors: [] };
		const wait = track(waitForOpenApiBlocks(root));

		await jest.advanceTimersByTimeAsync(100);

		expect(wait.state.ready).toBe(false);
	});

	test("the render marker releases the export once the DOM is quiet", async () => {
		const { root, doc } = source();
		doc.model = { validationErrors: [] };
		const wait = track(waitForOpenApiBlocks(root));

		// OpenApiViewer uses toggleAttribute: the value is empty, not the string "true".
		doc.toggleAttribute("data-openapi-rendered", true);
		doc.dispatchEvent(new Event("openapi-updated", { bubbles: true }));
		await jest.advanceTimersByTimeAsync(50);

		expect(wait.state.ready).toBe(true);
	});

	test("a spec that cannot be shown does not hold the export until the timeout", async () => {
		const { root, doc } = source();
		doc.model = { validationErrors: ["paths must be an object"] };
		const wait = track(waitForOpenApiBlocks(root));

		await jest.advanceTimersByTimeAsync(50);

		expect(wait.state.ready).toBe(true);
	});
});
