/** @jest-environment-options {"customExportConditions":["node","node-addons"]} */
import { gesEventsSocket, NOTIFICATION_ITEM_EVENT } from "@ext/enterprise/events/socket/GesEventsSocket";
import { useGesEventsSocketStore } from "@ext/enterprise/events/socket/gesEventsSocketStore";
import {
	POLL_INTERVAL,
	useNotificationSocket,
	useSummaryPolling,
} from "@ext/enterprise/notifications/center/components/NotificationCenter";
import { showNotificationPopup } from "@ext/enterprise/notifications/center/components/showNotificationPopup";
import type NotificationCenterClient from "@ext/enterprise/notifications/center/logic/NotificationCenterClient";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { Storage } from "../../../../services/core/Logic/db/providers/IDataProvider";
import type { SaveEventParams } from "../../../../services/core/Logic/Notifications/EmitEvent/storage/interface";
import { PostgresEmitEventStorage } from "../../../../services/core/Logic/Notifications/EmitEvent/storage/postgres";
import { PostgresGetHistoryStorage } from "../../../../services/core/Logic/Notifications/GetHistory/storage/postgres";
import type { HistoryTab } from "../../../../services/core/Logic/Notifications/GetHistory/types";
import { PostgresGetSummaryStorage } from "../../../../services/core/Logic/Notifications/GetSummary/storage/postgres";
import {
	openNotificationsTestDatabase,
	testDatabaseUrl,
} from "../../../../services/core/Logic/Notifications/testing/notificationsTestDatabase";

jest.mock("@ext/enterprise/notifications/center/components/showNotificationPopup", () => ({
	showNotificationPopup: jest.fn(),
}));
jest.mock("@ext/enterprise/events/socket/useGesSocketCredentials", () => ({
	useGesSocketCredentials: () => ({ gesUrl: "https://ges.test", userEmail: "reader@example.org", token: "test" }),
}));

const userMail = "reader@example.org";
const access = { userMail, readable: { all: ["A", "B"], branches: {} } };

function publication(resourceId: string): SaveEventParams {
	return {
		event: {
			type: "article.changed",
			resourceId,
			objects: [{ kind: "article", id: "fees.md", path: "fees.md", title: resourceId }],
		},
		category: "content",
		skipped: [],
		notifications: [
			{ mail: userMail, requirement: "read", reason: "article_subscription", moreReasons: [], dedupKey: null },
		],
	};
}

async function addLegacyCard(tx: ReturnType<Storage["query"]>, catalog: string) {
	const event = await tx
		.insertInto("notification_events")
		.values({
			type: "article.changed",
			category: "content",
			resource_id: catalog,
			branch: "main",
			objects: JSON.stringify([{ kind: "article", id: "fees.md", path: "fees.md", title: catalog }]),
		})
		.returning("id")
		.executeTakeFirstOrThrow();
	await tx.updateTable("notification_events").set({ delivery_revision: null }).where("id", "=", event.id).execute();
	const card = await tx
		.insertInto("notifications")
		.values({
			event_id: event.id,
			resource_id: catalog,
			user_mail: userMail,
			requirement: "read",
			reason: "article_subscription",
		})
		.returning("id")
		.executeTakeFirstOrThrow();
	return Number(card.id);
}

