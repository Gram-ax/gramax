import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type { ApprovalSignature } from "@ext/git/core/GitMergeRequest/model/MergeRequest";
import type GitStorage from "@ext/git/core/GitStorage/GitStorage";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import t from "@ext/localization/locale/translate";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import isGitSourceType from "@ext/storage/logic/SourceDataProvider/logic/isGitSourceType";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import type Storage from "@ext/storage/logic/Storage";

const initReviewers = async (
	gesUrl: string,
	source: SourceData,
	storage: Storage,
	approvers: ApprovalSignature[],
	branch: string,
) => {
	if (!approvers.length) return;
	if (!isGitSourceType(source.sourceType) || !isGitSourceType(await storage.getType())) return;

	const gitSource = source as GitSourceData;
	if (!gesUrl) return;
	if (!gesUrl.includes(gitSource.domain)) {
		addEvent("reviewers-skip", Level.Important, { reason: "storage-not-managed-by-ges", domain: gitSource.domain });
		return;
	}

	const api = new EnterpriseApi(gesUrl);
	const gitStorage = storage as GitStorage;
	const resourceId = `${await gitStorage.getGroup()}/${await gitStorage.getName()}`;
	const { data: added, cause } = await api.addReviews(
		gitSource.token,
		resourceId,
		approvers.map((a) => a.email),
		branch,
	);
	if (!added) {
		// Runs on the server, where `t()` yields the server language: the title travels as a key.
		throw new DefaultError(t("enterprise.add-reviews.failed-to-add-message"), cause, {
			titleTemplate: { key: "enterprise.add-reviews.failed-to-add-title", values: {} },
		});
	}
};

export default initReviewers;
