/** @jest-environment node */
import waitForVideoStream from "./waitForVideoStream";

const STATUS_URL = "https://ges.example/-/media/v/abc.def/status";

const answering = (...responses: Response[]) => {
	const fetchMock = jest.spyOn(global, "fetch");
	for (const response of responses) fetchMock.mockResolvedValueOnce(response);
	return fetchMock;
};

const preparing = () => Response.json({ state: "preparing", received: 0, size: 100 });

const page = Object.assign(new EventTarget(), { hidden: false });

const showPage = (shown: boolean) => {
	page.hidden = !shown;
	page.dispatchEvent(new Event("visibilitychange"));
};

beforeAll(() => {
	global.document = page as unknown as Document;
});

afterEach(() => {
	jest.restoreAllMocks();
	jest.useRealTimers();
	page.hidden = false;
});

describe("waitForVideoStream", () => {
	it("asks at once, reports the percent prepared and finishes when the object is ready", async () => {
		const fetchMock = answering(
			Response.json({ state: "preparing", received: 25, size: 100 }),
			Response.json({ state: "ready" }),
		);
		const onProgress = jest.fn();

		expect(await waitForVideoStream(STATUS_URL, new AbortController().signal, onProgress)).toBe("ready");
		expect(onProgress).toHaveBeenCalledWith(25);
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it.each([
		["an expired ticket", new Response(null, { status: 410 }), "expired"],
		["a refused ticket", new Response(null, { status: 403 }), "denied"],
		["a failed preparation", Response.json({ state: "error", code: "too_large" }, { status: 502 }), "unavailable"],
		["a missing object", Response.json({ state: "error", code: "not_found" }, { status: 404 }), "unavailable"],
		["a failing git host", Response.json({ state: "error", code: "upstream" }, { status: 502 }), "download"],
		[
			"a git host without Range and no cache",
			Response.json({ state: "error", code: "range_unsupported" }, { status: 502 }),
			"download",
		],
	])("ends on %s", async (_, response, result) => {
		answering(response);
		expect(await waitForVideoStream(STATUS_URL, new AbortController().signal, jest.fn())).toBe(result);
	});

	it("stops asking once the player is gone", async () => {
		answering(Response.json({ state: "preparing", received: 0, size: 100 }));
		const controller = new AbortController();
		const waiting = waitForVideoStream(STATUS_URL, controller.signal, () => controller.abort());
		await expect(waiting).rejects.toBeDefined();
	});

	it("gives up on an object the server is still preparing after ten minutes of asking", async () => {
		jest.useFakeTimers();
		const fetchMock = jest.spyOn(global, "fetch").mockImplementation(async () => preparing());
		const waiting = waitForVideoStream(STATUS_URL, new AbortController().signal, jest.fn());

		await jest.advanceTimersByTimeAsync(9 * 60 * 1000);
		const askedInNineMinutes = fetchMock.mock.calls.length;
		await jest.advanceTimersByTimeAsync(60 * 1000 + 2000);

		expect(await waiting).toBe("unavailable");
		const asked = fetchMock.mock.calls.length;
		expect(asked).toBeGreaterThan(askedInNineMinutes);
		await jest.advanceTimersByTimeAsync(60 * 1000);
		expect(fetchMock).toHaveBeenCalledTimes(asked);
	});

	it("does not ask while the page is hidden, and asks again once it is shown", async () => {
		jest.useFakeTimers();
		const fetchMock = jest.spyOn(global, "fetch").mockImplementation(async () => preparing());
		const waiting = waitForVideoStream(STATUS_URL, new AbortController().signal, jest.fn());
		await jest.advanceTimersByTimeAsync(0);
		expect(fetchMock).toHaveBeenCalledTimes(1);

		showPage(false);
		await jest.advanceTimersByTimeAsync(60 * 1000);
		expect(fetchMock).toHaveBeenCalledTimes(1);

		fetchMock.mockResolvedValueOnce(Response.json({ state: "ready" }));
		showPage(true);

		expect(await waiting).toBe("ready");
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it("stops waiting for a hidden page once the player is gone", async () => {
		page.hidden = true;
		const fetchMock = jest.spyOn(global, "fetch");
		const removed = jest.spyOn(page, "removeEventListener");
		const controller = new AbortController();
		const waiting = waitForVideoStream(STATUS_URL, controller.signal, jest.fn());

		controller.abort();

		await expect(waiting).rejects.toBeDefined();
		expect(fetchMock).not.toHaveBeenCalled();
		expect(removed).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
	});
});