(testDatabaseUrl ? describe : describe.skip)("open notification center with concurrent GES publications", () => {
	test.each(["poll first", "socket first", "client open during upgrade"])(
		"receives a lower ID committed later once (%s)",
		async (order) => {
			const db = await openNotificationsTestDatabase();
			const replica = await db.openReplica();
			// Existing unread card without delivery_revision stays visible without generating a popup.
			const legacy = await addLegacyCard(db.storage.query(), "A");
			const first = new PostgresEmitEventStorage(db.storage);
			const second = new PostgresEmitEventStorage(replica);
			const allocated = Promise.withResolvers<number>();
			const release = Promise.withResolvers<void>();
			let pending: ReturnType<typeof first.savePublication>;

			const history = new PostgresGetHistoryStorage(db.storage);
			const summary = new PostgresGetSummaryStorage(db.storage);
			const page = jest.fn((tab: HistoryTab, cursor?: string) =>
				history.execute({ ...access, tab, limit: 30, cursor }),
			);
			const client = {
				summary: jest.fn(() => summary.execute(access)),
				history: page,
			};
			if (order === "client open during upgrade") {
				// A tab served by the previous GES has already recorded the last notification ID.
				const oldSummary = await summary.execute(access);
				delete oldSummary.latestDeliveryRevision;
				client.summary.mockResolvedValueOnce(oldSummary);
			}
			const store = useNotificationCenterStore.getState;
			jest.clearAllMocks();
			useNotificationCenterStore.setState(useNotificationCenterStore.getInitialState());
			store().setClient(client as unknown as NotificationCenterClient);
			const open = { current: jest.fn() };
			const timers = jest.spyOn(global, "setInterval");
			const connect = jest.spyOn(useGesEventsSocketStore.getState(), "connect").mockImplementation(() => {});
			const listeners = jest.spyOn(gesEventsSocket, "on");
			const { unmount } = renderHook(() => {
				useSummaryPolling(true, open);
				useNotificationSocket(true, open);
			});
			const popupIds = () => jest.mocked(showNotificationPopup).mock.calls.map(([item]) => item.id);
			try {
				store().openPanel(document.body);
				await waitFor(() => {
					expect(store().summary?.unread).toBe(1);
					expect(store().items.map((item) => item.id)).toEqual([legacy]);
					expect(store().status).toBe("idle");
				});
				const poll = timers.mock.calls.find(([, interval]) => interval === POLL_INTERVAL)[0] as () => void;
				const socket = listeners.mock.calls.find(([name]) => name === NOTIFICATION_ITEM_EVENT)[1];

				expect(popupIds()).toEqual([]);
				const a = publication("A");
				const noSubscribers = { ...publication("A"), notifications: [] };
				pending = first.savePublication([a.event, noSubscribers.event], async (event, tx) => {
					if (event === a.event) return a;
					// Hold the real publication transaction after its first event has created a card.
					const row = await tx
						.selectFrom("notifications")
						.select("id")
						.orderBy("id", "desc")
						.executeTakeFirstOrThrow();
					allocated.resolve(Number(row.id));
					await release.promise;
					return noSubscribers;
				});
				const older = await Promise.race([
					allocated.promise,
					pending.then(() => {
						throw new Error("First publication produced no card");
					}),
				]);
				const {
					created: [ahead],
				} = await second.save(publication("B"));
				const newer = ahead.id;
				expect(older).toBeLessThan(newer);
				act(poll);
				await waitFor(() => expect(popupIds()).toEqual([newer]));
				expect(store().items.map((item) => item.id)).toEqual([newer, legacy]);

				release.resolve();
				const [firstEvent] = await pending;
				// This is the exact DTO handed to the socket sender after the transaction commits.
				const delayed = firstEvent.created[0].item;
				expect(delayed.id).toBe(older);
				expect(delayed.deliveryRevision).toBeGreaterThan(ahead.item.deliveryRevision);
				expect((await page("all")).items.find((item) => item.id === older)?.deliveryRevision).toBe(
					delayed.deliveryRevision,
				);
				if (order === "socket first") act(() => socket(delayed));
				act(poll);
				await waitFor(() => {
					expect(store().summary.unread).toBe(3);
					expect(popupIds()).toEqual([newer, older]);
					expect(store().items.map((item) => item.id)).toEqual([newer, older, legacy]);
				});
				// A delayed (or repeated) socket message can still arrive after polling found the row.
				await act(async () => {
					socket(delayed);
					await client.summary.mock.results.at(-1).value;
				});
				await act(async () => {
					poll();
					await client.summary.mock.results.at(-1).value;
					await Promise.all(page.mock.results.map((result) => result.value));
				});
				expect(popupIds()).toEqual([newer, older]);
				expect(store().items.map((item) => item.id)).toEqual([newer, older, legacy]);
			} finally {
				unmount();
				listeners.mockRestore();
				connect.mockRestore();
				timers.mockRestore();
				release.resolve();
				await pending;
				await db.drop();
			}
		},
	);
});
