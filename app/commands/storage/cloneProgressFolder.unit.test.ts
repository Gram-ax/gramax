import Path from "@core/FileProvider/Path/Path";
import cancelClone from "./cancelClone";
import getCloneProgress from "./getCloneProgress";

const workspace = {
	path: () => "/ws",
	folderOf: (name: string) => (name === "kb" ? new Path(".tools/kb") : undefined),
	getFileStructure: () => "fs",
};

describe("Clone progress of a catalog whose folder differs from its name", () => {
	test("is read and cancelled at the folder the catalog is cloned into", async () => {
		const rp = { getCloneProgress: jest.fn(), cancelClone: jest.fn() };
		const app = { wm: { current: () => workspace, currentOrDefault: async () => workspace }, rp };
		Reflect.set(getCloneProgress, "_app", app);
		Reflect.set(cancelClone, "_app", app);

		await getCloneProgress.do({ path: new Path("kb") });
		await cancelClone.do({ path: new Path("kb") });
		await getCloneProgress.do({ path: new Path("docs") });

		expect(rp.getCloneProgress.mock.calls.map(([path]) => path.value)).toEqual(["/ws/.tools/kb", "/ws/docs"]);
		expect(rp.cancelClone).toHaveBeenCalledWith("fs", new Path(".tools/kb"));
	});
});
