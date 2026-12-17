import type Path from "@core/FileProvider/Path/Path";
import ResourceManager from "@core/Resource/ResourceManager";

export type TreeLinkTarget = { href: string; path?: string; file: boolean };

class LinkResourceManager extends ResourceManager {
	private _linkResources?: { resource: Path; hash?: string }[] = [];
	private readonly _treeTargets = new Map<string, TreeLinkTarget>();
	private _crossCatalogLink = false;

	override set(path: Path, hash?: string) {
		if (hash) this._setHash(path, hash);
		super.set(path);
	}

	/** Whether a link was resolved against the articles there are: its target may change with them, its text not. */
	get resolvedByTree(): boolean {
		return this._crossCatalogLink || this._treeTargets.size > 0;
	}

	get treeTargets(): TreeLinkTarget[] | undefined {
		return this._crossCatalogLink ? undefined : [...this._treeTargets.values()];
	}

	markResolvedByTree(href: string, target: Path | null, isFile: boolean, local: boolean): void {
		if (local) this._treeTargets.set(href, { href, path: target?.value, file: Boolean(isFile) });
		else this._crossCatalogLink = true;
	}

	public get linkResources() {
		return this._linkResources;
	}

	protected _setHash(resource: Path, hash?: string) {
		const result = this.linkResources.some(({ resource: itemResource, hash: itemHash }) => {
			return itemResource.value === resource.value && hash === itemHash;
		});

		if (!result) this._linkResources.push({ resource, hash });
	}
}

export default LinkResourceManager;
