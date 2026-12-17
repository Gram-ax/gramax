import GitError from "@ext/git/core/GitCommands/errors/GitError";
import {
	fromRaw,
	isBrokenRepositoryError,
	LibGit2Error,
	makeData,
} from "@ext/git/core/GitCommands/errors/LibGit2Error";
import getGitError from "@ext/git/core/GitCommands/errors/logic/getGitError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import describeGitError from "@ext/git/error/describeGitError";

// libgit2 raw values, as serialized by crates/git/src/error.rs:
//   class=Index => 10, code=Locked => |-14| => 14.
const INDEX_CLASS = 10;
const OS_CLASS = 2;
const LOCKED_CODE = 14;

test("a clone aborted while waiting is classified as a cancelled operation", () => {
	const raw = new LibGit2Error("git (clone, 1, 26, 7)", "clone aborted", 1, 26, 7, "clone");
	const error = getGitError(raw, { repositoryPath: "docs" }, "clone");
	expect(raw.code).toBe(GitErrorCode.CancelledOperation);
	expect(error).toBeInstanceOf(GitError);
	expect((error as GitError).props.errorCode).toBe(GitErrorCode.CancelledOperation);
});

test.each([
	"indexer callback returned -1",
	"operation aborted by the transport",
	"no error",
	"unexpected result -1",
	'could not read index\nArgs: {"repoPath":"catalog-1","message":"clone aborted"}',
])("a generic clone failure %p is not classified as a cancellation", (message) => {
	expect(fromRaw(1, 26, 7, message, "clone")).toBeUndefined();
});

test("clone cancellation text in the call arguments does not override an OS error", () => {
	expect(fromRaw(1, OS_CLASS, 1, 'I/O error\nArgs: {"message":"clone aborted"}', "clone")).toBeUndefined();
});

test("an explicit clone cancellation is recognized with call arguments attached", () => {
	expect(fromRaw(1, 26, 7, 'clone aborted\nArgs: {"repoPath":"docs"}', "clone")).toBe(
		GitErrorCode.CancelledOperation,
	);
});

test("clone cancellation wording without the core error class and code is not enough", () => {
	expect(fromRaw(1, OS_CLASS, 1, "clone aborted", "clone")).toBeUndefined();
});

describe("LibGit2Error.fromRaw — catalog-breaking classification", () => {
	test("odb healthcheck failure (subset 3) is catalog-breaking", () => {
		// Baseline: repo.healthcheck() found bad objects => Rust subset === 3.
		const code = fromRaw(3, INDEX_CLASS, LOCKED_CODE, "missing blob");
		expect(code).toBe(GitErrorCode.HealthcheckFailed);
	});

	test("locked index without bad objects (subset 1) is catalog-breaking", () => {
		// GES-80: ".git/index.lock" present but objects healthy => Rust subset === 1.
		// Must still mark the catalog broken so the recovery modal appears.
		const code = fromRaw(
			1,
			INDEX_CLASS,
			LOCKED_CODE,
			"the index is locked; this might be due to a concurrent or crashed process",
		);
		expect(code).toBe(GitErrorCode.HealthcheckFailed);
	});

	test("a stash lock left by a cut-off stash is catalog-breaking, as the locked index is", () => {
		// `git (stash, 1, 2, 14)`: class=OS/2, code=Locked/14. Healthcheck removes `refs/stash.lock`.
		const code = fromRaw(
			1,
			OS_CLASS,
			LOCKED_CODE,
			"failed to lock file '/mnt/test/.workspace/tools/.git/refs/stash.lock' for writing: ",
		);
		expect(code).toBe(GitErrorCode.HealthcheckFailed);
	});

	test("the lock of another ref, or the words stash.lock in the call arguments, are not claimed", () => {
		const other = fromRaw(
			1,
			OS_CLASS,
			LOCKED_CODE,
			"failed to lock file '/w/.git/refs/heads/main.lock' for writing: ",
		);
		const inArgs = fromRaw(
			1,
			OS_CLASS,
			LOCKED_CODE,
			'failed to lock file \'/w/.git/refs/heads/main.lock\' for writing\nArgs: {"message":"refs/stash.lock"}',
		);
		expect(other).not.toBe(GitErrorCode.HealthcheckFailed);
		expect(inArgs).not.toBe(GitErrorCode.HealthcheckFailed);
	});

	test("merge-conflict index errors are NOT misclassified as catalog-breaking", () => {
		// Regression guard: class=Index codes 8/10 stay MergeConflictError.
		expect(fromRaw(1, 10, 8, "conflict")).toBe(GitErrorCode.MergeConflictError);
		expect(fromRaw(1, 10, 10, "conflict")).toBe(GitErrorCode.MergeConflictError);
	});
});

