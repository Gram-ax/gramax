import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import type SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import type StorageData from "@ext/storage/models/StorageData";

/** A published site that can be copied into a new local catalog. */
export interface StaticSiteCopy {
	catalogName: string;
	/** The section or the article the site shows, which becomes the root of the copy; `""` for the whole catalog. */
	scopePath: string;
	url: string;
	title: string;
}

export interface StaticSiteCopySourceData extends SourceData {
	sourceType: SourceType.gesCloudSite;
	gesCloudUrl: string;
	siteId: string;
	scopePath: string;
}

export interface StaticSiteCopyStorageData extends StorageData {
	source: StaticSiteCopySourceData;
}
