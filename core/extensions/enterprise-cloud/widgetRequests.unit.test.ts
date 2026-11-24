/** @jest-environment node */
import { widgetRequest } from "./widgetRequests";

const pending = () => new Promise<never>(() => {});

describe("widgetRequest", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	it("ends a load at its deadline even when the transport ignores cancellation", async () => {
		let requestSignal: AbortSignal;
		const load = widgetRequest((signal) => {
			requestSignal = signal;
			return pending();
		});
		const settled = Promise.allSettled([load]);
		await jest.advanceTimersByTimeAsync(15001);
		expect((await settled)[0].status).toBe("rejected");
		expect(requestSignal.aborted).toBe(true);
		expect(await widgetRequest(async () => "recovered")).toBe("recovered");
	});

	it("starts a queued load when a slot frees and gives it a deadline of its own", async () => {
		const read = jest.fn().mockImplementation(pending);
		const settled = Promise.allSettled(Array.from({ length: 8 }, () => widgetRequest(read)));
		await Promise.resolve();
		expect(read).toHaveBeenCalledTimes(6);
		await jest.advanceTimersByTimeAsync(15001);
		expect(read).toHaveBeenCalledTimes(8);
		await jest.advanceTimersByTimeAsync(15001);
		expect((await settled).every((result) => result.status === "rejected")).toBe(true);
	});

	it("drops a queued load its caller abandoned without starting it", async () => {
		const busy = Promise.allSettled(Array.from({ length: 6 }, () => widgetRequest(pending)));
		const controller = new AbortController();
		const read = jest.fn();
		const queued = widgetRequest(read, controller.signal);
		controller.abort();
		await expect(queued).rejects.toThrow("Widget load aborted");
		await jest.advanceTimersByTimeAsync(15001);
		await busy;
		expect(read).not.toHaveBeenCalled();
	});
});
