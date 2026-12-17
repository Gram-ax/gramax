import type ConfluenceSourceData from "@ext/confluence/core/model/ConfluenceSourceData";
import type { StaticSiteCopySourceData } from "@ext/enterprise-cloud/types/StaticSiteCopy";
import type NotionSourceData from "@ext/notion/model/NotionSourceData";
import type SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import parseStorageUrl from "../../../../logic/utils/parseStorageUrl";
import type ShareData from "../../../catalog/actions/share/model/ShareData";
import type GitShareData from "../../../git/core/model/GitShareData";
import type GitSourceData from "../../../git/core/model/GitSourceData.schema";
import type SourceData from "../SourceDataProvider/model/SourceData";

const STORAGE_GET_NAME: { [type in SourceType]: (data: SourceData | ShareData) => string } = {
	Git: (data) => parseStorageUrl(`${(data as GitSourceData | GitShareData).domain}`).domain,

	GitLab: (data) => `${(data as GitSourceData | GitShareData).domain}`,
	GitHub: (data) => `${(data as GitSourceData | GitShareData).domain}`,
	GitVerse: (data) => `${(data as GitSourceData | GitShareData).domain}`,
	Gitea: (data) => `${(data as GitSourceData | GitShareData).domain}`,

	"Confluence self-hosted server": (data) => parseStorageUrl(`${(data as ConfluenceSourceData).domain}`).domain,
	"Confluence Cloud": (data) => parseStorageUrl(`${(data as ConfluenceSourceData).domain}`).domain,

	Notion: (data) => `${(data as NotionSourceData).workspaceName}`,

	"GES Cloud site": (data) => parseStorageUrl(`${(data as StaticSiteCopySourceData).gesCloudUrl}`).domain,
};

const getStorageNameByData = (data: SourceData | ShareData): string => {
	if (!data) return "";
	return STORAGE_GET_NAME[data.sourceType](data);
};

export default getStorageNameByData;
