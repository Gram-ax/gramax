import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import {
	openPublishEntry,
	registerPublishEntryOpener,
	resetPublishEntryOpeners,
} from "@ext/git/core/GitPublish/logic/publishEntryOpeners";

const entry = (provider?: string) =>
	({ provider: provider && { id: "item", type: provider }, type: "item" }) as DiffFlattenTreeAnyItem;

afterEach(resetPublishEntryOpeners);

test("hands the entry to the owner that takes it", () => {
	const fragment = jest.fn(
		(item: DiffFlattenTreeAnyItem) => item.type === "item" && item.provider?.type === "fragment",
	);
	const note = jest.fn(() => false);
	registerPublishEntryOpener(note);
	registerPublishEntryOpener(fragment);

	expect(openPublishEntry(entry("fragment"))).toBe(true);
	expect(note).toHaveBeenCalled();
});

test("says so when nobody takes it, so the panel keeps its own way out", () => {
	registerPublishEntryOpener(() => false);

	expect(openPublishEntry(entry("inbox"))).toBe(false);
});

test("asks nobody twice once an owner has taken it", () => {
	const second = jest.fn(() => true);
	registerPublishEntryOpener(() => true);
	registerPublishEntryOpener(second);

	openPublishEntry(entry("template"));

	expect(second).not.toHaveBeenCalled();
});