describe("LibGit2Error.fromRaw — disk-full classification (#806)", () => {
	test("a StorageFull lock-file error is classified as NotEnoughDiskSpace, not a broken repo", () => {
		// Exact message from the report: `add` fails writing the index lock file when the disk is full.
		const message = 'lock file other error: Os { code: 28, kind: StorageFull, message: "No space left on device" }';
		expect(fromRaw(11, 0, 0, message)).toBe(GitErrorCode.NotEnoughDiskSpace);
	});

	test("Unix strerror alone (without the Rust kind) is enough to classify", () => {
		expect(fromRaw(1, 0, 0, "No space left on device")).toBe(GitErrorCode.NotEnoughDiskSpace);
	});

	test("disk-full wins even when the class/code would otherwise mark the repo broken", () => {
		expect(fromRaw(1, INDEX_CLASS, LOCKED_CODE, "lock file: Os { kind: StorageFull }")).toBe(
			GitErrorCode.NotEnoughDiskSpace,
		);
	});
});

describe("LibGit2Error.fromRaw — unreachable git server (#gx-network)", () => {
	// Rust subset 5 = Error::Network (crates/git/src/error.rs), code = the http status
	// post.ts recorded. 999 is the synthetic status it assigns when XHR reports 0 —
	// the request never reached the server (DNS failure, offline, CORS rejection).
	test("a synthetic 999 network status is a connectivity error, not a generic http error", () => {
		const message =
			"Failed to send request to 'https://gitlab.example.com/g/r.git': domain 'gitlab.example.com' unreachable or CORS headers incorrect";
		expect(fromRaw(5, undefined, 999, message, "clone")).toBe(GitErrorCode.NetworkConntectionError);
	});

	// The words and classes of libgit2 1.9: streams/socket.c, streams/openssl.c (desktop on macOS and Linux, and the
	// portal) and transports/winhttp.c (desktop on Windows).
	test.each([
		["refused (OS)", 2, 1, "failed to connect to localhost: Connection refused"],
		["timed out on connect (OS)", 2, 1, "failed to connect to gitlab.example.com: Operation timed out"],
		["reset while reading (net)", 12, 1, "error receiving data from socket: Connection reset by peer"],
		["reset in TLS (OS)", 2, 1, "SSL error: syscall failure: Connection reset by peer"],
		[
			"unresolved name (net)",
			12,
			1,
			"failed to resolve address for gitlab.example.com: nodename nor servname provided",
		],
		["TLS handshake (SSL)", 16, 1, "SSL error: error:0A000086:SSL routines::certificate verify failed"],
		["early EOF in TLS (SSL)", 16, 20, "SSL error: received early EOF"],
		["invalid certificate (SSL, GIT_ECERTIFICATE)", 16, 17, "the SSL certificate is invalid"],
		["certificate of another host (SSL, GIT_ECERTIFICATE)", 16, 17, "hostname does not match certificate"],
		["WinHTTP time-out (OS)", 2, 1, "failed to send request: The operation timed out"],
		["WinHTTP TLS failure (OS)", 2, 1, "failed to send request: A security error occurred"],
		["WinHTTP unknown CA (http, GIT_ECERTIFICATE)", 34, 17, "SSL certificate signed by unknown CA"],
		[
			"WinHTTP broken connection (OS)",
			2,
			1,
			"failed to receive response: The connection with the server was terminated abnormally",
		],
	])("a server not reached — %s — is a connectivity error", (_, klass, code, message) => {
		expect(fromRaw(1, klass, code, `${message}\nArgs: {"repoPath":"/w/lock file"}`, "fetch")).toBe(
			GitErrorCode.NetworkConntectionError,
		);
	});

	test.each([
		[
			"a lock left in .git (OS)",
			1,
			2,
			1,
			"failed to lock file '/w/.git/refs/remotes/origin/master.lock' for writing: ",
		],
		["a lock left in .git, timed out", 11, undefined, undefined, "lock file timed out; ctx: fetch"],
		["a temporary file WinHTTP cannot write (OS)", 1, 2, 1, "failed to write to temporary file: Access is denied"],
		[
			"a path that names the network in the arguments",
			1,
			2,
			1,
			'could not open file\nArgs: {"repoPath":"/timed out/certificate"}',
		],
	])("a local failure — %s — is no connectivity error", (_, subset, klass, code, message) => {
		expect(fromRaw(subset, klass, code, message, "fetch")).not.toBe(GitErrorCode.NetworkConntectionError);
	});

	test("real http statuses keep their existing classification", () => {
		expect(fromRaw(5, undefined, 500, "internal server error")).toBe(GitErrorCode.HttpError);
		expect(fromRaw(5, undefined, 403, "denied")).toBe(GitErrorCode.NotAuthorizedError);
		expect(fromRaw(5, undefined, 404, "no repo")).toBe(GitErrorCode.RemoteRepositoryNotFoundError);
	});

	test("a 401 with no way to authenticate is a repository out of reach, not an unknown http error", () => {
		// The report: `git (fetch, 1, 34, 16)` on a catalog whose repository had been deleted.
		const message = "server requires authentication that we do not support";
		expect(fromRaw(1, 34, 16, message, "fetch")).toBe(GitErrorCode.RemoteRepositoryNotFoundError);
	});
});

