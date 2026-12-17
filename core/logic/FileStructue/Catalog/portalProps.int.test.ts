/**
 * @jest-environment node
 */

import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import FileStructure from "@core/FileStructue/FileStructure";
import type CatalogEditProps from "@ext/catalog/actions/propsEditor/model/CatalogEditProps";

const dfp = new DiskFileProvider(__dirname);
const fp = MountFileProvider.fromDefault(new Path(__dirname));
const ROOT = "testPortalProps";
const yamlOf = (name: string) => dfp.read(new Path([ROOT, name, ".doc-root.yaml"]));

describe("portal props in .doc-root.yaml", () => {
	beforeEach(async () => {
		await dfp.mkdir(new Path(ROOT));
	});

	afterEach(async () => {
		await dfp.delete(new Path(ROOT));
	});

	test("a catalog without the group carries no portal key", async () => {
		const catalog = await new FileStructure(fp, false).createCatalog({ url: `${ROOT}/plain`, title: "Plain" });

		expect(catalog.props.portal).toBeUndefined();
		expect(await yamlOf("plain")).not.toContain("portal");
	});

	test("only the switches that are off are written", async () => {
		const fs = new FileStructure(fp, false);
		const catalog = await fs.createCatalog({ url: `${ROOT}/off`, title: "Off" });

		await catalog.updateProps({ portal: { rating: false, download: false } } as CatalogEditProps, null);

		const yaml = await yamlOf("off");
		expect(yaml).toContain("portal:\n  rating: false\n  download: false\n");
		expect(yaml).not.toContain("comments");
	});

	test("clearing the group removes it from the file", async () => {
		const fs = new FileStructure(fp, false);
		const catalog = await fs.createCatalog({ url: `${ROOT}/cleared`, title: "Cleared" });
		await catalog.updateProps({ portal: { rating: false } } as CatalogEditProps, null);

		await catalog.updateProps({ portal: null } as CatalogEditProps, null);

		expect(await yamlOf("cleared")).not.toContain("portal");
	});

	test("a group written by hand is read back into the catalog props", async () => {
		await dfp.mkdir(new Path([ROOT, "by-hand"]));
		await dfp.write(new Path([ROOT, "by-hand", ".doc-root.yaml"]), "title: By hand\nportal:\n  comments: false\n");

		const entry = await new FileStructure(fp, false).getCatalogEntryByPath(new Path([ROOT, "by-hand"]));

		expect(entry.props.portal).toEqual({ comments: false });
	});
});
