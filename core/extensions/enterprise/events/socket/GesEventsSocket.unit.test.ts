import {
	ALL_INVALIDATION_SCOPES,
	GesEventsSocket,
	INVALIDATE_EVENT,
	NOTIFICATION_ITEM_EVENT,
	NOTIFICATION_REMINDER_EVENT,
} from "./GesEventsSocket";

class TestService extends GesEventsSocket {
	receive(data: { type: string; [key: string]: unknown }) {
		this._handleMessage(data as Parameters<GesEventsSocket["_handleMessage"]>[0]);
	}
}

const setup = () => {
	const service = new TestService();
	const onInvalidate = jest.fn();
	service.on(INVALIDATE_EVENT, onInvalidate);
	return { service, onInvalidate };
};

describe("GesEventsSocket notifications", () => {
	it("delivers a reminder for an existing notification separately from new items", () => {
		const service = new TestService();
		const onItem = jest.fn();
		const onReminder = jest.fn();
		const notification = { id: 9 };
		service.on(NOTIFICATION_ITEM_EVENT, onItem);
		service.on(NOTIFICATION_REMINDER_EVENT, onReminder);

		service.receive({ type: "notification", notification });
		service.receive({ type: "notification", notification, reminder: true });

		expect(onItem).toHaveBeenCalledTimes(1);
		expect(onItem).toHaveBeenCalledWith(notification);
		expect(onReminder).toHaveBeenCalledTimes(1);
		expect(onReminder).toHaveBeenCalledWith(notification);
	});
});

describe("GesEventsSocket invalidation", () => {
	it("takes the first connection's version as known, without invalidating", () => {
		const { service, onInvalidate } = setup();
		service.receive({ type: "connectionEstablished", version: "a" });
		expect(onInvalidate).not.toHaveBeenCalled();
	});

	it("passes on the scopes GES names", () => {
		const { service, onInvalidate } = setup();
		service.receive({ type: "connectionEstablished", version: "a" });
		service.receive({ type: "invalidate", scopes: ["permissions"], version: "b" });
		expect(onInvalidate).toHaveBeenCalledWith(["permissions"]);
	});

	it("invalidates everything when a reconnection finds another version", () => {
		const { service, onInvalidate } = setup();
		service.receive({ type: "connectionEstablished", version: "a" });
		service.receive({ type: "connectionEstablished", version: "c" });
		expect(onInvalidate).toHaveBeenCalledWith(ALL_INVALIDATION_SCOPES);
	});

	it("does nothing when a reconnection finds the same version", () => {
		const { service, onInvalidate } = setup();
		service.receive({ type: "connectionEstablished", version: "a" });
		service.receive({ type: "connectionEstablished", version: "a" });
		expect(onInvalidate).not.toHaveBeenCalled();
	});

	it("passes on the scopes of an invalidation that carries no version", () => {
		const { service, onInvalidate } = setup();
		service.receive({ type: "connectionEstablished" });
		service.receive({ type: "invalidate", scopes: ["catalogs"] });
		expect(onInvalidate).toHaveBeenCalledWith(["catalogs"]);
	});

	it("does not take a connection without a version for a change", () => {
		const { service, onInvalidate } = setup();
		service.receive({ type: "connectionEstablished", version: "a" });
		service.receive({ type: "connectionEstablished" });
		service.receive({ type: "connectionEstablished", version: "a" });
		expect(onInvalidate).not.toHaveBeenCalled();
	});
});