describe("LibGit2Error.fromRaw — the server stopped answering", () => {
	// crates/git: GIT_TIMEOUT (-37) with class Net/12, restored for TLS in error.rs.
	test("a libgit2 timeout is reported as a timeout", () => {
		expect(fromRaw(1, 12, 37, "could not read from socket: timed out", "fetch")).toBe(
			GitErrorCode.NetworkTimeoutError,
		);
		expect(fromRaw(1, 12, 37, "failed to connect to gitlab.example.com: Operation timed out", "fetch")).toBe(
			GitErrorCode.NetworkTimeoutError,
		);
		expect(fromRaw(1, 12, 37, "SSL error: syscall failure: Resource temporarily unavailable", "push")).toBe(
			GitErrorCode.NetworkTimeoutError,
		);
	});

	test("a broken repository keeps its own classification", () => {
		expect(fromRaw(3, 12, 37, "bad objects")).toBe(GitErrorCode.HealthcheckFailed);
	});
});

describe("LibGit2Error.fromRaw — push declined by a server-side hook", () => {
	// crates/git/src/remote_callback.rs: push_update_reference_callback => class=Net/12, code=Invalid/21.
	const NET_CLASS = 12;
	const INVALID_CODE = 21;
	const status = "failed to push; refname: refs/heads/main; status: pre-receive hook declined";

	test("a hook-declined status is PushDeclinedByRemoteError, not the generic GitPushError", () => {
		expect(fromRaw(1, NET_CLASS, INVALID_CODE, status, "push")).toBe(GitErrorCode.PushDeclinedByRemoteError);
		expect(
			fromRaw(
				1,
				NET_CLASS,
				INVALID_CODE,
				"failed to push; refname: refs/heads/main; status: protected branch hook declined",
			),
		).toBe(GitErrorCode.PushDeclinedByRemoteError);
	});

	test("'hook declined' inside the appended server text does not count — only the push status line does", () => {
		// A fetch failure carries the same class/code family and, since RemoteMessages, the server's
		// sideband output; if that output mentions a hook, it must still not open the publish dialog.
		const fetchMessage = "failed to receive response\n\nremote: note: pre-receive hook declined on another ref";
		expect(fromRaw(1, NET_CLASS, INVALID_CODE, fetchMessage, "fetch")).not.toBe(
			GitErrorCode.PushDeclinedByRemoteError,
		);
	});

	test("other rejected-ref statuses keep the generic GitPushError", () => {
		expect(
			fromRaw(
				1,
				NET_CLASS,
				INVALID_CODE,
				"failed to push; refname: refs/heads/main; status: missing necessary objects",
			),
		).toBe(GitErrorCode.GitPushError);
	});

	test("makeData splits the status line from the server message appended by Rust", () => {
		const remote = "GL-HOOK-ERR: You are not allowed to push code to protected branches on this project.";
		expect(makeData(GitErrorCode.PushDeclinedByRemoteError, INVALID_CODE, `${status}\n\n${remote}`)).toEqual({
			status,
			remoteMessage: remote,
		});
	});

	test("makeData drops the call arguments rustcall appends to the message", () => {
		const remote = "GL-HOOK-ERR: You are not allowed to push code to protected branches on this project.";
		const args = '\nArgs: {\n    "repoPath": "/repo"\n}';
		expect(makeData(GitErrorCode.PushDeclinedByRemoteError, INVALID_CODE, `${status}\n\n${remote}${args}`)).toEqual(
			{
				status,
				remoteMessage: remote,
			},
		);
		expect(makeData(GitErrorCode.PushDeclinedByRemoteError, INVALID_CODE, `${status}${args}`)).toEqual({
			status,
			remoteMessage: undefined,
		});
	});

	test("makeData leaves remoteMessage undefined when the server printed nothing", () => {
		expect(makeData(GitErrorCode.PushDeclinedByRemoteError, INVALID_CODE, status)).toEqual({
			status,
			remoteMessage: undefined,
		});
	});

	// The shape the rust bridges throw: the call arguments are appended to `message` for diagnostics.
	const bridgeError = (reason: string) =>
		new LibGit2Error("git (push, 1, 12, 21)", reason, 1, NET_CLASS, INVALID_CODE, "push", {
			repoPath: "/workspace/catalog",
			creds: { authorName: "Jane", authorEmail: "jane@example.com", accessToken: "<redacted>" },
		});

	test.each([
		["with a server message", `${status}\n\nGL-HOOK-ERR: protected branch`, "GL-HOOK-ERR: protected branch"],
		["without a server message", status, undefined],
	])("a declined push thrown by the bridge keeps the call arguments out of its data, %s", (_, reason, remote) => {
		const error = bridgeError(reason);

		expect(error.code).toBe(GitErrorCode.PushDeclinedByRemoteError);
		expect(error.message).toContain("jane@example.com");
		expect(error.data).toEqual({ status, remoteMessage: remote });
	});
});

