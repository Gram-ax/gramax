import type FileProvider from "@core/FileProvider/model/FileProvider";
import ConfluenceCloudConverter from "@ext/confluence/core/cloud/logic/ConfluenceCloudConverter";
import type ConfluenceCloudSourceData from "@ext/confluence/core/cloud/model/ConfluenceCloudSourceData";
import type ConfluenceConverter from "@ext/confluence/core/model/ConfluenceConverter";
import type ConfluenceSourceData from "@ext/confluence/core/model/ConfluenceSourceData";
import ConfluenceServerConverter from "@ext/confluence/core/server/logic/ConfluenceServerConverter";
import type ConfluenceServerSourceData from "@ext/confluence/core/server/model/ConfluenceServerSourceData.schema";
import type SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";

type IncludeTypes<T> = T extends SourceType.confluenceCloud | SourceType.confluenceServer ? T : never;

type ConfluenceSourceType = IncludeTypes<SourceType>;

const makeConfluenceConvertor: Record<
	ConfluenceSourceType,
	(data: ConfluenceSourceData, fp: FileProvider, authServiceUrl?: string) => ConfluenceConverter
> = {
	"Confluence Cloud": (data, fp, authServiceUrl) =>
		new ConfluenceCloudConverter(data as ConfluenceCloudSourceData, fp, authServiceUrl),
	"Confluence self-hosted server": (data, fp) =>
		new ConfluenceServerConverter(data as ConfluenceServerSourceData, fp),
};

export default makeConfluenceConvertor;
