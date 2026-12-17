import type { CatalogsDbRequest, CatalogsDbResult } from "@core/CatalogsDb/CatalogsDb";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { logWarn } from "@ext/loggers/opentelemetry";
import type { ArticleStorageProvider } from "@ics/article-search/article/storage";
import {
	FsCommitableArticleStorageProvider,
	FsCommitableSimpleArticleStorage,
} from "@ics/article-search/article/storage/fs";
import type { IndexReader, IndexWriter } from "@ics/article-search/data/index";
import type { FsProvider } from "@ics/article-search/fs";
import {
	DefaultSearcher,
	DefaultSearchService,
	type DefaultSearchTokenizer,
	IndexChunkStore,
	type SearchTokenizer,
} from "@ics/article-search/search";
import { escapeFileName, NullLogger } from "@ics/article-search-utils";
import { TENANT_NAME } from "./consts";
import { createSearchTokenizer } from "./createSearchTokenizer";
import { INDEXED_ARTICLE_FIELDS, type SqliteArticlePayloads } from "./sqlite/SqliteArticlePayloads";

export type IndexFactoryResult<TChunkId, TArticleId> = {
	reader: IndexReader<TChunkId, TArticleId>;
	writer: IndexWriter;
	commit: () => Promise<void>;
	close: () => Promise<void>;
	/** For an index that outlives the search folder's deletion: closes it and removes its data. */
	destroy?: () => Promise<void>;
	/** For an index the platform may evict apart from the search folder. */
	isEmpty?: () => boolean;
	payloads?: SqliteArticlePayloads;
	catalogsDb?: (request: CatalogsDbRequest) => Promise<CatalogsDbResult>;
	invalidateSearchState?: () => void;
};

export type IndexFactory<TChunkId, TArticleId> = (
	tokenizer: SearchTokenizer,
) => Promise<IndexFactoryResult<TChunkId, TArticleId>>;

export interface CreateSearchServiceArgs<TChunkId, TArticleId, TFileProvider extends FileProvider> {
	articleStorageFileProvider: TFileProvider;
	fs: FsProvider;
	indexFactory: IndexFactory<TChunkId, TArticleId>;
}

export type CreateSearchServiceResult = {
	searchService: DefaultSearchService;
	commitUpdate?: () => Promise<void>;
	rollbackUpdate: () => Promise<void>;
	catalogsDb?: (request: CatalogsDbRequest) => Promise<CatalogsDbResult>;
	invalidateSearchState?: () => void;
	commit: () => Promise<void>;
	/** The items hash the index holds each article's chunks under; an index that keeps none tells none. */
	itemsHashes: (articleIds: string[]) => (string | undefined)[];
};

export const createSearchService = async <TChunkId, TArticleId, TFileProvider extends FileProvider>(
	args: CreateSearchServiceArgs<TChunkId, TArticleId, TFileProvider>,
): Promise<CreateSearchServiceResult> => {
	const { articleStorageFileProvider, fs, indexFactory } = args;
	const tokenizer = createSearchTokenizer();

	// `createIndex` may delete and recreate the target directory,
	// so it must be called before any code that relies on its contents
	const { storageProvider: articleStorageProvider, index } = await createIndex(
		articleStorageFileProvider,
		fs,
		indexFactory,
		tokenizer,
	);

	const logger = new NullLogger();
	const searchService = new DefaultSearchService({
		logger,
		searcher: new DefaultSearcher({
			reader: index.reader,
			tokenizer,
		}),
		store: new IndexChunkStore(index.payloads?.writer(index.writer) ?? index.writer),
		articleStorageProvider,
	});

	return {
		searchService,
		// An owner can disappear as soon as it acknowledges an update.
		commitUpdate: index.payloads ? () => index.commit() : undefined,
		rollbackUpdate: async () => {
			if (!index.payloads) return;
			index.payloads.rollback();
			await index.commit();
		},
		catalogsDb: index.catalogsDb,
		invalidateSearchState: index.invalidateSearchState,
		commit: async () => {
			await Promise.all([index.commit(), articleStorageProvider.commit?.()]);
		},
		itemsHashes: (articleIds) => index.reader.getItemsHashes?.(articleIds) ?? articleIds.map(() => undefined),
	};
};