describe("LibGit2Error.fromRaw — missing local repository", () => {
	// Reported from the desktop app: `git add` on a catalog whose `.git` is gone.
	// libgit2 raw values: class=Repository => 6, code=GIT_ENOTFOUND => |-3| => 3.
	const REPOSITORY_CLASS = 6;
	const NOT_FOUND_CODE = 3;

	test("a missing local repository gets its own code instead of falling through unclassified", () => {
		const message = "could not find repository at '/Users/andrey/Documents/gramax/new-catalog'";
		expect(fromRaw(1, REPOSITORY_CLASS, NOT_FOUND_CODE, message, "add")).toBe(
			GitErrorCode.LocalRepositoryNotFoundError,
		);
	});

	test("the same class/code is classified whatever command raised it", () => {
		expect(fromRaw(1, REPOSITORY_CLASS, NOT_FOUND_CODE, "could not find repository at '/tmp/x'", "status")).toBe(
			GitErrorCode.LocalRepositoryNotFoundError,
		);
	});

	test("other repository-class errors are left alone", () => {
		expect(fromRaw(1, REPOSITORY_CLASS, 0, "unborn head")).toBeUndefined();
	});
});

describe("LibGit2Error.fromRaw — unreachable server reported with class Os (#956, #838)", () => {
	// libgit2's WinHTTP transport reports a failed WinHttpSendRequest as class=Os/2, code=GIT_ERROR/|-1| => 1:
	// `git_error_set(GIT_ERROR_OS, "failed to send request")`, and git_error_set appends the Windows
	// FormatMessage text in the user's language. The unix socket stream reports a refused connection the
	// same way. The platform glue in app/resolveModule/rustcall appends the call arguments after a newline.
	const OS_CLASS = 2;
	const GENERIC_CODE = 1;
	const args = (to: string) =>
		`\nArgs: ${JSON.stringify({ repoPath: to, opts: { url: "https://gitlab.example.local/g/r.git" } }, null, 4)}`;

	test("a localized DNS failure on fetch is a connectivity error (#956)", () => {
		const message = `failed to send request: Не удается разрешить имя или адрес сервера${args("C:/Users/u/gramax")}`;
		expect(fromRaw(1, OS_CLASS, GENERIC_CODE, message, "fetch")).toBe(GitErrorCode.NetworkConntectionError);
	});

	test("a localized connect failure on clone is a connectivity error (#838)", () => {
		const message = `failed to send request: Не удается установить соединение с сервером${args("C:/Users/u/gramax")}`;
		expect(fromRaw(1, OS_CLASS, GENERIC_CODE, message, "clone")).toBe(GitErrorCode.NetworkConntectionError);
	});

	test.each([
		"failed to receive response: The server returned an invalid or unrecognized response",
		"failed to read data: The connection with the server was terminated abnormally",
		"failed to write data: The operation timed out",
		"failed to write chunk: The connection with the server was reset",
		"failed to write final chunk: The connection with the server was reset",
		"failed to connect to host: The server name or address could not be resolved",
		"failed to connect to gitlab.example.com: Connection refused",
	])("transport failure %p is a connectivity error", (reason) => {
		expect(fromRaw(1, OS_CLASS, GENERIC_CODE, `${reason}${args("/repo")}`, "push")).toBe(
			GitErrorCode.NetworkConntectionError,
		);
	});

	test.each([
		// Local filesystem failures share the class and code with the transport ones.
		"failed to open 'C:/Users/u/gramax/.git/index.lock' for writing: Отказано в доступе.",
		"could not remove directory 'C:/Users/u/gramax/.git/objects/pack': Процесс не может получить доступ к файлу",
		// A catalog named after the network: the path is part of libgit2's own text.
		"failed to stat 'C:/docs/connection-guide/.git/config'",
		// WinHTTP's own local failures: its temp file for the request body, and its setup.
		"failed to create temporary file 'C:/Users/u/AppData/Local/Temp/_git2_a1': Нет места на диске",
		"failed to read from temp file: Отказано в доступе.",
		"failed to set proxy: Неверный параметр.",
	])("local failure %p is not reported as a lost connection", (reason) => {
		expect(fromRaw(1, OS_CLASS, GENERIC_CODE, `${reason}${args("/repo")}`, "fetch")).toBeUndefined();
	});

	test("the fetch failure from the report reaches the user as the no-connection git error, not a raw dump", () => {
		// Built the way app/resolveModule/rustcall/tauri.ts builds it, then wrapped the way GitCommands.fetch does.
		const raw = new LibGit2Error(
			"git (fetch, 1, 2, 1)",
			"failed to send request: Не удается разрешить имя или адрес сервера",
			1,
			OS_CLASS,
			GENERIC_CODE,
			"fetch",
			{ repoPath: "C:/Users/u/gramax", opts: { url: "https://gitlab.example.local/g/r.git" } },
		);
		const error = getGitError(
			raw,
			{ repositoryPath: "gramax", remoteUrl: "https://gitlab.example.local" },
			"fetch",
		);

		expect(error).toBeInstanceOf(GitError);
		expect((error as GitError).props.errorCode).toBe(GitErrorCode.NetworkConntectionError);
		// `message` is the technical record for logs; the reader sees what `describeGitError` words.
		const shown = describeGitError(error as GitError);
		expect(`${shown.title}\n${shown.message}`).not.toContain("Args");
	});

	test("only the libgit2 text counts, not the call arguments appended after it", () => {
		const message = `failed to open 'C:/x/index': Отказано в доступе.${args("C:/failed to send request/gramax")}`;
		expect(fromRaw(1, OS_CLASS, GENERIC_CODE, message, "fetch")).toBeUndefined();
	});
});

