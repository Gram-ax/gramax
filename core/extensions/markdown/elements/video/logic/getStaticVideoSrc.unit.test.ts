import { type Environment, getExecutingEnvironment } from "@app/resolveModule/env";
import Path from "@core/FileProvider/Path/Path";
import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import getStaticVideoSrc from "@ext/markdown/elements/video/logic/getStaticVideoSrc";
import getVideoCoverSrc from "@ext/markdown/elements/video/logic/getVideoCoverSrc";
import {
	type DirectoryInfoBasic,
	type ExtendedWindow,
	InitialDataKeys,
} from "../../../../../../apps/cli/src/logic/initialDataUtils/types";

// Modules read the environment as they load, before any case sets its own.
jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(() => "docportal"),
}));

const runIn = (env: Environment) => jest.mocked(getExecutingEnvironment).mockReturnValue(env);

beforeEach(() => runIn("static"));

const contextOf = (folder: string, basePath = folder) =>
	({
		getCatalog: () => ({
			basePath: new Path(basePath),
			getRootCategory: () => ({ folderPath: new Path(folder) }),
		}),
		getResourceManager: () => ({ getAbsolutePath: (path: Path) => new Path([folder, "guide"]).join(path) }),
	}) as unknown as PrivateParserContext;

const ship = (...files: string[]) => {
	const tree: DirectoryInfoBasic = { type: "dir", name: "docs", children: [] };
	for (const file of files) {
		const parts = file.split("/");
		let dir = tree;
		for (const name of parts.slice(0, -1)) {
			let next = dir.children.find((child): child is DirectoryInfoBasic => child.name === name);
			if (!next) {
				next = { type: "dir", name, children: [] };
				dir.children.push(next);
			}
			dir = next;
		}
		dir.children.push({ type: "file", name: parts.at(-1) });
	}
	(window as ExtendedWindow)[InitialDataKeys.DIRECTORY] = tree;
};

afterEach(() => {
	delete (window as ExtendedWindow)[InitialDataKeys.DIRECTORY];
	delete (window as ExtendedWindow)[InitialDataKeys.VERSION_PREFIX];
});

describe("getStaticVideoSrc in the browser of a static site", () => {
	it("encodes the file's path for the URL", () => {
		ship("docs/guide/my clip#1.mp4");
		expect(getStaticVideoSrc(contextOf("docs"), "./my clip#1.mp4")).toBe("docs/guide/my%20clip%231.mp4");
	});
});

describe("getVideoCoverSrc on a static site", () => {
	it("encodes a shipped cover's path for the URL", () => {
		ship("docs/guide/shot #1.png", "docs/guide/50%.png");
		expect(getVideoCoverSrc(contextOf("docs"), "./shot #1.png")).toBe("docs/guide/shot%20%231.png");
		expect(getVideoCoverSrc(contextOf("docs"), "./50%.png")).toBe("docs/guide/50%25.png");
	});

	it("gives a cover the build did not ship no address", () => {
		ship("docs/guide/clip.mp4");
		expect(getVideoCoverSrc(contextOf("docs"), "./shot.png")).toBeNull();
	});
});
