import type Context from "@core/Context/Context";
import EnterpriseUser from "@ext/enterprise/EnterpriseUser";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";

/** Docportal keeps the GES source only for editors and admins; a reader sends the token of their own session. */
export const getGesUserToken = (ctx: Context, sourceDatas: SourceData[], gesUrl: string): string | undefined => {
	const sourceToken = getEnterpriseSourceData(sourceDatas, gesUrl)?.token;
	if (sourceToken) return sourceToken;
	return ctx.user instanceof EnterpriseUser ? ctx.user.token : undefined;
};
