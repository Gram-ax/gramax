import { initEnterpriseDocportalSource } from "@ext/enterprise/utils/initEnterpriseDocportalSource";
import type User from "@ext/security/logic/User/User";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import { getBasePath } from "../../../client/logic/basePath";
import { toSafeFrom } from "../../logic/safeFrom";
import type ServerContext from "../../types/ServerContext";

const assert = async (serverContext: ServerContext) => {
	const { path, req, res, app, commands } = serverContext;
	if (path.pathname !== "/api/auth/assert") return;

	// The provider redirects to `from` as it is, and GES hands it back unencoded.
	const from = toSafeFrom(req.query.from, getBasePath());
	req.query.from = from;

	const ctx = await app.contextFactory.fromNode({ req, res });
	let sourceSaved: Promise<void> | undefined;
	try {
		await app.amp.current().assert(req, res, ctx.cookie, async (user: User) => {
			await initEnterpriseDocportalSource(user, app.em.getConfig(), (data: SourceData) => {
				// The reader is signed in either way; a source that was not saved only costs them the editing shortcut.
				sourceSaved = commands.storage.sourceData.setSourceData.do({ ctx, ...data }).then(
					() => undefined,
					(error) => {
						app.logger.logError(error, true);
					},
				);
			});
		});
	} catch (error) {
		// GES did not answer or the sign-in broke on the way: the reader goes where they were going, signed in or not.
		app.logger.logError(error, true);
		res.redirect(from);
		return;
	}
	await sourceSaved;
};

export default assert;
