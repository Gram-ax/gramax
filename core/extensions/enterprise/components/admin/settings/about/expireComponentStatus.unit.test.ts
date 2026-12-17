import type { SystemStatus } from "@ext/enterprise/types/SystemStatus";
import { expireComponentStatus } from "./expireComponentStatus";

const now = Date.parse("2026-11-18T10:00:00Z");
const snapshot: SystemStatus = {
	status: "healthy",
	staleAfterMs: 15 * 60_000,
	warnings: [],
	components: [
		{ id: "ai", status: "healthy", checkedAt: new Date(now).toISOString() },
		{ id: "renderer", status: "disabled" },
	],
};

test("expires a displayed success without issuing a new health request or changing its check time", () => {
	const expired = expireComponentStatus(snapshot, now + 16 * 60_000);
	expect(expired).toMatchObject({
		status: "degraded",
		components: [
			{ id: "ai", status: "stale", checkedAt: snapshot.components[0].checkedAt },
			{ id: "renderer", status: "disabled" },
		],
	});
	expect(snapshot.components[0].status).toBe("healthy");
});

test("keeps a current snapshot and server-reported failures", () => {
	expect(expireComponentStatus(snapshot, now + 60_000)).toBe(snapshot);
	expect(expireComponentStatus({ ...snapshot, status: "unhealthy" }, now + 16 * 60_000).status).toBe("unhealthy");
});
