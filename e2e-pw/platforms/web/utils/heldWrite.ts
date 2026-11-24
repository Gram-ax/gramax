import { expect, type Page } from "@playwright/test";

type HeldWrite = { reached: boolean; release: () => void };
type PageWithHeldWrite = { wasm: Worker; heldWrite?: HeldWrite };

/**
 * Stops the next save of a large file at its second piece until `releaseHeldWrite`: a hundred megabytes are saved
 * before a click lands. The web editor hands such a file to its storage worker in `append_file` calls.
 */
export const holdLargeWrite = (page: Page) =>
	page.evaluate(() => {
		const scope = window as unknown as PageWithHeldWrite;
		const worker = scope.wasm;
		const post = worker.postMessage.bind(worker);
		const restore = () => delete (worker as Partial<Worker>).postMessage;
		const held: HeldWrite = { reached: false, release: restore };
		worker.postMessage = (message: { command?: string }) => {
			if (message.command !== "append_file" || held.reached) return post(message);
			held.reached = true;
			held.release = () => {
				restore();
				post(message);
			};
		};
		scope.heldWrite = held;
	});

export const expectWriteHeld = (page: Page) =>
	expect
		.poll(() => page.evaluate(() => (window as unknown as PageWithHeldWrite).heldWrite?.reached), {
			message: "the save of the large file stands at its second piece",
		})
		.toBe(true);

/** Lets the held save go on. A page outlives its test, so a save left held would stop every later one. */
export const releaseHeldWrite = (page: Page) =>
	page.evaluate(() => {
		const scope = window as unknown as PageWithHeldWrite;
		scope.heldWrite?.release();
		delete scope.heldWrite;
	});
