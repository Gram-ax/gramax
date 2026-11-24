import { createEventEmitter, type Event, type EventListener } from "@core/Event/EventEmitter";

type Events = Event<"finish", { log: string[] }> & Event<"read", { log: string[] }>;

describe("EventEmitter", () => {
	test.each(["emit", "emitInOrder", "emitSync"] as const)(
		"%s calls the next listener when the current one unsubscribes itself",
		async (method) => {
			const events = createEventEmitter<Events>();
			const first = events.on("finish", ({ log }) => {
				events.off(first);
				log.push("first");
			});
			events.on("finish", ({ log }) => {
				log.push("second");
			});

			const log: string[] = [];
			await events[method]("finish", { log });
			await events[method]("finish", { log });

			expect(log).toEqual(["first", "second", "second"]);
		},
	);
});

describe("EventEmitter.emitInOrder", () => {
	test("starts a listener once the previous one has finished", async () => {
		const events = createEventEmitter<Events>();
		events.on("read", async ({ log }) => {
			await new Promise((resolve) => setTimeout(resolve, 10));
			log.push("first");
		});
		events.on("read", ({ log }) => {
			log.push("second");
		});

		const log: string[] = [];
		await events.emitInOrder("read", { log });

		expect(log).toEqual(["first", "second"]);
	});

	test("is not available to a listener", () => {
		const listener: EventListener<Events> = createEventEmitter<Events>();
		// @ts-expect-error whoever only listens cannot fire events
		expect(listener.emitInOrder).toBeDefined();
	});
});