describe("LibGit2Error.fromRaw — branch checked out in another worktree (#987)", () => {
	const BRANCH_CHECKED_OUT_ELSEWHERE_SUBSET = 12;
	const REPOSITORY_CLASS = 6;
	const GENERIC_CODE = 1;

	test("the refusal from checkout is classified by its subset", () => {
		expect(
			fromRaw(
				BRANCH_CHECKED_OUT_ELSEWHERE_SUBSET,
				undefined,
				undefined,
				"branch other is checked out",
				"checkout",
			),
		).toBe(GitErrorCode.BranchCheckedOutElsewhere);
	});

	test("libgit2's own text is not matched: a generic repository failure keeps the default", () => {
		const message =
			"cannot set HEAD to reference 'refs/heads/August-26' as it is the current HEAD of a linked repository.";
		expect(fromRaw(1, REPOSITORY_CLASS, GENERIC_CODE, message, "checkout")).toBeUndefined();
	});
});

describe("LibGit2Error.fromRaw — invalid path on checkout (NM-24)", () => {
	const CHECKOUT_CLASS = 20;

	test("a filename invalid on Windows (e.g. a double quote) is classified as InvalidPathError", () => {
		const message = "cannot checkout to invalid path 'docs/Шаблон \"Информация для дубля\".rtf'";
		expect(fromRaw(1, CHECKOUT_CLASS, 1, message)).toBe(GitErrorCode.InvalidPathError);
	});

	test("other checkout-class errors keep their existing classification", () => {
		expect(fromRaw(1, CHECKOUT_CLASS, 11, "conflict")).toBe(GitErrorCode.CheckoutConflictError);
	});
});

