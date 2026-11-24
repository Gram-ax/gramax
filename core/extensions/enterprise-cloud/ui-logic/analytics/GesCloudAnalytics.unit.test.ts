import GesCloudOrgSettingsPage from "@ext/enterprise-cloud/types/GesCloudOrgSettingsPage";
import {
	ANALYTICS_FLUSH_DELAY_MS,
	ANALYTICS_MAX_BATCH_SIZE,
	GesCloudAnalytics,
	type GesCloudAnalyticsEvent,
} from "./GesCloudAnalytics";

const NOW = Date.UTC(2026, 9, 21, 12, 0, 0);
const OPENED: GesCloudAnalyticsEvent = { name: "catalog_opened", props: { catalog: "docs" } };

describe("GesCloudAnalytics", () => {
	let send: jest.Mock<Promise<void>>;
	let analytics: GesCloudAnalytics;

	beforeEach(() => {
		jest.useFakeTimers({ now: NOW });
		send = jest.fn().mockResolvedValue(undefined);
		analytics = new GesCloudAnalytics(send);
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it("sends queued events in one batch after the flush delay", () => {
		analytics.track(OPENED);
		jest.advanceTimersByTime(1_000);
		analytics.track({ name: "org_settings_tab_opened", props: { tab: GesCloudOrgSettingsPage.MEMBERS } });

		jest.advanceTimersByTime(ANALYTICS_FLUSH_DELAY_MS - 1_001);
		expect(send).not.toHaveBeenCalled();

		jest.advanceTimersByTime(1);
		expect(send).toHaveBeenCalledTimes(1);
		expect(send).toHaveBeenCalledWith([
			{ ...OPENED, occurredAt: NOW },
			{ name: "org_settings_tab_opened", props: { tab: "members" }, occurredAt: NOW + 1_000 },
		]);
	});

	it("sends right away once the batch is full", () => {
		for (let i = 0; i < ANALYTICS_MAX_BATCH_SIZE; i++) analytics.track(OPENED);

		expect(send).toHaveBeenCalledTimes(1);
		expect(send.mock.calls[0][0]).toHaveLength(ANALYTICS_MAX_BATCH_SIZE);

		jest.advanceTimersByTime(ANALYTICS_FLUSH_DELAY_MS);
		expect(send).toHaveBeenCalledTimes(1);
	});

	it("sends pending events on an explicit flush and does not resend them later", () => {
		analytics.track(OPENED);
		analytics.flush();
		jest.advanceTimersByTime(ANALYTICS_FLUSH_DELAY_MS);

		expect(send).toHaveBeenCalledTimes(1);
	});

	it("does not send an empty batch", () => {
		analytics.flush();
		jest.advanceTimersByTime(ANALYTICS_FLUSH_DELAY_MS);

		expect(send).not.toHaveBeenCalled();
	});

	it("drops a batch that failed to send and keeps tracking", async () => {
		send.mockRejectedValueOnce(new Error("offline"));

		analytics.track(OPENED);
		analytics.flush();
		await Promise.resolve();
		analytics.track(OPENED);
		analytics.flush();

		expect(send).toHaveBeenCalledTimes(2);
		expect(send.mock.calls[1][0]).toEqual([{ ...OPENED, occurredAt: NOW }]);
	});
});
