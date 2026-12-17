import { EnterpriseErrorCode } from "@ext/enterprise/errors/getEnterpriseErrors";
import type DefaultError from "@ext/errorHandlers/logic/DefaultError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import { MergeRequestErrorCode } from "@ext/git/core/GitMergeRequest/errors/types";
import t from "@ext/localization/locale/translate";
import { pdfSaveFailed } from "@ext/print/errors/PdfSaveFailed";
import { StorageError } from "@ext/storage/components/getStorageErrors";
import WorkspaceAccessDenied from "@ext/workspace/error/WorkspaceAccessDenied";
import { CATALOG_NAME, makeCause, makeError, makeHttpCause, makeLibGit2Cause } from "@sb/harness";

export interface ErrorSample {
	/** Select key: "module / short name". */
	id: string;
	/** Throw site as `file:line`. */
	source: string;
	/** The user action that surfaces the error, in one sentence. */
	when: string;
	/** Message assembled at the throw site, not by the dialog: one string feeds dialog, log and api. */
	backendFormatted?: boolean;
	build: () => DefaultError;
}

/** Matches the open catalog in `DialogShell`: repair buttons appear only when the two agree. */
const REPO = `/${CATALOG_NAME}`;
const REMOTE = "https://gitlab.example.com/dr/gramax.git";

/** As the app prints it: `rustcall` passes failed-call args through `redactCreds`. */
const REDACTED_CREDS = {
	authorName: "<redacted>",
	authorEmail: "<redacted>",
	accessToken: "<redacted>",
	username: "git",
	protocol: "https",
};

const heading = (key: string) => ({ titleTemplate: { key, values: {} } });

const WORKSPACE = "/Users/user/Gramax";

const GES = "https://ges.example.com";
const GES_CLOUD = "https://cloud.gram.ax";

/**
 * Rebuilds what throw sites throw instead of importing them, which would pull their layer into the bundle.
 * Entries build lazily so `t()` follows the toolbar language.
 */