describe("isBrokenRepositoryError", () => {
	const failure = (subset: number, klass: number, code: number, reason = "failure") =>
		new LibGit2Error(`git (branch_info, ${subset}, ${klass}, ${code})`, reason, subset, klass, code, "branch_info");

	test.each([
		["bad objects found by the healthcheck", failure(3, 4, 1, "corrupted loose reference file: HEAD")],
		["an unborn branch", failure(1, 4, 9, "reference 'refs/heads/main' not found")],
		["a branch HEAD names that is no local branch", failure(1, 4, 3, "cannot locate local branch 'HEAD'")],
		["no repository at the path", failure(1, 6, 3, "could not find repository at '/tmp/x'")],
	])("%s proves the repository broken", (_, error) => {
		expect(isBrokenRepositoryError(error)).toBe(true);
	});

	test.each([
		[
			"a ref file another process holds",
			failure(1, 2, 14, "failed open - 'refs/heads/main' is locked: Permission denied"),
		],
		["a ref lock", failure(1, 4, 14, "failed to lock file 'refs/heads/main.lock' for writing")],
		[
			"a locked index",
			failure(1, 10, 14, "the index is locked; this might be due to a concurrent or crashed process"),
		],
		[
			"a corrupted ref the healthcheck did not confirm",
			failure(1, 4, 1, "corrupted loose reference file: refs/heads/main"),
		],
		["an unparsable config", failure(1, 7, 1, "failed to parse config file: missing ']' in section header")],
		[
			"an unclassified failure",
			new LibGit2Error(
				"git (branch_info, 11, undefined, undefined)",
				"lock file timed out",
				11,
				undefined,
				undefined,
			),
		],
		["a failure that is no libgit2 error", new Error("the worker is busy")],
		["nothing thrown at all", undefined],
	])("%s does not", (_, error) => {
		expect(isBrokenRepositoryError(error)).toBe(false);
	});
});

