import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import ResourceTrash from "./ResourceTrash";

const NOW = 1_800_000_000_000;
const DAY_OLD = `.workspace/trash/${NOW - 25 * 60 * 60 * 1000}-1-abcdefgh`;

/** A workspace of text files kept in memory, by their paths. */
const workspaceOf = (files: Record<string, string>) => {
	const under = (dir: string) => Object.keys(files).filter((path) => path.startsWith(`${dir}/`));
	const fp = {
		exists: async (path: Path) => path.value in files || under(path.value).length > 0,
		getStat: async (path: Path) => ({ isFile: () => path.value in files }),
		getItems: async (dir: Path) => {
			const names = new Set(under(dir.value).map((path) => path.slice(dir.value.length + 1).split("/")[0]));
			return [...names].map((name) => {
				const path = dir.join(new Path(name));
				return { name, path, type: path.value in files ? "file" : "dir" };
			});
		},
		read: async (path: Path) => files[path.value],
		move: async (from: Path, to: Path) => {
			files[to.value] = files[from.value];
			delete files[from.value];
		},
		delete: async (path: Path) => {
			for (const file of [path.value, ...under(path.value)]) delete files[file];
		},
	};
	return fp as unknown as FileProvider;
};

describe("a file that outlived its day in the trash", () => {
	test("comes back when an article of its folder still names it", async () => {
		const files = { "docs/article.md": '<video path="./clip.mp4" />', [`${DAY_OLD}/docs/clip.mp4`]: "video" };

		await new ResourceTrash(workspaceOf(files)).sweep(NOW);

		expect(files).toEqual({ "docs/article.md": '<video path="./clip.mp4" />', "docs/clip.mp4": "video" });
	});

	test("is removed when the articles of its folder only name files whose names contain its name", async () => {
		const article = '<video path="./data.mp4" /> <video path="./a.mp4.bak" />';
		const files = { "docs/article.md": article, [`${DAY_OLD}/docs/a.mp4`]: "video" };

		await new ResourceTrash(workspaceOf(files)).sweep(NOW);

		expect(files).toEqual({ "docs/article.md": article });
	});
});