export const errorCatalog: ErrorSample[] = [
	// ── git ──────────────────────────────────────────────────────────────────────────────
	{
		id: "git / связь с хранилищем недописана",
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:461",
		when: "Публикация: адрес хранилища у каталога есть, а правила, по которому ветка в нём находится, нет — libgit2 не может определить remote для `refs/remotes/origin/test`. Окно предлагает подключить хранилище заново: `storage/init` перезапишет remote целиком.",
		build: () =>
			new GitError(
				GitErrorCode.NotFoundError,
				makeLibGit2Cause({
					command: "push",
					subset: 1,
					class: 4,
					code: 1,
					message: "could not determine remote for 'refs/remotes/origin/test'; class=Reference (4)",
					args: { repoPath: REPO, creds: REDACTED_CREDS },
				}),
				{ repositoryPath: REPO, remoteUrl: REMOTE },
				"push",
			),
	},
	{
		id: "git / ветка не найдена",
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:194",
		when: "Переход на ветку по имени, которого в репозитории нет.",
		build: () =>
			new GitError(
				GitErrorCode.NotFoundError,
				makeLibGit2Cause({
					command: "branch_info",
					subset: 1,
					class: 4,
					code: 3,
					message: "cannot locate local branch 'jul-20261231231231'",
					args: { repoPath: REPO, name: "jul-20261231231231" },
				}),
				{ repositoryPath: REPO, what: "jul-20261231231231" },
				"branch",
			),
	},
	{
		id: "git / репозиторий сломан",
		// Classified while parsing the libgit2 reply in rustcall; `GitCommands` never throws this code.
		source: "core/extensions/git/core/GitCommands/errors/LibGit2Error.ts:43",
		when: "Любое изменение файлов в каталоге, поверх которого остался `.git/index.lock` от прерванной операции.",
		build: () =>
			new GitError(
				GitErrorCode.HealthcheckFailed,
				makeLibGit2Cause({
					command: "git_add",
					subset: 1,
					class: 10,
					code: 14,
					message: "failed to lock file '.git/index.lock' for writing",
					args: { path: REPO, patterns: ["docs/onboarding.md"] },
				}),
				{ repositoryPath: REPO },
			),
	},
	{
		id: "git / нет прав на публикацию",
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:461",
		when: "Публикация в хранилище, к которому у токена нет доступа на запись.",
		build: () =>
			new GitError(
				GitErrorCode.NotAuthorizedError,
				makeLibGit2Cause({
					command: "push",
					subset: 1,
					class: 34,
					code: 401,
					message: "unexpected http status code: 401",
					args: { repoPath: REPO, creds: REDACTED_CREDS },
				}),
				{ repositoryPath: REPO, remoteUrl: REMOTE },
				"push",
			),
	},
	{
		id: "git / несохранённые изменения мешают переключиться",
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:295",
		when: "Переход на другую ветку, когда в текущей есть незакоммиченные правки тех же файлов.",
		build: () =>
			new GitError(
				GitErrorCode.CheckoutConflictError,
				makeLibGit2Cause({
					command: "checkout",
					subset: 1,
					class: 20,
					code: 11,
					message: "1 conflict prevents checkout",
					args: { repoPath: REPO, refname: "master" },
				}),
				{ repositoryPath: REPO },
				"checkout",
			),
	},
	{
		id: "git / удаление текущей ветки",
		// Raised before libgit2 is called, so there is no cause.
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:246",
		when: "Удаление ветки, на которой пользователь сейчас находится.",
		build: () => new GitError(GitErrorCode.DeleteCurrentBranch, null, { repositoryPath: REPO }),
	},
	{
		id: "git / рабочая папка не пуста",
		source: "core/extensions/git/core/Repository/WorkdirRepository.ts:233",
		when: "Слияние веток при несохранённых изменениях в рабочей папке.",
		build: () => new GitError(GitErrorCode.WorkingDirNotEmpty, null, { repositoryPath: REPO }),
	},
	{
		id: "git / в папке каталога нет репозитория",
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:373",
		when: "Окно изменений в каталоге, у которого папку `.git` удалили или не создавали: `git add` не находит репозиторий.",
		build: () =>
			new GitError(
				GitErrorCode.LocalRepositoryNotFoundError,
				makeLibGit2Cause({
					command: "add",
					subset: 1,
					class: 6,
					code: 3,
					message: `could not find repository at '${WORKSPACE}${REPO}'; class=Repository (6); code=NotFound (-3)`,
					args: { repoPath: `${WORKSPACE}${REPO}`, patterns: ["."], force: false },
				}),
				{ repositoryPath: REPO },
			),
	},
	{
		id: "git / публикация отклонена сервером",
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:461",
		when: "Публикация в ветку, в которую кто-то успел запушить раньше.",
		build: () =>
			new GitError(
				GitErrorCode.PushRejectedError,
				makeLibGit2Cause({
					command: "push",
					subset: 1,
					class: 4,
					code: 9,
					message: "cannot push non-fastforwardable reference",
					args: { repoPath: REPO, refspec: "refs/heads/master" },
				}),
				{ repositoryPath: REPO, remoteUrl: REMOTE },
				"push",
			),
	},
	{
		id: "git / публикацию отклонил хук сервера",
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:475",
		when: "Публикация, которую отклонило правило хранилища: защищенная ветка, push rules GitLab, свой pre-receive hook. Статус libgit2 — в подсказке, текст сервера — блоком кода.",
		build: () =>
			new GitError(
				GitErrorCode.PushDeclinedByRemoteError,
				makeLibGit2Cause({
					command: "push",
					subset: 1,
					class: 12,
					code: 21,
					message:
						"failed to push; refname: refs/heads/master; status: pre-receive hook declined\n\nGitLab: You are not allowed to push code to protected branches on this project.",
					args: { repoPath: REPO, creds: REDACTED_CREDS },
				}),
				{ repositoryPath: REPO, remoteUrl: REMOTE },
				"push",
			),
	},
	{
		id: "git / публикацию отклонил хук без объяснения",
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:475",
		when: "То же отклонение, но сервер ничего не написал в ответ — окно говорит, что причины нет.",
		build: () =>
			new GitError(
				GitErrorCode.PushDeclinedByRemoteError,
				makeLibGit2Cause({
					command: "push",
					subset: 1,
					class: 12,
					code: 21,
					message: "failed to push; refname: refs/heads/master; status: pre-receive hook declined",
					args: { repoPath: REPO, creds: REDACTED_CREDS },
				}),
				{ repositoryPath: REPO, remoteUrl: REMOTE },
				"push",
			),
	},
	{
		id: "git / ветку не дают удалить",
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:253",
		when: "Удаление ветки, которую на сервере защитили от удаления.",
		build: () =>
			new GitError(
				GitErrorCode.GitPushError,
				makeLibGit2Cause({
					command: "push",
					subset: 1,
					class: 12,
					code: 19,
					message: "cannot delete protected branch 'us/onboarding-rewrite'",
					args: { repoPath: REPO, refspec: ":refs/heads/us/onboarding-rewrite" },
				}),
				{ repositoryPath: REPO, branchName: "us/onboarding-rewrite" },
				"deleteBranch",
			),
	},
	{
		id: "git / текущая ветка не определяется",
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:147",
		when: "Открытие каталога, у которого HEAD не указывает ни на одну ветку.",
		build: () =>
			new GitError(
				GitErrorCode.CurrentBranchNotFoundError,
				makeLibGit2Cause({
					command: "branch_info",
					subset: 1,
					class: 4,
					code: 3,
					message: "reference 'HEAD' not found",
					args: { repoPath: REPO },
				}),
				{ repositoryPath: REPO, repositoryBroken: true },
				"branch",
			),
	},
	{
		id: "git / текущую ветку держит другой процесс",
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:147",
		when: "Чтение текущей ветки, пока её файл заблокирован другим процессом. Ошибка временная: каталог не помечается сломанным, окно восстановления не открывается.",
		build: () =>
			new GitError(
				GitErrorCode.CurrentBranchNotFoundError,
				makeLibGit2Cause({
					command: "branch_info",
					subset: 1,
					class: 2,
					code: 14,
					message: `failed open - '${REPO}/.git/refs/heads/master' is locked: Permission denied`,
					args: { repoPath: REPO },
				}),
				{ repositoryPath: REPO, repositoryBroken: false },
				"branch",
			),
	},
	{
		id: "git / удалённого репозитория нет",
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:329",
		when: "Клонирование по адресу, которого на сервере нет или к которому нет доступа.",
		build: () =>
			new GitError(
				GitErrorCode.RemoteRepositoryNotFoundError,
				makeLibGit2Cause({
					command: "git_clone",
					subset: 1,
					class: 34,
					code: 404,
					message: "unexpected http status code: 404",
					args: { repoPath: REPO, url: REMOTE },
				}),
				{ repositoryPath: REPO, remoteUrl: REMOTE, branchName: "master" },
				"clone",
			),
	},
	{
		id: "git / сервер не принял такой объём",
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:461",
		when: "Публикация коммита, который сервер отклонил как слишком большой.",
		build: () =>
			new GitError(
				GitErrorCode.ContentTooLargeError,
				makeLibGit2Cause({
					command: "push",
					subset: 1,
					class: 34,
					code: 413,
					message: "unexpected http status code: 413",
					args: { repoPath: REPO, url: REMOTE },
				}),
				{ repositoryPath: REPO, remoteUrl: REMOTE },
				"push",
			),
	},
	{
		id: "git / конфликт при синхронизации",
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:451",
		when: "Синхронизация: изменения с сервера не сливаются с локальными.",
		build: () =>
			new GitError(
				GitErrorCode.MergeConflictError,
				makeLibGit2Cause({
					command: "merge",
					subset: 1,
					class: 22,
					code: 22,
					message: "1 uncommitted change would be overwritten by merge",
					args: { repoPath: REPO, theirs: "origin/master" },
				}),
				{ repositoryPath: REPO },
				"pull",
			),
	},
	{
		id: "git / ветка с таким именем уже есть",
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:235",
		when: "Создание ветки с именем, которое в репозитории уже занято.",
		build: () =>
			new GitError(
				GitErrorCode.AlreadyExistsError,
				makeLibGit2Cause({
					command: "branch_create",
					subset: 1,
					class: 4,
					code: 4,
					message:
						"failed to write reference 'refs/heads/us/onboarding-rewrite': a reference with that name already exists",
					args: { repoPath: REPO, name: "us/onboarding-rewrite" },
				}),
				{ repositoryPath: REPO, branchName: "us/onboarding-rewrite" },
				"branch",
			),
	},
	{
		id: "git / папка под каталог занята",
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:308",
		when: "Клонирование в папку, в которой уже что-то лежит.",
		build: () => new GitError(GitErrorCode.AlreadyExistsError, null, { repositoryPath: REPO }, "clone"),
	},
	{
		id: "git / клонирование не удалось",
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:329",
		when: "Клонирование, сорвавшееся по причине, которую распознать не удалось.",
		build: () =>
			new GitError(
				GitErrorCode.CloneError,
				makeLibGit2Cause({
					command: "git_clone",
					subset: 1,
					class: 6,
					code: -1,
					message: "early EOF",
					args: { repoPath: REPO, url: REMOTE },
				}),
				{ repositoryPath: REPO, remoteUrl: REMOTE, branchName: "master" },
				"clone",
			),
	},
	{
		id: "git / сервер ответил ошибкой",
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:461",
		when: "Публикация, на которую хранилище ответило пятисоткой.",
		build: () =>
			new GitError(
				GitErrorCode.HttpError,
				makeLibGit2Cause({
					command: "push",
					subset: 1,
					class: 34,
					code: 500,
					message: "unexpected http status code: 500",
					args: { repoPath: REPO, url: REMOTE },
				}),
				{ repositoryPath: REPO, remoteUrl: REMOTE },
				"push",
			),
	},
	{
		id: "git / файла нет в этой версии",
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:549",
		when: "Просмотр статьи в старой версии, в которой этого файла ещё не было.",
		build: () =>
			new GitError(
				GitErrorCode.FileNotFoundError,
				makeLibGit2Cause({
					command: "show_file_content",
					subset: 1,
					class: 14,
					code: -3,
					message: "the path 'docs/onboarding.md' does not exist in the given tree",
					args: { repoPath: REPO, path: "docs/onboarding.md" },
				}),
				{ repositoryPath: REPO, filePath: "docs/onboarding.md" },
			),
	},
	{
		id: "git / клонирование отменено",
		// The only code whose localization shows the raw libgit2 message, `Args` included.
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:329",
		when: "Отмена клонирования каталога на середине.",
		build: () =>
			new GitError(
				GitErrorCode.CancelledOperation,
				makeLibGit2Cause({
					command: "git_clone",
					subset: 1,
					class: 6,
					code: -1,
					message: "clone aborted by indexer callback",
					args: { repoPath: REPO, url: REMOTE },
				}),
				{ repositoryPath: REPO, remoteUrl: REMOTE, branchName: "master" },
				"clone",
			),
	},
	{
		id: "git / на диске нет места",
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:366",
		when: "Сохранение статьи, когда на диске кончилось место.",
		build: () =>
			new GitError(
				GitErrorCode.NotEnoughDiskSpace,
				makeLibGit2Cause({
					command: "git_add",
					subset: 1,
					class: 10,
					code: 14,
					message: "failed to lock file '.git/index.lock' for writing: No space left on device",
					args: { path: REPO, patterns: ["docs/onboarding.md"] },
				}),
				{ repositoryPath: REPO },
			),
	},
	{
		id: "git / нет связи с хранилищем",
		source: "core/extensions/git/core/GitCommands/GitCommands.ts:472",
		when: "Синхронизация без сети: адрес хранилища не резолвится.",
		build: () =>
			new GitError(
				GitErrorCode.NetworkConntectionError,
				makeLibGit2Cause({
					command: "git_fetch",
					subset: 1,
					class: 12,
					code: -1,
					message: "failed to resolve address for gitlab.example.com: nodename nor servname provided",
					args: { repoPath: REPO, url: REMOTE },
				}),
				{ repositoryPath: REPO, remoteUrl: REMOTE },
				"fetch",
			),
	},
	{
		id: "git / основная ветка не найдена",
		source: "core/extensions/git/core/Repository/Repository.ts:175",
		when: "Возврат на основную ветку, когда хранилище её не отдало.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("git.branch.error.not-found.default"),
				props: heading("git.error.title.default-branch-not-found"),
			}),
	},

	// ── enterprise ───────────────────────────────────────────────────────────────────────
	{
		id: "enterprise / права на публикацию недоступны",
		source: "core/extensions/enterprise/middleware/PublishHealthcheckMiddleware.ts:45",
		when: "Публикация, когда GES не ответил на запрос прав: middleware не пускает запрос дальше.",
		backendFormatted: true,
		// The GES reply reaches the dialog through `EnterpriseUser.lastPermissionsFailure`.
		build: () =>
			makeError({
				message: t("git.publish.error.permissions-unavailable"),
				cause: makeHttpCause({
					method: "GET",
					url: `${GES}/enterprise/sso/get-user`,
					status: 503,
					statusText: "Service Unavailable",
					at: "EnterpriseApi.getUser (core/extensions/enterprise/EnterpriseApi.ts:75:44)",
				}),
				props: heading("git.publish.error.permissions-unavailable-title"),
			}),
	},
	{
		id: "enterprise / ветка защищена",
		source: "core/extensions/enterprise/middleware/PublishHealthcheckMiddleware.ts:52",
		when: "Публикация в ветку, защищённую в GES: middleware не пускает запрос дальше.",
		backendFormatted: true,
		build: () => {
			const values = { branch: "master" };
			return makeError({
				message: t("git.publish.error.protected-branch-description", values),
				isWarning: true,
				props: {
					...heading("git.publish.error.protected-branch"),
					messageTemplate: { key: "git.publish.error.protected-branch-description", values },
				},
			});
		},
	},
	{
		id: "enterprise / нет прав на публикацию в каталог",
		source: "core/extensions/enterprise/middleware/PublishHealthcheckMiddleware.ts:66",
		when: "Публикация в каталог, на который у enterprise-пользователя нет права редактирования.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("git.publish.error.no-permission"),
				props: heading("git.publish.error.no-permission-title"),
			}),
	},
	{
		id: "публикация / ошибки в статьях",
		source: "core/extensions/enterprise/middleware/PublishHealthcheckMiddleware.ts:88",
		when: "Публикация, в которой отмечены статьи с ошибками (правила уровня «Ошибка»): сервер не пускает ее, даже если проверка в окне не успела.",
		backendFormatted: true,
		build: () => {
			const values = { articles: "docs/new_article_0.md, docs/new_article_1.md" };
			return makeError({
				message: t("git.publish.error.check-errors-description", values),
				props: {
					...heading("git.publish.error.check-errors"),
					messageTemplate: { key: "git.publish.error.check-errors-description", values },
				},
			});
		},
	},
	{
		id: "enterprise / адрес GES не настроен",
		source: "app/commands/enterprise/addWorkspace.ts:41",
		when: "Подключение enterprise-пространства, когда в конфигурации приложения нет адреса GES.",
		backendFormatted: true,
		build: () =>
			makeError({ message: t("enterprise.config-error"), props: heading("enterprise.config-error-title") }),
	},
	{
		id: "enterprise / код не обменялся на токен",
		source: "app/commands/enterprise/addWorkspace.ts:46",
		when: "Возврат из SSO: одноразовый код GES не принял.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("enterprise.token-exchange-failed"),
				cause: makeHttpCause({
					method: "POST",
					url: `${GES}/enterprise/sso/token`,
					status: 401,
					statusText: "Unauthorized",
					at: "EnterpriseApi.getToken (core/extensions/enterprise/EnterpriseApi.ts:257:45)",
				}),
				props: heading("enterprise.token-exchange-failed-title"),
			}),
	},
	{
		id: "enterprise / пользователь не найден",
		source: "app/commands/enterprise/addWorkspace.ts:52",
		when: "Возврат из SSO: GES не отдал настройки пользователя по выданному токену.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("enterprise.user-not-found"),
				cause: makeHttpCause({
					method: "GET",
					url: `${GES}/enterprise/sso/get-user-settings`,
					status: 401,
					statusText: "Unauthorized",
					at: "EnterpriseApi.getUserSettings (core/extensions/enterprise/EnterpriseApi.ts:269:44)",
				}),
				props: heading("enterprise.user-not-found-title"),
			}),
	},
	{
		id: "enterprise / пространство уже существует",
		source: "app/commands/enterprise/addWorkspace.ts:61",
		when: "Подключение enterprise-пространства, папка под которое уже занята обычным пространством.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("enterprise.workspace-exists"),
				title: t("enterprise.workspace-exists-title"),
				isWarning: true,
				props: {
					errorCode: EnterpriseErrorCode.WorkspaceExist,
					workspacePath: `${WORKSPACE}/9f3c1b2e-7a41-4d5e-9c88-1b0e2f6a4d31`,
				},
			}),
	},
	{
		id: "enterprise / не удалось выйти",
		source: "core/extensions/enterprise/EnterpriseApi.ts:182",
		when: "Выход из аккаунта: GES ответил отказом, и разлогиниться остаётся только на портале.",
		backendFormatted: true,
		build: () => {
			const values = { url: { href: GES, text: GES } };
			return makeError({
				message: t("enterprise.logout.error-message", { url: GES }),
				title: t("enterprise.logout.error"),
				props: {
					errorCode: EnterpriseErrorCode.LogoutFailed,
					showCause: false,
					messageTemplate: { key: "enterprise.logout.error-message", values },
				},
			});
		},
	},
	{
		id: "enterprise / нет прав подключить репозиторий",
		source: "core/extensions/enterprise/EnterpriseApi.ts:228",
		when: "Подключение хранилища к enterprise-пространству: GES ответил 403.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("enterprise.init-repo.forbidden"),
				cause: makeHttpCause({
					method: "POST",
					url: `${GES}/enterprise/config/init-repo`,
					status: 403,
					statusText: "Forbidden",
					at: "EnterpriseApi.initStorage (core/extensions/enterprise/EnterpriseApi.ts:228:64)",
				}),
				props: heading("enterprise.init-repo.forbidden-title"),
			}),
	},
	{
		id: "enterprise / репозиторий уже подключён",
		source: "core/extensions/enterprise/EnterpriseApi.ts:232",
		when: "Подключение хранилища, которое в GES уже зарегистрировано за другим каталогом.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("enterprise.init-repo.already-exists"),
				cause: makeHttpCause({
					method: "POST",
					url: `${GES}/enterprise/config/init-repo`,
					status: 409,
					statusText: "Conflict",
					at: "EnterpriseApi.initStorage (core/extensions/enterprise/EnterpriseApi.ts:233:9)",
				}),
				props: heading("enterprise.init-repo.already-exists-title"),
			}),
	},
	{
		id: "enterprise / репозиторий не подключился",
		source: "core/extensions/enterprise/EnterpriseApi.ts:239",
		when: "Подключение хранилища: до GES не достучались.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("enterprise.init-repo.error"),
				cause: makeCause("TypeError", "Failed to fetch"),
				props: { ...heading("enterprise.init-repo.error-title"), showCause: true },
			}),
	},
	{
		id: "enterprise / нет прав назначать проверяющих",
		source: "core/extensions/enterprise/EnterpriseApi.ts:290",
		when: "Отправка на проверку: GES ответил 403 на запрос ревьюеров.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("enterprise.add-reviews.forbidden"),
				cause: makeHttpCause({
					method: "POST",
					url: `${GES}/enterprise/config/add-reviews`,
					status: 403,
					statusText: "Forbidden",
					at: "EnterpriseApi.addReviews (core/extensions/enterprise/EnterpriseApi.ts:290:63)",
				}),
				props: heading("enterprise.add-reviews.forbidden-title"),
			}),
	},
	{
		id: "enterprise / репозиторий для проверяющих не найден",
		source: "core/extensions/enterprise/EnterpriseApi.ts:294",
		when: "Отправка на проверку: GES не знает такого репозитория.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("enterprise.add-reviews.not-found"),
				cause: makeHttpCause({
					method: "POST",
					url: `${GES}/enterprise/config/add-reviews`,
					status: 400,
					statusText: "Bad Request",
					at: "EnterpriseApi.addReviews (core/extensions/enterprise/EnterpriseApi.ts:294:63)",
				}),
				props: heading("enterprise.add-reviews.not-found-title"),
			}),
	},
	{
		id: "enterprise / репозиторий не зарегистрировался",
		source: "core/extensions/enterprise/utils/initEnterpriseStorage.ts:31",
		when: "Подключение GitLab-хранилища к enterprise-пространству: GES отказал в регистрации.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("enterprise.init-repo.not-registered"),
				cause: makeHttpCause({
					method: "POST",
					url: `${GES}/enterprise/config/init-repo`,
					status: 500,
					statusText: "Internal Server Error",
					at: "EnterpriseApi.initStorage (core/extensions/enterprise/EnterpriseApi.ts:236:47)",
				}),
				props: heading("enterprise.init-repo.error-title"),
			}),
	},
	{
		id: "enterprise / проверяющие не назначились",
		source: "core/extensions/enterprise/utils/initReviewers.ts:35",
		when: "Отправка merge request'а на проверку: GES не принял список проверяющих.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("enterprise.add-reviews.failed-to-add-message"),
				cause: makeHttpCause({
					method: "POST",
					url: `${GES}/enterprise/config/add-reviews`,
					status: 500,
					statusText: "Internal Server Error",
					at: "EnterpriseApi.addReviews (core/extensions/enterprise/EnterpriseApi.ts:298:63)",
				}),
				props: heading("enterprise.add-reviews.failed-to-add-title"),
			}),
	},

	// ── enterprise-cloud ─────────────────────────────────────────────────────────────────
	{
		id: "enterprise-cloud / нет прав подключить репозиторий",
		source: "core/extensions/enterprise-cloud/GesCloudApi.ts:245",
		when: "Подключение хранилища к облачному пространству: сервис ответил 403.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("enterprise.init-repo.forbidden"),
				cause: makeHttpCause({
					method: "POST",
					url: `${GES_CLOUD}/enterprise-cloud/config/init-repo`,
					status: 403,
					statusText: "Forbidden",
					at: "GesCloudApi.initStorage (core/extensions/enterprise-cloud/GesCloudApi.ts:245:64)",
				}),
				props: heading("enterprise.init-repo.forbidden-title"),
			}),
	},
	{
		id: "enterprise-cloud / репозиторий уже подключён",
		source: "core/extensions/enterprise-cloud/GesCloudApi.ts:249",
		when: "Подключение хранилища, которое в облаке уже зарегистрировано за другим каталогом.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("enterprise.init-repo.already-exists"),
				cause: makeHttpCause({
					method: "POST",
					url: `${GES_CLOUD}/enterprise-cloud/config/init-repo`,
					status: 409,
					statusText: "Conflict",
					at: "GesCloudApi.initStorage (core/extensions/enterprise-cloud/GesCloudApi.ts:250:9)",
				}),
				props: heading("enterprise.init-repo.already-exists-title"),
			}),
	},
	{
		id: "enterprise-cloud / репозиторий не подключился",
		source: "core/extensions/enterprise-cloud/GesCloudApi.ts:256",
		when: "Подключение хранилища к облачному пространству: до сервиса не достучались.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("enterprise.init-repo.error"),
				cause: makeCause("TypeError", "Failed to fetch"),
				props: { ...heading("enterprise.init-repo.error-title"), showCause: true },
			}),
	},

	// ── app/commands ─────────────────────────────────────────────────────────────────────
	{
		id: "app/commands / облако не отвечает",
		source: "app/commands/catalog/cloud/upload.ts:36",
		when: "Публикация каталога в облако: сервис не отдал своё состояние.",
		backendFormatted: true,
		// `getServerState` rethrows the raw fetch error, not its own wrapper.
		build: () =>
			makeError({
				message: t("cloud.error.failed-to-connect"),
				cause: makeCause("TypeError", "Failed to fetch", [
					"    at CloudApi._api (core/extensions/static/logic/CloudApi.ts:87:15)",
					"    at CloudApi.getServerState (core/extensions/static/logic/CloudApi.ts:46:4)",
					"    at Object.do (app/commands/catalog/cloud/upload.ts:35:24)",
				]),
				props: heading("cloud.error.failed-to-connect-title"),
			}),
	},
	{
		id: "app/commands / ветки нет, нужна перезагрузка",
		source: "app/commands/versionControl/branch/reset.ts:37",
		when: "Отмена изменений в ветке, которой на сервере уже нет: приложение переключилось само.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("git.branch.error.not-found-reload"),
				cause: makeCause(
					"versionControl/branch/reset",
					"branch 'us/onboarding-rewrite' is gone from the remote; checked out 'master'",
					[
						"    at namedCause (core/extensions/errorHandlers/logic/namedCause.ts:15:16)",
						"    at Object.do (app/commands/versionControl/branch/reset.ts:39:5)",
						"    at async Command.do (app/types/Command.ts:44:16)",
					],
				),
				props: heading("git.branch.error.has-been-deleted.title"),
			}),
	},
	{
		id: "app/commands / шаблон Word не найден",
		source: "app/commands/word/getAsWordDocument.ts:66",
		when: "Выгрузка в Word по шаблону, который из настроек уже удалили.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("word.template.error.template-not-found"),
				props: heading("word.template.error.template-not-found-title"),
			}),
	},

	// ── workspace ────────────────────────────────────────────────────────────────────────
	{
		id: "workspace / путь пространства не найден",
		source: "core/extensions/workspace/WorkspaceManager.ts:236",
		when: "Обращение к оформлению пространства, которое из списка уже пропало.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("errors.workspace-path-not-found", { path: `${WORKSPACE}/docs` }),
				cause: makeCause(
					"WorkspaceManager.getWorkspaceAssets",
					`no workspace at '${WORKSPACE}/docs'; known: ${WORKSPACE}`,
					[
						"    at namedCause (core/extensions/errorHandlers/logic/namedCause.ts:15:16)",
						"    at WorkspaceManager.getWorkspaceAssets (core/extensions/workspace/WorkspaceManager.ts:242:5)",
						"    at async Command.do (app/types/Command.ts:44:16)",
					],
				),
				props: {
					...heading("errors.workspace-path-not-found-title"),
					messageTemplate: { key: "errors.workspace-path-not-found", values: { path: `${WORKSPACE}/docs` } },
				},
			}),
	},

	{
		id: "workspace / нет доступа к папке пространства",
		source: "core/extensions/workspace/WorkspaceManager.ts:429",
		when: "Открытие пространства в папке, которую ОС не дает читать: macOS не выдала доступ к «Документам», права на папку, отключенный сетевой диск. В вебе окно только объясняет; в десктопе предлагает открыть настройки macOS или папку в проводнике.",
		build: () =>
			new WorkspaceAccessDenied(
				`${WORKSPACE}/Documents/docs`,
				makeCause("PermissionDenied", `Permission denied (os error 13): '${WORKSPACE}/Documents/docs'`, [
					"    at rustCall (app/resolveModule/rustcall/tauri.ts:106:23)",
					"    at async WorkspaceManager._nameRefusals (core/extensions/workspace/WorkspaceManager.ts:427:11)",
				]),
			),
	},

	// ── search ───────────────────────────────────────────────────────────────────────────
	{
		id: "search / ИИ-поиск не ответил",
		source: "core/extensions/serach/modulith/search/RemoteModulithSearchClient.ts:179",
		when: "Поиск по смыслу: сервис поиска упал или не ответил вовремя.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("search.ai-search-error"),
				title: t("search.ai-search-error-title"),
				cause: makeCause("TypeError", "Failed to fetch"),
				props: { showCause: true, logCause: true },
			}),
	},

	// ── wordExport ───────────────────────────────────────────────────────────────────────
	{
		id: "wordExport / шаблон не обработался",
		source: "core/extensions/wordExport/TemplateProcessor.ts:53",
		when: "Выгрузка в Word: файл шаблона не разобрался.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("word.template.error.processing-error-description"),
				cause: makeCause("Error", "Can't find end of central directory : is this a zip file ?"),
				props: { ...heading("word.template.error.processing-error"), showCause: true },
			}),
	},

	// ── ai ───────────────────────────────────────────────────────────────────────────────
	{
		id: "ai / сервис не ответил",
		source: "core/extensions/ai/logic/GramaxAi.ts:74",
		when: "Любое действие с ИИ-помощником, на которое сервис ответил ошибкой.",
		backendFormatted: true,
		build: () => {
			const values = { issue: "https://github.com/gram-ax/gramax/issues" };
			return makeError({
				message: t("ai.responseError.body", values),
				title: t("ai.responseError.title"),
				cause: makeCause("ApiError", "POST /v1/generate 503 Service Unavailable", [
					"    at TextGenerationApiClient.generate (node_modules/@ics/gx-vector-search/dist/index.js:412:15)",
					"    at DefaultGramaxAi.errorHandler (core/extensions/ai/logic/GramaxAi.ts:72:11)",
					"    at DefaultGramaxAi.generateText (core/extensions/ai/logic/GramaxAi.ts:37:19)",
				]),
				props: { messageTemplate: { key: "ai.responseError.body", values } },
			});
		},
	},

	// ── notion ───────────────────────────────────────────────────────────────────────────
	{
		id: "notion / регион заблокирован",
		source: "core/extensions/notion/api/NotionAPI.ts:75",
		when: "Импорт из Notion: аккаунту закрыт доступ к публичному API из этого региона.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("unsupported-elements.notion.region-restricted.message"),
				title: t("unsupported-elements.notion.region-restricted.title"),
				props: {},
			}),
	},

	// ── tableDB ──────────────────────────────────────────────────────────────────────────
	{
		id: "tableDB / таблица не найдена",
		source: "core/extensions/tableDB/table.ts:73",
		when: "Открытие статьи со схемой БД, которая ссылается на несуществующую таблицу.",
		backendFormatted: true,
		build: () => {
			const values = { table: "user_profile" };
			return makeError({
				message: t("diagram.error.tabledb-not-found", values),
				props: {
					...heading("diagram.error.tabledb-not-found-title"),
					messageTemplate: { key: "diagram.error.tabledb-not-found", values },
				},
			});
		},
	},

	// ── security ─────────────────────────────────────────────────────────────────────────
	{
		id: "security / токен для ссылок не задан",
		source: "core/extensions/security/logic/TicketManager/TicketManager.ts:42",
		when: "Создание ссылки для доступа, когда в конфигурации нет ключа для подписи билетов.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("share-access-token-not-installed"),
				props: heading("share-access-token-not-installed-title"),
			}),
	},

	// ── catalog ──────────────────────────────────────────────────────────────────────────
	{
		id: "catalog / файл свойств не читается",
		source: "core/logic/FileStructue/FileStructure.ts:301",
		when: "Сохранение настроек каталога, у которого файл свойств испорчен вручную.",
		backendFormatted: true,
		build: () => {
			const values = { name: CATALOG_NAME, path: `${CATALOG_NAME}/.doc-root.yaml` };
			return makeError({
				message: t("catalog.error.props-unreadable.body", values),
				isWarning: true,
				props: {
					errorCode: "catalog-props-unreadable",
					path: values.path,
					messageTemplate: { key: "catalog.error.props-unreadable.body", values },
					...heading("catalog.error.props-unreadable.title"),
				},
			});
		},
	},

	// ── storage ──────────────────────────────────────────────────────────────────────────
	{
		id: "storage / хранилище не подключено",
		source: "core/extensions/storage/logic/SourceDataProvider/logic/SourceDataProvider.ts:80",
		when: "Действие с каталогом, чьё хранилище в этом браузере не авторизовано.",
		backendFormatted: true,
		build: () => {
			const values = { storage: "gitlab.example.com" };
			return makeError({
				message: t("git.source.error.storage-not-exist", values),
				props: {
					...heading("storage-not-connected"),
					messageTemplate: { key: "git.source.error.storage-not-exist", values },
				},
			});
		},
	},
	{
		id: "storage / каталог уже существует",
		source: "core/extensions/git/actions/Source/GitSourceApi.ts:49",
		when: "Создание каталога, репозиторий под который в хранилище уже заведён.",
		build: () => {
			const storage = "gitlab.example.com/dr";
			const name = "gramax";
			return makeError({
				// As `CatalogExistsError` stores it; the dialog builds the sentence from the props.
				message: `Catalog '${name}' already exists in storage '${storage}'`,
				props: { storage, name, errorCode: StorageError.CatalogExists },
			});
		},
	},
	{
		id: "storage / клонирование сорвалось",
		source: "core/extensions/storage/logic/StorageProvider.ts:319",
		when: "Клонирование каталога упало ошибкой, которая не дошла до git-слоя.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("git.clone.error.generic"),
				title: t("git.clone.error.cannot-clone"),
				cause: makeCause("TypeError", "Cannot read properties of undefined (reading 'source')"),
				props: { showCause: true },
			}),
	},

	// ── resource ─────────────────────────────────────────────────────────────────────────
	{
		id: "resource / файл слишком большой",
		source: "core/logic/Resource/assertMaxFileSize.ts:10",
		when: "Загрузка вложения в статью — файл больше 500 МБ.",
		backendFormatted: true,
		build: () => {
			const values = { maxSizeMb: "500" };
			return makeError({
				message: t("article.error.resource-too-large.desc", values),
				isWarning: true,
				props: {
					messageTemplate: { key: "article.error.resource-too-large.desc", values },
					titleTemplate: { key: "article.error.resource-too-large.title", values: {} },
				},
			});
		},
	},

	// ── print ────────────────────────────────────────────────────────────────────────────
	{
		id: "print / PDF не сохранился",
		source: "core/extensions/print/components/usePdfFile.tsx:27",
		when: "Экспорт в PDF на десктопе в папку, куда нельзя писать, или поверх открытого файла.",
		build: () => pdfSaveFailed("/System/Руководство.pdf", "Permission denied (os error 13)", () => {}),
	},

	// ── merge-request ────────────────────────────────────────────────────────────────────
	{
		id: "merge-request / ветку удалили",
		source: "core/extensions/git/core/GitMergeRequest/logic/MergeRequestCommands.ts:129",
		when: "Открытие merge request'а, ветку которого на сервере уже удалили: приложение вернулось на основную.",
		build: () => makeError({ message: null, props: { errorCode: MergeRequestErrorCode.BranchWasDeleted } }),
	},
	{
		id: "merge-request / слияние с конфликтами",
		source: "core/extensions/git/core/GitMergeRequest/logic/MergeRequestCommands.ts:152",
		when: "Слияние merge request'а: ветка-источник конфликтует с целевой.",
		backendFormatted: true,
		build: () => {
			const branches = { targetBranch: "master", sourceBranch: "us/onboarding-rewrite" };
			return makeError({
				message: t("git.merge-requests.error.merge-with-conflicts.body", branches),
				title: t("git.merge-requests.error.merge-with-conflicts.title"),
				props: {
					messageTemplate: {
						key: "git.merge-requests.error.merge-with-conflicts.body",
						values: branches,
					},
				},
			});
		},
	},
	{
		id: "merge-request / конфликт после проверки",
		source: "core/extensions/git/core/GitMergeRequest/logic/MergeRequestCommands.ts:180",
		when: "Слияние merge request'а: конфликт всплыл уже после того, как проверка его не нашла.",
		backendFormatted: true,
		build: () =>
			makeError({
				message: t("git.merge.error.conflict-occured"),
				props: { titleTemplate: { key: "git.error.title.merge-conflict", values: {} } },
			}),
	},

	// ── api ──────────────────────────────────────────────────────────────────────────────
	{
		id: "api / команда упала",
		source: "core/logic/Api/middleware/MainMiddleware.ts:33",
		when: "Любая команда, упавшая не своей ошибкой: имя команды приписано к сообщению причины, версия — к стеку.",
		build: () =>
			makeError({
				// `null` on purpose: `describeError` picks the wording on the reader's side.
				message: null,
				cause: makeCause("TypeError", "storage/init Cannot read properties of undefined (reading 'name')"),
				props: { version: "6.3.1", errorCode: ErrorCode.CommandFailed },
			}),
	},

	// ── diagrams (FE) ────────────────────────────────────────────────────────────────────
	// Not `backendFormatted`: diagrams render in the browser, so `t()` runs there.
	{
		id: "diagrams / нет содержимого",
		source: "core/extensions/markdown/elements/diagrams/diagrams/mermaid/getMermaidDiagram.ts:9",
		when: "Открытие статьи с пустым блоком диаграммы.",
		build: () =>
			makeError({ message: t("diagram.error.cannot-get-data"), props: heading("diagram.error.load-failed") }),
	},
	{
		id: "diagrams / ошибка синтаксиса Mermaid",
		source: "core/extensions/markdown/elements/diagrams/diagrams/mermaid/getMermaidDiagram.ts:32",
		when: "Открытие статьи с Mermaid-диаграммой, которую рендерер не разобрал.",
		build: () =>
			makeError({
				message: t("diagram.error.invalid-syntax"),
				cause: makeCause("Error", "Parse error on line 3:\n  A --> > B\n----------^\nExpecting 'NODE_STRING'"),
				props: heading("diagram.error.invalid-syntax-title"),
			}),
	},
	{
		id: "diagrams / нет адреса рендерера",
		source: "core/extensions/markdown/elements/diagrams/diagrams/plantUml/getPlantUmlDiagram.ts:20",
		when: "Открытие статьи с PlantUML-диаграммой, когда адрес рендерера в настройках не задан.",
		build: () =>
			makeError({
				message: t("diagram.error.no-diagram-renderer"),
				props: heading("diagram.error.render-failed"),
			}),
	},
	{
		id: "diagrams / нет интернета",
		source: "core/extensions/markdown/elements/diagrams/diagrams/plantUml/getPlantUmlDiagram.ts:25",
		when: "Открытие статьи с PlantUML-диаграммой: до рендерера не достучались.",
		build: () =>
			makeError({
				message: t("diagram.error.no-internet"),
				cause: makeCause("TypeError", "Failed to fetch", [
					"    at requestPlantUmlDiagram (core/extensions/markdown/elements/diagrams/diagrams/plantUml/requestPlantUmlDiagram.ts:2:14)",
					"    at getPlantUmlDiagram (core/extensions/markdown/elements/diagrams/diagrams/plantUml/getPlantUmlDiagram.ts:25:9)",
				]),
				props: heading("diagram.error.load-failed"),
			}),
	},
	{
		id: "diagrams / ошибка синтаксиса PlantUML",
		source: "core/extensions/markdown/elements/diagrams/diagrams/plantUml/getPlantUmlDiagram.ts:38",
		when: "Открытие статьи с PlantUML-диаграммой, которую рендерер вернул с ошибкой разбора.",
		// The cause is what `parseError` extracted from the renderer's html page.
		build: () =>
			makeError({
				message: t("diagram.error.invalid-syntax"),
				cause: makeCause(
					"Error",
					"Syntax Error?\nSome diagram description contains errors\n@startuml\nAlice -> Bob : hello\nBob --> : reply\n",
					[
						"    at getPlantUmlDiagram (core/extensions/markdown/elements/diagrams/diagrams/plantUml/getPlantUmlDiagram.ts:38:33)",
					],
				),
				props: heading("diagram.error.invalid-syntax-title"),
			}),
	},
	{
		id: "diagrams / рендерер ответил неизвестно чем",
		source: "core/extensions/markdown/elements/diagrams/diagrams/plantUml/getPlantUmlDiagram.ts:52",
		when: "Открытие статьи с PlantUML-диаграммой: рендерер ответил статусом, который разбирать нечем.",
		build: () =>
			makeError({
				message: t("diagram.error.renderer-unknown-response"),
				cause: makeHttpCause({
					method: "POST",
					url: "https://plantuml.example.com/convert/plantuml",
					status: 502,
					statusText: "Bad Gateway",
					at: "getPlantUmlDiagram (core/extensions/markdown/elements/diagrams/diagrams/plantUml/getPlantUmlDiagram.ts:52:56)",
				}),
				props: heading("diagram.error.render-failed"),
			}),
	},
	{
		id: "diagrams / BPMN не сохранилась",
		source: "core/extensions/markdown/elements/diagrams/diagrams/bpmn/BpmnEditor.tsx:65",
		when: "Сохранение BPMN-диаграммы в редакторе: файл схемы не записался.",
		build: () =>
			makeError({
				message: t("diagram.error.save-failed"),
				cause: makeCause("ResourceService.setResource", "the resource was not written: './process.bpmn'", [
					"    at BpmnEditor.save (core/extensions/markdown/elements/diagrams/diagrams/bpmn/BpmnEditor.tsx:65:6)",
				]),
				props: heading("diagram.error.save-failed-title"),
			}),
	},
];

export default errorCatalog;