describe("LibGit2Error.fromRaw — LFS server refused access", () => {
	// Rust reports every git2-lfs error as subset 2 with no class and no code; a 401/403 from the LFS
	// endpoint is only the text `remote: access denied` (git2-lfs `RemoteError::AccessDenied`).
	const LFS_SUBSET = 2;
	const creds = { authorName: "A", authorEmail: "a@b.c", accessToken: "<redacted>", username: "git" };

	test("an image pull the LFS server refused is a permission error, as Bugsnag 6a1ef3bb reported it", () => {
		const args = {
			repoPath: "/mnt/ics-it/org-team",
			creds,
			scope: "HEAD",
			paths: ["search/new_article_0_0.png"],
			checkout: true,
			cancelToken: 0,
		};
		const error = new LibGit2Error(
			"git (pull_lfs_objects, 2, <unknown class>, <unknown code>)",
			"remote: access denied",
			LFS_SUBSET,
			undefined,
			undefined,
			"pull_lfs_objects",
			args,
		);
		expect(error.code).toBe(GitErrorCode.NotAuthorizedError);
	});

	test("a publish whose LFS upload was refused is a permission error", () => {
		// `push` uploads LFS objects before the refs (crates/git/src/actions/remote.rs), so the
		// LFS refusal reaches the user under the push command.
		const error = new LibGit2Error(
			"git (push, 2, <unknown class>, <unknown code>)",
			"remote: access denied",
			LFS_SUBSET,
			undefined,
			undefined,
			"push",
			{ repoPath: "/mnt/x/catalog", creds },
		);
		expect(error.code).toBe(GitErrorCode.NotAuthorizedError);
	});

	test("other LFS failures keep their existing classification", () => {
		expect(fromRaw(LFS_SUBSET, undefined, undefined, "remote: not found")).toBeUndefined();
		expect(fromRaw(LFS_SUBSET, undefined, undefined, "remote: checksum mismatch")).toBeUndefined();
	});

	test("the words in the call arguments do not make a git error a permission error", () => {
		const message = 'could not open file\nArgs: {"repoPath":"/remote: access denied"}';
		expect(fromRaw(1, 2, 1, message)).not.toBe(GitErrorCode.NotAuthorizedError);
	});

	test("the words in the call arguments do not make another LFS failure a permission error", () => {
		const message = 'remote: not found\nArgs: {"repoPath":"/remote: access denied"}';
		expect(fromRaw(LFS_SUBSET, undefined, undefined, message)).not.toBe(GitErrorCode.NotAuthorizedError);
	});
});

describe("LibGit2Error.fromRaw — WinHTTP and native HTTP status codes", () => {
	const HTTP_CLASS = 34;
	const GENERIC_CODE = 1;
	const args = {
		repoPath: "C:/Users/u/OneDrive/Documents/Gramax/default/untitled",
		creds: { authorName: "A", authorEmail: "a@b.c", accessToken: "<redacted>", username: "git", protocol: "http" },
		opts: { cancelToken: 0, force: false },
		lock: true,
	};

	test("a WinHTTP 404 on fetch becomes RemoteRepositoryNotFoundError instead of an unclassified crash", () => {
		const raw = new LibGit2Error(
			"git (fetch, 1, 34, 1)",
			"request failed with status code: 404",
			1,
			HTTP_CLASS,
			GENERIC_CODE,
			"fetch",
			args,
		);
		const error = getGitError(
			raw,
			{ repositoryPath: "untitled", remoteUrl: "http://127.0.0.1:3000/owner/untitled.git" },
			"fetch",
		);

		expect(raw.code).toBe(GitErrorCode.RemoteRepositoryNotFoundError);
		expect(raw.data).toEqual({ statusCode: 404 });
		expect(error).toBeInstanceOf(GitError);
		expect((error as GitError).props.errorCode).toBe(GitErrorCode.RemoteRepositoryNotFoundError);

		const shown = describeGitError(error as GitError);
		expect(shown.kind).toBe("user-action");
		expect(shown.template).toEqual({
			key: "git.error.not-found.repo.sync-message",
			values: { url: "http://127.0.0.1:3000/owner/untitled.git" },
		});
		expect(`${shown.title}\n${shown.message}`).not.toContain("Args");
	});

	test.each([
		["WinHTTP 401", "request failed with status code: 401", GitErrorCode.NotAuthorizedError],
		["WinHTTP 403", "request failed with status code: 403", GitErrorCode.NotAuthorizedError],
		["WinHTTP 404", "request failed with status code: 404", GitErrorCode.RemoteRepositoryNotFoundError],
		["WinHTTP 413", "request failed with status code: 413", GitErrorCode.ContentTooLargeError],
		["WinHTTP 422", "request failed with status code: 422", GitErrorCode.ContentTooLargeError],
		["WinHTTP 431", "request failed with status code: 431", GitErrorCode.ContentTooLargeError],
		["WinHTTP 500", "request failed with status code: 500", GitErrorCode.HttpError],
		["WinHTTP 502", "request failed with status code: 502", GitErrorCode.HttpError],
		["httpclient 401", "unexpected http status code: 401", GitErrorCode.NotAuthorizedError],
		["httpclient 403", "unexpected http status code: 403", GitErrorCode.NotAuthorizedError],
		["httpclient 404", "unexpected http status code: 404", GitErrorCode.RemoteRepositoryNotFoundError],
		["httpclient 413", "unexpected http status code: 413", GitErrorCode.ContentTooLargeError],
		["httpclient 502", "unexpected http status code: 502", GitErrorCode.HttpError],
	])("%s classifies the server HTTP status", (_, reason, expected) => {
		expect(fromRaw(1, HTTP_CLASS, GENERIC_CODE, `${reason}\nArgs: {"repoPath":"/repo"}`, "fetch")).toBe(expected);
	});

	test.each([
		["proxy 404", "proxy returned unexpected status: 404", 404],
		["proxy 403", "proxy returned unexpected status: 403", 403],
		["proxy 407", "proxy returned unexpected status: 407", 407],
		["proxy 502", "proxy returned unexpected status: 502", 502],
	])("%s is classified as HttpError with the proxy status, not a repository or auth error", (_, reason, status) => {
		const raw = new LibGit2Error("git (fetch, 1, 34, 1)", reason, 1, HTTP_CLASS, GENERIC_CODE, "fetch", args);
		expect(raw.code).toBe(GitErrorCode.HttpError);
		expect(raw.data).toEqual({ statusCode: status });
	});

	test("HttpError records the status parsed from libgit2's message when rawCode is generic", () => {
		expect(makeData(GitErrorCode.HttpError, GENERIC_CODE, "request failed with status code: 503")).toEqual({
			statusCode: 503,
		});
		expect(makeData(GitErrorCode.HttpError, GENERIC_CODE, "unexpected http status code: 500")).toEqual({
			statusCode: 500,
		});
	});

	test.each([
		["non-HTTP class OS", OS_CLASS, "request failed with status code: 404"],
		["non-HTTP class Net", 12, "unexpected http status code: 404"],
		["status only inside Args", HTTP_CLASS, 'some failure\nArgs: {"msg":"request failed with status code: 404"}'],
		["2xx status", HTTP_CLASS, "request failed with status code: 200"],
		["out-of-range status", HTTP_CLASS, "request failed with status code: 999"],
		["malformed status", HTTP_CLASS, "request failed with status code: 404 extra"],
	])("does not classify %s as a server HTTP status error", (_, klass, message) => {
		expect(fromRaw(1, klass, GENERIC_CODE, message, "fetch")).toBeUndefined();
	});
});

