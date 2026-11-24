import { createEventEmitter, type Event, type EventEmitter, type EventListener } from "@core/Event/EventEmitter";

type Events = Event<"finish", { log: string[] }> & Event<"read", { log: string[] }>;

// tsc checks that whoever only listens cannot fire events
type FiringMethod = Exclude<keyof EventEmitter<Events>, keyof EventListener<Events>>;

describe("EventEmitter", () => {
	test.each(["emit", "emitInOrder", "emitSync"] as const satisfies readonly FiringMethod[])(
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
});
