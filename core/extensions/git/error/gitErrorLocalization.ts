import type { MessageTemplate } from "@ext/errorHandlers/model/MessageTemplate";
import t, { type TranslationKey } from "@ext/localization/locale/translate";
import type { GitErrorLocalization } from "./model/GitErrorLocalization";

/** The string is for logs and non-React callers; the dialog renders the template. */
const templated = (
	key: TranslationKey,
	values: Record<string, string>,
): { message: string; template: MessageTemplate } => ({
	message: t(key, values),
	template: { key, values },
});

/**
 * libgit2: the remote-tracking ref matches no remote's fetch refspec. Push and fetch both raise it,
 * so match on the message, not the caller.
 */
const remoteNotDetermined = /could not determine remote for 'refs\/remotes\/([^/]+)\/(.+?)'/;

export const isRemoteNotDetermined = (message?: string): boolean => remoteNotDetermined.test(message ?? "");

/** A dropped connection shares class/code `6/-1` with any clone failure; only libgit2's text tells them apart. */
const connectionDropped = /early EOF|RPC failed|remote end hung up|connection reset/i;

const branchName = (ref?: string) => (ref ?? "").replace(/^refs\/heads\//, "").replace(/^refs\/remotes\/[^/]+\//, "");

/** Not every raise site fills `filePath`, so the path is also read from libgit2's message. */
const missingPath = /the path '(.+?)' does not exist/;

const invalidPath = /cannot checkout to invalid path '(.*)'/;

const missingReference = /reference '(.*)' not found/;

const gitErrorLocalization: GitErrorLocalization = {
	CheckoutConflictError: () => ({
		message: t("git.sync.error.local-changes-present"),
		title: t("git.error.title.local-changes"),
	}),
	DeleteCurrentBranch: () => ({
		message: t("git.branch.error.deleting-head-branch"),
		title: t("git.error.title.delete-current-branch"),
	}),
	WorkingDirNotEmpty: () => ({
		message: t("git.merge.error.workdir-not-empty.body"),
		title: t("git.merge.error.workdir-not-empty.title"),
	}),
	PushRejectedError: (props) =>
		props.error?.data?.reason === "not-fast-forward"
			? {
					message: t("git.publish.error.non-fast-forward.body"),
					title: t("git.publish.error.non-fast-forward.title"),
				}
			: { message: t("git.publish.error.unknown"), title: t("git.error.title.publish-failed"), kind: "failure" },
	PushDeclinedByRemoteError: () => ({
		message: t("git.publish.error.declined.body"),
		title: t("git.publish.error.declined.title"),
	}),
	GitPushError: (props) => {
		if (props.caller === "deleteBranch")
			return {
				...templated("git.branch.error.cannot-delete", { branch: props.error.props.branchName }),
				title: t("git.error.title.branch-not-deleted"),
			};
		return { message: t("git.publish.error.protected"), title: t("git.publish.error.protected-branch") };
	},
	CurrentBranchNotFoundError: () => ({
		message: t("git.branch.error.not-found.local"),
		title: t("git.error.title.current-branch-not-found"),
	}),
	BranchCheckedOutElsewhere: () => ({ message: t("git.branch.error.checked-out-elsewhere") }),
	RemoteRepositoryNotFoundError: (props) => {
		const url = props.error.props.remoteUrl;

		if (props.caller === "fetch" || props.caller === "pull" || props.caller === "push") {
			const title = t("git.error.not-found.repo.sync-title");
			if (!url) return { message: t("git.error.not-found.repo.sync-message-no-url"), title };
			return { ...templated("git.error.not-found.repo.sync-message", { url }), title };
		}

		const title = t("git.error.not-found.repo.title");
		if (!url) return { message: t("git.error.not-found.repo.message-no-url"), title };
		return { ...templated("git.error.not-found.repo.message", { url }), title };
	},
	LocalRepositoryNotFoundError: () => ({
		message: t("git.error.not-found.local-repo.message"),
		title: t("git.error.not-found.local-repo.title"),
	}),
	ContentTooLargeError: () => ({
		message: t("git.error.content-too-large.message"),
		title: t("git.error.content-too-large.title"),
	}),
	NotAuthorizedError: (props) => {
		if (props.caller === "clone")
			return { title: t("git.clone.error.cannot-clone"), message: t("git.clone.error.access-denied") };
		if (props.caller === "pull" || props.caller === "fetch")
			return { title: t("git.error.no-permission.title"), message: t("git.sync.error.no-permission") };
		if (props.caller === "push")
			return { title: t("git.error.no-permission.title"), message: t("git.publish.error.no-permission-storage") };

		return { title: t("git.error.http.title"), message: t("git.error.http.message"), kind: "failure" };
	},
	// A sync conflicts with the same branch in the storage, so the merge sentence (another branch) does not fit.
	MergeConflictError: (props) =>
		props.caller === "pull"
			? { message: t("git.sync.error.conflict"), title: t("git.error.title.sync-conflict") }
			: { message: t("git.merge.error.conflict-occured"), title: t("git.error.title.merge-conflict") },
	AlreadyExistsError: (props) => {
		if (props.caller === "branch")
			return {
				...templated("git.branch.error.already-exist", { branch: props.error.props.branchName }),
				title: t("git.error.title.branch-exists"),
			};
		if (props.caller === "clone")
			return {
				...templated("git.clone.error.already-exist", { path: props.error.props.repositoryPath }),
				title: t("git.clone.error.cannot-clone"),
			};
		// libgit2 raises class=Exists from other callers too; returning nothing here breaks the constructor.
		return { message: t("git.error.already-exists"), title: t("git.error.title.already-exists") };
	},
	HttpError: () => {
		return { message: t("git.error.http.message"), title: t("git.error.http.title") };
	},
	GitServerMaintenanceError: () => ({
		message: t("git.error.server-maintenance.message"),
		title: t("git.error.server-maintenance.title"),
	}),
	NotFoundError: (props) => {
		// Never the raw libgit2 message in the body: its `Args` can carry paths and credentials.
		const generic = { message: t("git.error.not-found.generic") };

		const remote = remoteNotDetermined.exec(props.error.message ?? "");
		if (remote) {
			const [, , branch] = remote;
			return {
				...templated("git.error.not-found.remote.message", { branch }),
				title: t("git.error.not-found.remote.title"),
				kind: "user-action",
			};
		}

		// Only branch, checkout, clone, commit, deleteBranch, fetch, pull and push are ever passed as the caller.
		switch (props.caller) {
			case "pull":
				if (props.error.data?.what)
					return {
						...templated("git.error.not-found.remote-branch", {
							what: branchName(props.error.data.what),
						}),
						title: t("git.error.title.branch-not-found"),
						kind: "user-action",
					};
				return generic;
			case "fetch": {
				const ref = missingReference.exec(props.error.message ?? "")?.[1];
				if (!ref) return generic;
				return {
					...templated("git.error.not-found.remote-branch", { what: branchName(ref) }),
					title: t("git.error.title.branch-not-found"),
					kind: "user-action",
				};
			}
			case "checkout": {
				const branch: string = props.error?.props?.what ?? missingReference.exec(props.error.message)?.[1];
				// A sentence with no branch in it names nothing: the details stay the only clue.
				if (!branch) return generic;
				return {
					...templated("git.error.not-found.branch", { what: branchName(branch) }),
					title: t("git.error.title.branch-not-found"),
					kind: "user-action",
				};
			}
			case "branch":
				if (!props.error.props.what) return generic;
				return {
					...templated("git.error.not-found.branch", { what: branchName(props.error.props.what) }),
					title: t("git.error.title.branch-not-found"),
					kind: "user-action",
				};
			case "clone":
				if (!props.error.props.branchName) return generic;
				return {
					...templated("git.clone.error.branch-not-found", { branch: props.error.props.branchName }),
					title: t("git.error.title.branch-not-found"),
					kind: "user-action",
				};
			default:
				return generic;
		}
	},
	// `StorageProvider` also raises this code with no git failure behind it, so the generic arm names no cause.
	CloneError: (props) => ({
		message: connectionDropped.test(props.error.message ?? "")
			? t("git.clone.error.connection-lost")
			: t("git.clone.error.generic"),
		title: t("git.clone.error.cannot-clone"),
	}),
	NotEnoughDiskSpace: () => ({
		message: t("git.error.disk-full.message"),
		title: t("git.error.disk-full.title"),
	}),
	NetworkConntectionError: () => ({ message: t("git.error.network.message"), title: t("git.error.network.title") }),
	NetworkTimeoutError: () => ({
		message: t("git.error.network-timeout.message"),
		title: t("git.error.network-timeout.title"),
	}),
	FileNotFoundError: (props) => {
		const path = props.error.props.filePath ?? missingPath.exec(props.error.message ?? "")?.[1];
		if (!path) return { message: t("git.error.not-found.generic"), title: t("git.error.title.file-not-found") };
		return {
			...templated("git.error.not-found.file", { path }),
			title: t("git.error.title.file-not-found"),
		};
	},
	CancelledOperation: () => ({
		message: t("git.error.cancelled"),
		title: t("git.error.title.clone-cancelled"),
	}),
	HealthcheckFailed: () => ({
		title: t("git.error.broken.healthcheck.title"),
		message: t("git.error.broken.healthcheck.body"),
	}),
	InvalidPathError: (props) => {
		const title = t("git.error.checkout.invalid-path.title");
		const path = invalidPath.exec(props.error.message ?? "")?.[1];
		if (!path) return { message: t("git.error.checkout.invalid-path.message-generic"), title, kind: "failure" };
		return { ...templated("git.error.checkout.invalid-path.message", { path }), title };
	},
	NoMergeBaseError: (props) =>
		props.caller === "merge"
			? {
					message: t("git.error.no-merge-base.merge-message"),
					title: t("git.error.no-merge-base.merge-title"),
				}
			: {
					message: t("git.error.no-merge-base.message"),
					title: t("git.error.no-merge-base.title"),
				},
};

export default gitErrorLocalization;