describe("LibGit2Error.fromRaw — no merge base found", () => {
	const MERGE_CLASS = 22;
	const NOT_FOUND_CODE = 3;

	test.each([
		["count_changed_files", "no merge base found", "count_changed_files"],
		[
			"count_changed_files with args",
			'no merge base found\nArgs: {"repoPath":"/mnt/rshb/debit-card-products","searchIn":""}',
			"count_changed_files",
		],
		[
			"merge_as_normal wrapped message",
			"tried to merge theirs branch origin/master (oid 111) into master (oid 222) but ancestor was not found\noriginal git error: no merge base found; class=Merge (22); code=NotFound (-3)",
			"merge",
		],
	])("classifies %s as NoMergeBaseError", (_, message, command) => {
		expect(fromRaw(1, MERGE_CLASS, NOT_FOUND_CODE, message, command)).toBe(GitErrorCode.NoMergeBaseError);
	});

	test.each([
		["phrase only inside Args", 1, MERGE_CLASS, NOT_FOUND_CODE, 'merge failed\nArgs: {"path":"no merge base"}'],
		["different libgit2 class", 1, OS_CLASS, NOT_FOUND_CODE, "no merge base found"],
		["different libgit2 code", 1, MERGE_CLASS, 1, "no merge base found"],
	])("does not classify %s as NoMergeBaseError", (_, subset, klass, code, message) => {
		expect(fromRaw(subset, klass, code, message)).not.toBe(GitErrorCode.NoMergeBaseError);
	});

	test("healthcheck failure (subset 3) still wins over merge class/code", () => {
		expect(fromRaw(3, MERGE_CLASS, NOT_FOUND_CODE, "no merge base found")).toBe(GitErrorCode.HealthcheckFailed);
	});
});
