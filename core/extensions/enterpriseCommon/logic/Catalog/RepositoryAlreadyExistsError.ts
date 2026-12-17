import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";

export default class RepositoryAlreadyExistsError extends DefaultError {
	constructor(cause: Error) {
		super(t("enterprise.init-repo.already-exists"), cause, {
			titleTemplate: { key: "enterprise.init-repo.already-exists-title", values: {} },
		});
	}
}
