import { expect, type Page } from "@playwright/test";

type SaveCommand = { do: (...args: unknown[]) => Promise<unknown> };
type WatchedSaves = { reached: boolean; release: () => void; restore: () => void; outcomes: Promise<string>[] };
type PageWithSaves = { commands: { article: { resource: { set: SaveCommand } } }; resourceSaves?: WatchedSaves };

/**
 * Records how each save of an article's file ends — "saved", or the name of the error it failed with — so a save
 * that should have been aborted cannot hide behind the file it deletes once it finds its block gone. With `hold`, every save waits until
 * `releaseResourceSaves` before the command starts, ahead of the article lock it takes for the write.
 */
export const watchResourceSaves = (page: Page, { hold }: { hold: boolean }) =>
	page.evaluate((hold) => {
		const scope = window as unknown as PageWithSaves;
		const command = scope.commands.article.resource.set;
		const save = command.do;
		let release: () => void;
		const released = hold ? new Promise<void>((resolve) => (release = resolve)) : Promise.resolve();
		const watched: WatchedSaves = {
			reached: false,
			release: () => release?.(),
			restore: () => {
				command.do = save;
			},
			outcomes: [],
		};
		command.do = (...args) => {
			watched.reached = true;
			const done = released.then(() => save.apply(command, args));
			watched.outcomes.push(
				done.then(
					() => "saved",
					(error: { name?: string }) => error?.name ?? String(error),
				),
			);
			return done;
		};
		scope.resourceSaves = watched;
	}, hold);

export const expectResourceSaveHeld = (page: Page) =>
	expect
		.poll(() => page.evaluate(() => (window as unknown as PageWithSaves).resourceSaves?.reached), {
			message: "a save of the article's file waits to start",
		})
		.toBe(true);

/** Lets the held saves go on, stops watching and answers how each watched save ended, once all have. */
export const releaseResourceSaves = (page: Page) =>
	page.evaluate(async () => {
		const scope = window as unknown as PageWithSaves;
		const watched = scope.resourceSaves;
		if (!watched) return [];
		delete scope.resourceSaves;
		watched.release();
		watched.restore();
		return Promise.all(watched.outcomes);
	});
