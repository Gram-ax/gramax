import type { ModulithService, SearchBatchArgs } from "@ext/serach/modulith/ModulithService";
import type Searcher from "@ext/serach/Searcher";
import type {
	MaterialUsageEvent,
	MaterialUsageQuery,
	ProgressArgs,
	SearchArgs,
	SearcherProgressGenerator,
	SearchResult,
	UpdateIndexArgs,
} from "@ext/serach/Searcher";

export class ModulithSearcher implements Searcher {
	constructor(private readonly _service: ModulithService) {}

	withMeasurement<T>(work: (service: ModulithService) => Promise<T>): Promise<T> {
		return work(this._service);
	}

	progress(args: ProgressArgs): SearcherProgressGenerator {
		return this._service.progress(args);
	}

	async updateIndex({ force, catalogName }: UpdateIndexArgs): Promise<void> {
		return await this._service.updateIndex({ force, catalogName });
	}

	indexVersion(): Promise<number> {
		return this._service.indexVersion();
	}

	materialUsages(query: MaterialUsageQuery): AsyncGenerator<MaterialUsageEvent, void, void> {
		return this._service.materialUsages(query);
	}

	async search({
		query,
		articleRefPaths,
		propertyFilter,
		resourceFilter,
		articlesLanguage,
		catalogNames,
		catalogViews,
	}: SearchArgs): Promise<SearchResult[]> {
		return (
			await this._searchImpl({
				items: [
					{
						query,
						articleRefPaths,
						catalogNames,
						catalogViews,
						propertyFilter,
						resourceFilter,
						articlesLanguage,
					},
				],
			})
		)[0];
	}

	private async _searchImpl(args: SearchBatchArgs): Promise<SearchResult[][]> {
		const dbResults = await this._service.searchBatch(args);
		return dbResults.map((dbResult) => {
			return dbResult.map<SearchResult>((x) => {
				if (x.type === "catalog") {
					return {
						type: "catalog",
						name: x.catalogName,
						title: x.title,
						url: x.url,
					};
				}

				return {
					type: "article",
					refPath: x.refPath,
					isRecommended: x.isRecommended,
					catalog: x.catalog,
					title: x.title,
					items: x.items,
					url: x.url,
					breadcrumbs: x.breadcrumbs,
					properties: x.properties,
				};
			});
		});
	}
}
