import { type Environment, getExecutingEnvironment } from "@app/resolveModule/env";
import Path from "@core/FileProvider/Path/Path";
import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import { getRenderSrc } from "@ext/markdown/elements/image/edit/model/imageToken";
import { type ExtendedWindow, InitialDataKeys } from "../../../../../../../apps/cli/src/logic/initialDataUtils/types";

// Modules read the environment as they load, before any case sets its own.
jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(() => "docportal"),
}));

const runIn = (env: Environment) => jest.mocked(getExecutingEnvironment).mockReturnValue(env);

/** An article in `<folder>/guide` of a catalog kept in `folder` and called `basePath` in the build. */
const contextOf = (folder: string, basePath = folder) =>
	({
		getCatalog: () => ({
			basePath: new Path(basePath),
			getRootCategory: () => ({ folderPath: new Path(folder) }),
		}),
		getResourceManager: () => ({ getAbsolutePath: (path: Path) => new Path([folder, "guide"]).join(path) }),
	}) as unknown as PrivateParserContext;

afterEach(() => {
	delete (window as ExtendedWindow)[InitialDataKeys.VERSION_PREFIX];
});

describe("getRenderSrc of a static site", () => {
	it("leads to the picture in the browser of the unversioned site", () => {
		runIn("static");
		expect(getRenderSrc(contextOf("docs"), "./img.png")).toBe("docs/guide/img.png");
	});

	it("leads into the directory of the version the page belongs to in the browser", () => {
		runIn("static");
		(window as ExtendedWindow)[InitialDataKeys.VERSION_PREFIX] = "versions/v1";
		expect(getRenderSrc(contextOf("docs"), "./img.png")).toBe("versions/v1/docs/guide/img.png");
	});

	it("gives the browser the path the build rendered the version's page with", () => {
		runIn("cli");
		const built = getRenderSrc(contextOf("versions/v1/docs"), "./img.png");

		runIn("static");
		(window as ExtendedWindow)[InitialDataKeys.VERSION_PREFIX] = "versions/v1";
		expect(getRenderSrc(contextOf("docs"), "./img.png")).toBe(built);
	});
});