async function createIndex<TChunkId, TArticleId>(
	fp: FileProvider,
	fs: FsProvider,
	indexFactory: IndexFactory<TChunkId, TArticleId>,
	tokenizer: DefaultSearchTokenizer,
): Promise<{
	storageProvider: ArticleStorageProvider & { commit?: () => Promise<void> };
	index: IndexFactoryResult<TChunkId, TArticleId>;
}> {
	const createStorage = () =>
		FsCommitableArticleStorageProvider.create({
			fsProvider: fs,
			storageFactory: (fs) =>
				FsCommitableSimpleArticleStorage.create({
					fsProvider: fs,
					indexedMetadataFields: INDEXED_ARTICLE_FIELDS,
				}),
		});
	const create = async (): Promise<{
		storageProvider: ArticleStorageProvider & { commit?: () => Promise<void> };
		index: IndexFactoryResult<TChunkId, TArticleId>;
	}> => {
		await fp.createRootPathIfNeed();
		const index = await indexFactory(tokenizer);
		try {
			if (!index.payloads) return { storageProvider: await createStorage(), index };
			const legacyExists = await fs.exists("info.json");
			if (!index.payloads.initialized) {
				const empty = index.isEmpty?.() === true;
				const legacy = !empty && legacyExists ? await (await createStorage()).tryGet(TENANT_NAME) : undefined;
				if (!legacy && !empty) throw new Error("Missing search metadata for a non-empty SQLite index");
				try {
					const info = legacy && new Set((await legacy.getInfo()).articles);
					const payloads = legacy
						? (await legacy.getPayloads()).payloads.filter(({ id }) => info.has(id))
						: [];
					index.invalidateSearchState?.();
					index.payloads.initialize(payloads);
				} catch (error) {
					// The old metadata keeps serving the index it was written with; the next start moves it again.
					logWarn("search-metadata-migration-failed", error);
					return { storageProvider: await createStorage(), index: { ...index, payloads: undefined } };
				}
			}
			if (legacyExists)
				await removeLegacyMetadata(fs).catch((error: unknown) => {
					logWarn("search-legacy-metadata-remove-failed", error);
				});
			return { storageProvider: index.payloads, index };
		} catch (error) {
			await (index.destroy ?? index.close)();
			throw error;
		}
	};

	const cleanup = async () => {
		await fp.delete(new Path("."));
	};

	try {
		const res = await create();
		if (res.index.payloads) return res;
		const missingStorage = await needReindex(res.storageProvider);
		if (res.index.catalogsDb && res.index.isEmpty?.()) {
			if (missingStorage) return res;
			// An empty search index may still hold valid navigation snapshots.
			await cleanup();
			return { ...res, storageProvider: await createStorage() };
		}
		if (missingStorage || res.index.isEmpty?.()) {
			await (res.index.destroy ?? res.index.close)();
			await cleanup();
			return await create();
		}

		return res;
	} catch (e) {
		logWarn("search-index-open-failed", e);
		await cleanup();
		return await create();
	}
}

async function needReindex(storageProvider: ArticleStorageProvider): Promise<boolean> {
	const tenant = await storageProvider.tryGet(TENANT_NAME);
	return tenant === undefined;
}

async function removeLegacyMetadata(fs: FsProvider): Promise<void> {
	const legacy = await fs.getProvider(escapeFileName(TENANT_NAME));
	if (await legacy.exists("payloads.json")) await legacy.removeFile("payloads.json");
	if (await legacy.exists("info.json")) await legacy.removeFile("info.json");
	await fs.removeFile("info.json");
}
