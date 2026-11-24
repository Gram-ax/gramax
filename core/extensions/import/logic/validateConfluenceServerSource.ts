import ConfluenceServerAPI from "@ext/confluence/core/api/ConfluenceServerAPI";
import { normalizeConfluenceServerUrl } from "@ext/confluence/core/server/logic/confluenceServerUrl";
import type ConfluenceServerSourceData from "@ext/confluence/core/server/model/ConfluenceServerSourceData.schema";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";

const validateConfluenceServerSource = async ({
	url,
	token,
}: {
	url: string;
	token: string;
}): Promise<ConfluenceServerSourceData> => {
	const data: ConfluenceServerSourceData = {
		domain: normalizeConfluenceServerUrl(url),
		token,
		sourceType: SourceType.confluenceServer,
		userName: "",
		userEmail: "",
	};
	const user = await new ConfluenceServerAPI(data).checkConnection();
	return { ...data, userName: user.name, userEmail: user.email };
};

export default validateConfluenceServerSource;
