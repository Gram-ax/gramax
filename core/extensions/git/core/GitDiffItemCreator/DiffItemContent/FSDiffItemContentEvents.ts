import type { UnsubscribeToken } from "@core/Event/EventEmitter";
import type { EventHandlerCollection } from "@core/Event/EventHandlerProvider";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import DiffItemContent from "@ext/git/core/GitDiffItemCreator/DiffItemContent/DiffItemContent";

export default class FSDiffItemContentEvents implements EventHandlerCollection {
	// An emitter holds a listener only while its token is reachable, and any later subscription drops the dead ones.
	private _unsubribeTokens: UnsubscribeToken[] = [];
	private _catalogTokens = new WeakMap<Catalog, UnsubscribeToken>();

	constructor(private _fs: FileStructure) {}

	mount(): void {
		this._unsubribeTokens.push(
			this._fs.events.on("catalog-read", ({ catalog }) => {
				const token = catalog.events.on("repository-set", ({ catalog }) => {
					if (catalog.repo.diffItemContent) return;
					catalog.repo.diffItemContent = new DiffItemContent(catalog, this._fs);
				});
				this._catalogTokens.set(catalog, token);
			}),
		);
	}
}
