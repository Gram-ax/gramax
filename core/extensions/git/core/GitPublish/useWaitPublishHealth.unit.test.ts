import { RequestStatus } from "@core-ui/hooks/useApi";
import { renderHook } from "@testing-library/react";
import { useWaitPublishHealth } from "./useWaitPublishHealth";

const flushPromises = async () => {
	for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe("useWaitPublishHealth", () => {
	const render = (status: RequestStatus) =>
		renderHook(({ status }) => useWaitPublishHealth(status), { initialProps: { status } });

	const isSettled = async (wait: Promise<void>) => {
		let settled = false;
		void wait.then(() => {
			settled = true;
		});
		await flushPromises();
		return settled;
	};

	it("resolves immediately when the healthcheck has settled", async () => {
		const { result } = render(RequestStatus.Ready);
		expect(await isSettled(result.current())).toBe(true);
	});

	it("resolves immediately when the healthcheck request was cancelled back to Init", async () => {
		const { result } = render(RequestStatus.Init);
		expect(await isSettled(result.current())).toBe(true);
	});

	it("waits for a pending healthcheck however long it runs", async () => {
		const { result, rerender } = render(RequestStatus.Loading);
		const wait = result.current();

		expect(await isSettled(wait)).toBe(false);

		rerender({ status: RequestStatus.Ready });
		expect(await isSettled(wait)).toBe(true);
	});

	it("resolves when the healthcheck failed", async () => {
		const { result, rerender } = render(RequestStatus.Loading);
		const wait = result.current();

		rerender({ status: RequestStatus.Error });
		expect(await isSettled(wait)).toBe(true);
	});
});
