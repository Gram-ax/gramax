import { ModulithService } from "@ext/serach/modulith/ModulithService";

/**
 * The service as the web's recovery sees it, without an index behind it: the workspace `/mnt/docs` with catalogs `a`
 * and `b`, and whatever the test sets in `fields`, `updateIndex` and the checkpoints among them.
 */
export const fakeWebModulithService = (
	workspace: Record<string, unknown>,
	state: Record<string, unknown>,
	fields: Record<string, unknown>,
): ModulithService =>
	// biome-ignore-start lint/style/useNamingConvention: the service's private fields
	Object.assign(Object.create(ModulithService.prototype), {
		_options: { wm: { current: () => ({ path: () => "/mnt/docs", ...workspace }) } },
		_recoveredAt: new Map(),
		_recovering: new Map(),
		_treesCheckedAt: new Map(),
		_incompletePasses: new Set<string>(),
		_getOrCreateState: async () => ({ path: "/mnt/docs", ...state }),
		_indexedCatalogNames: () => ["a", "b"],
		...fields,
	}) as ModulithService;
// biome-ignore-end lint/style/useNamingConvention: the service's private fields
