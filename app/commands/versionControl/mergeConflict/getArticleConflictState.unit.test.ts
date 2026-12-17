import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import type { ArticleConflictRecord } from "@ext/git/core/GitConflict/model/ArticleConflict";
import getArticleConflictState from "./getArticleConflictState";

const root = new Path("article-conflict-state-test");
const REPO_PATH = "article.md";

const memoryFileProvider = () => {
	const files = new Map<string, string>();
	return {
		delete: async (file: Path) => void files.delete(file.value),
		exists: async (file: Path) => files.has(file.value),
		read: async (file: Path) => {
			const content = files.get(file.value);
			if (content !== undefined) return content;
			throw Object.assign(new Error("not found"), { code: "NotFound" });
		},
		move: async (from: Path, to: Path) => {
			files.set(to.value, files.get(from.value)!);
			files.delete(from.value);
		},
		write: async (file: Path, content: string | Buffer) => void files.set(file.value, content.toString()),
	} as FileProvider;
};

const incomingCommit = {
	authorEmail: "incoming@example.com",
	authorName: "Incoming Author",
	oid: "commit-oid",
	timestamp: 1_789_718_400,
};

const record = (): ArticleConflictRecord => ({
	base: { oid: "base-oid", path: REPO_PATH },
	incoming: { oid: "incoming-oid", path: REPO_PATH },
	incomingCommit,
	mineFallback: { oid: "mine-oid", path: REPO_PATH },
	operationId: "operation-1",
	path: REPO_PATH,
	properties: [{ incoming: "Theirs", key: "title", mine: "Mine" }],
	unresolvedCount: 1,
});

const setup = async ({
	withRecord = true,
	movedFrom = null,
	deletedHere = false,
}: {
	withRecord?: boolean;
	movedFrom?: string;
	deletedHere?: boolean;
} = {}) => {
	const manifest = new ConflictManifestProvider(root, memoryFileProvider());
	if (withRecord) await manifest.saveConflict(deletedHere ? { ...record(), mineFallback: null } : record());
	if (movedFrom) await manifest.recordMoves([{ oldPath: movedFrom, path: REPO_PATH }]);
	const catalog = {
		findItemByItemPath: () => ({ ref: { path: new Path(REPO_PATH) }, type: ItemType.article }),
		getRepositoryRelativePath: () => new Path(REPO_PATH),
		repo: { conflictManifest: manifest },
	};

	Reflect.set(getArticleConflictState, "_app", { wm: { current: () => ({ getCatalog: async () => catalog }) } });
};

const call = () =>
	getArticleConflictState.do({ articlePath: new Path(REPO_PATH), catalogName: "docs", ctx: {} as never });

describe("getArticleConflictState", () => {
	test("names both values and whose version is on offer", async () => {
		await setup();

		expect(await call()).toEqual({
			deleteOnFinish: false,
			deletionKept: false,
			disputes: [{ incoming: "Theirs", key: "title", mine: "Mine" }],
			incomingCommit,
			incomingDeleted: false,
			incomingSource: { commitOid: "commit-oid", path: REPO_PATH },
			mineDeleted: false,
			move: null,
			placement: null,
		});
	});

	test("says the article was deleted here when only the incoming side is left", async () => {
		await setup({ deletedHere: true });

		expect(await call()).toMatchObject({ incomingDeleted: false, mineDeleted: true });
	});

	test("gives nothing for an article with no conflict record", async () => {
		await setup({ withRecord: false });

		expect(await call()).toBeNull();
	});

	test("says where an article with nothing in dispute came from", async () => {
		await setup({ movedFrom: "old/article.md", withRecord: false });

		expect(await call()).toEqual({
			deleteOnFinish: false,
			deletionKept: false,
			disputes: [],
			incomingCommit: null,
			incomingDeleted: false,
			incomingSource: null,
			mineDeleted: false,
			move: { oldPath: "old/article.md", path: REPO_PATH },
			placement: null,
		});
	});
});
