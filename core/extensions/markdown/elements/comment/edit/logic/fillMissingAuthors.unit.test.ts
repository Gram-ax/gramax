import { createEventEmitter, type Event } from "@core/Event/EventEmitter";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type CatalogEvents from "@core/FileStructue/Catalog/CatalogEvents";
import type FileStructure from "@core/FileStructue/FileStructure";
import CommentProvider from "@ext/markdown/elements/comment/edit/logic/CommentProvider";
import type { AuthoredCommentsByAuthor } from "@ext/markdown/elements/comment/edit/logic/stores/CommentsStore";
import * as yaml from "js-yaml";

const ARTICLE = new Path("notes/article.md");
const COMMENTS = "notes/article.comments.yaml";
const USER = { mail: "andrey@example.com", name: "Андрей Ласточкин" };

type FileStructureCreateEvent = Event<"before-item-create", { mutableItem: { item: unknown } }>;

const withFiles = (files: Record<string, string>, { useCache = false } = {}) => {
	const written: string[] = [];
	const fp = {
		rootPath: new Path("/workspace"),
		exists: jest.fn(async (path: Path) => path.value in files),
		read: jest.fn(async (path: Path) => files[path.value]),
		write: jest.fn(async (path: Path, content: string) => {
			written.push(path.value);
			files[path.value] = content;
		}),
		delete: jest.fn(async () => undefined),
	} as unknown as FileProvider;

	const events = createEventEmitter<CatalogEvents>();
	const catalog = {
		name: "notes",
		events,
		getContentItems: () => [{ ref: { path: ARTICLE } }],
	} as unknown as Catalog;

	const fs = { events: createEventEmitter<FileStructureCreateEvent>() } as unknown as FileStructure;
	const provider = new CommentProvider(fp, fs, catalog, useCache);
	const read = () => yaml.load(files[COMMENTS]) as Record<string, { comment?: { user?: { name: string } } }>;
	const deleted = () => (fp.delete as jest.Mock).mock.calls.map(([path]: [Path]) => path.value);

	return { provider, catalog, files, written, read, deleted };
};

const collectorOf = (provider: CommentProvider) =>
	jest.spyOn(
		provider as unknown as Record<string, () => Promise<AuthoredCommentsByAuthor>>,
		"_collectCommentsByAuthors",
	);

const unsigned = yaml.dump({
	"1": { comment: { dateTime: "2026-09-01T09:00:00.000Z", content: "Без аккаунта" }, answers: [] },
});

