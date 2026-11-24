import { apiUtils } from "@core/Api/apiUtils";
import { getBasePath } from "../../../client/logic/basePath";
import { toSafeFrom } from "../../logic/safeFrom";
import type ServerContext from "../../types/ServerContext";

const login = async (serverContext: ServerContext) => {
	const { path, req, res, app } = serverContext;
	if (path.pathname !== "/api/auth/login") return;

	const gesUrl = app.em.getConfig().gesUrl;
	if (!gesUrl) return await app.amp.current().login(req, res);

	// `EnterpriseAuth` prefixes BASE_PATH, which has its slash already here, with one more, and sends `from` unencoded.
	const basePath = getBasePath();
	const redirect = encodeURIComponent(`${apiUtils.getDomain(req)}${basePath}/api/auth/assert`);
	const from = encodeURIComponent(toSafeFrom(req.query.from, basePath));
	res.redirect(`${gesUrl}/sso/login?from=${from}&redirect=${redirect}`);
};

export default login;