describe("a comment left before an account appeared gets its name later", () => {
	test("the comment is signed with the account that appeared", async () => {
		const t = withFiles({ [COMMENTS]: unsigned });

		await t.provider.fillMissingAuthors(USER);

		expect(t.read()["1"].comment.user).toEqual(USER);
	});

	test("the name arrives through the catalog event, not only through a direct call", async () => {
		const t = withFiles({ [COMMENTS]: unsigned });

		await t.catalog.events.emit("author-resolved", { catalog: t.catalog, user: { ...USER, id: USER.mail } });

		expect(t.read()["1"].comment.user).toEqual(USER);
	});

	test("answers are signed as well as the comment itself", async () => {
		const t = withFiles({
			[COMMENTS]: yaml.dump({
				"1": {
					comment: { dateTime: "2026-09-01T09:00:00.000Z", content: "Вопрос" },
					answers: [{ dateTime: "2026-09-01T09:05:00.000Z", content: "Ответ" }],
				},
			}),
		});

		await t.provider.fillMissingAuthors(USER);

		const block = t.read()["1"] as { answers: { user: unknown }[] };
		expect(block.answers[0].user).toEqual(USER);
	});

	test("a comment that already carries a name keeps it", async () => {
		const other = { mail: "nikita@example.com", name: "Никита Воронов" };
		const t = withFiles({
			[COMMENTS]: yaml.dump({
				"1": { comment: { dateTime: "2026-09-01T09:00:00.000Z", content: "Чужой", user: other } },
			}),
		});

		await t.provider.fillMissingAuthors(USER);

		expect(t.read()["1"].comment.user).toEqual(other);
		expect(t.written).toEqual([]);
	});

	test("a second pass writes nothing, so a run that died halfway is simply finished by the next one", async () => {
		const t = withFiles({ [COMMENTS]: unsigned });

		await t.provider.fillMissingAuthors(USER);
		const afterFirst = [...t.written];
		await t.provider.fillMissingAuthors(USER);

		expect(t.written).toEqual(afterFirst);
	});

	test("a file that does not parse is left alone instead of being emptied", async () => {
		const broken = "'1':\n  comment:\n    content: Один комментарий: сломанный\n   answers: []\n";
		const t = withFiles({ [COMMENTS]: broken });

		await t.provider.fillMissingAuthors(USER);

		expect(t.files[COMMENTS]).toEqual(broken);
		expect(t.written).toEqual([]);
	});

	test("without an account there is nobody to sign with, so nothing is written", async () => {
		const t = withFiles({ [COMMENTS]: unsigned });

		await t.provider.fillMissingAuthors({ mail: "", name: "" });

		expect(t.written).toEqual([]);
	});

	test("signing drops both comment caches, which counted the comment under the empty author", async () => {
		const t = withFiles(
			{
				[COMMENTS]: unsigned,
				".storage/notes/comments-count.json": "{}",
				".storage/notes/comments-search.json": "{}",
			},
			{ useCache: true },
		);

		await t.provider.fillMissingAuthors(USER);

		expect(t.deleted()).toEqual(
			expect.arrayContaining([
				expect.stringMatching(/comments-count\.json$/),
				expect.stringMatching(/comments-search\.json$/),
			]),
		);
	});

	test("a pass that signs nothing leaves the caches alone", async () => {
		const other = { mail: "nikita@example.com", name: "Никита Воронов" };
		const t = withFiles(
			{
				[COMMENTS]: yaml.dump({
					"1": { comment: { dateTime: "2026-09-01T09:00:00.000Z", content: "Чужой", user: other } },
				}),
			},
			{ useCache: true },
		);

		await t.provider.fillMissingAuthors(USER);

		expect(t.deleted()).toEqual([]);
	});
});

describe("the by-authors query signs what it finds unsigned once the account is known", () => {
	const counted = (mail: string): AuthoredCommentsByAuthor => ({
		[mail]: { total: 1, pathnames: { "/notes/article": ["1"] } },
	});

	test("unsigned comments are signed and counted again under the account", async () => {
		const t = withFiles({ [COMMENTS]: unsigned });
		const collect = collectorOf(t.provider)
			.mockResolvedValueOnce(counted(""))
			.mockResolvedValueOnce(counted(USER.mail));

		const result = await t.provider.getCommentsByAuthors(null, null, null, USER);

		expect(Object.keys(result)).toEqual([USER.mail]);
		expect(t.read()["1"].comment.user).toEqual(USER);
		expect(collect).toHaveBeenCalledTimes(2);
	});

	test("without an account the count comes back as it is and nothing is written", async () => {
		const t = withFiles({ [COMMENTS]: unsigned });
		collectorOf(t.provider).mockResolvedValue(counted(""));

		const result = await t.provider.getCommentsByAuthors(null, null, null, null);

		expect(Object.keys(result)).toEqual([""]);
		expect(t.written).toEqual([]);
	});

	test("with nothing unsigned the account is not asked to sign", async () => {
		const t = withFiles({ [COMMENTS]: unsigned });
		const collect = collectorOf(t.provider).mockResolvedValue(counted(USER.mail));

		await t.provider.getCommentsByAuthors(null, null, null, USER);

		expect(collect).toHaveBeenCalledTimes(1);
		expect(t.written).toEqual([]);
	});
});
