import groupServiceFiles, { groupServiceChangedFiles } from "@ext/git/core/GitDiffItemCreator/groupServiceFiles";
import t from "@ext/localization/locale/translate";
import type { DiffResource } from "@ext/VersionControl/model/Diff";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

const file = (path: string): DiffResource => ({
	type: "resource",
	filePath: { path, oldPath: path },
	status: FileStatus.modified,
	title: path.split("/").pop(),
	isChanged: true,
	isLfs: false,
	size: 0,
});

const settingsFiles = { docRootPath: ".doc-root.yaml", logos: ["logo.svg", "logo_dark.png"] };

const rows = (resources: DiffResource[]) =>
	resources.map((row) => ({
		path: row.filePath.path,
		title: row.title,
		files: row.resources?.map((owned) => ({ path: owned.filePath.path, title: owned.title })),
	}));

describe("groupServiceFiles", () => {
	test("puts what the settings window writes under the doc-root row named as the window", () => {
		const grouped = groupServiceFiles(
			[
				file("logo.svg"),
				file(".gitattributes"),
				file(".doc-root.yaml"),
				file("logo_dark.png"),
				file(".icons/rocket.svg"),
				file(".gramax/views/by-status.yaml"),
			],
			settingsFiles,
		);

		expect(rows(grouped)).toEqual([
			{
				path: ".doc-root.yaml",
				title: t("forms.catalog-edit-props.name"),
				files: [
					{ path: "logo.svg", title: "logo.svg" },
					{ path: ".gitattributes", title: ".gitattributes" },
					{ path: "logo_dark.png", title: "logo_dark.png" },
					{ path: ".icons/rocket.svg", title: ".icons/rocket.svg" },
					{ path: ".gramax/views/by-status.yaml", title: ".gramax/views/by-status.yaml" },
				],
			},
		]);
		expect(grouped[0].serviceGroup).toBe("catalog-settings");
	});

	test("lets the first changed settings file stand for the row when the doc-root did not change", () => {
		const grouped = groupServiceFiles([file("logo.svg"), file(".icons/rocket.svg")], settingsFiles);

		expect(rows(grouped)).toEqual([
			{
				path: "logo.svg",
				title: t("forms.catalog-edit-props.name"),
				files: [{ path: ".icons/rocket.svg", title: ".icons/rocket.svg" }],
			},
		]);
	});

	test("finds the settings files next to a doc-root in a subfolder, and no other folder's doc-root", () => {
		const grouped = groupServiceFiles(
			[
				file("docs/.doc-root.yaml"),
				file("docs/logo.svg"),
				file("docs/.icons/star.svg"),
				file("docs/.gitattributes"),
				file("logo.svg"),
				file("examples/.doc-root.yaml"),
				file(".gramax/views/by-status.yaml"),
			],
			{ ...settingsFiles, docRootPath: "docs/.doc-root.yaml" },
		);

		expect(rows(grouped)).toEqual([
			{ path: "logo.svg", title: "logo.svg", files: undefined },
			{ path: "examples/.doc-root.yaml", title: ".doc-root.yaml", files: undefined },
			{
				path: "docs/.doc-root.yaml",
				title: t("forms.catalog-edit-props.name"),
				files: [
					{ path: "docs/logo.svg", title: "docs/logo.svg" },
					{ path: "docs/.icons/star.svg", title: "docs/.icons/star.svg" },
					{ path: "docs/.gitattributes", title: "docs/.gitattributes" },
					{ path: ".gramax/views/by-status.yaml", title: ".gramax/views/by-status.yaml" },
				],
			},
		]);
	});

	test("leaves git's own files and files no article uses as they are", () => {
		const grouped = groupServiceFiles(
			[file(".gitignore"), file(".gitmodules"), file("images/orphan.png"), file("logos/logo.svg")],
			settingsFiles,
		);

		expect(rows(grouped).map((row) => row.title)).toEqual([".gitignore", ".gitmodules", "orphan.png", "logo.svg"]);
		expect(grouped.every((row) => !row.resources)).toBe(true);
	});

	test("leaves an article's image named as a logo, and takes a deleted logo the props no longer name", () => {
		const grouped = groupServiceFiles(
			[file(".doc-root.yaml"), file("logo.png"), { ...file("logo_dark.svg"), status: FileStatus.delete }],
			settingsFiles,
		);

		expect(rows(grouped)).toEqual([
			{ path: "logo.png", title: "logo.png", files: undefined },
			{
				path: ".doc-root.yaml",
				title: t("forms.catalog-edit-props.name"),
				files: [{ path: "logo_dark.svg", title: "logo_dark.svg" }],
			},
		]);
	});

	test("puts closed merge requests under the merge request row", () => {
		const grouped = groupServiceFiles(
			[file(".gramax/mr/archive/us-old.yaml"), file(".gramax/mr/open.yaml")],
			settingsFiles,
		);

		expect(rows(grouped)).toEqual([
			{
				path: ".gramax/mr/open.yaml",
				title: t("git.merge-requests.name"),
				files: [{ path: ".gramax/mr/archive/us-old.yaml", title: ".gramax/mr/archive/us-old.yaml" }],
			},
		]);
		expect(grouped[0].serviceGroup).toBe("merge-request");
		expect(grouped[0].resources[0].serviceGroup).toBeUndefined();
	});
});

describe("groupServiceChangedFiles", () => {
	test("names a commit's settings files once, as the catalog settings, where the first of them stood", () => {
		const changed = groupServiceChangedFiles(
			[
				{ path: "logo_dark.png" },
				{ path: "install.md", title: "Установка" },
				{ path: ".doc-root.yaml" },
				{ path: ".gitattributes" },
				{ path: ".gramax/mr/archive/us-old.yaml" },
				{ path: "images/orphan.png" },
			],
			settingsFiles,
		);

		expect(changed).toEqual([
			{ path: "logo_dark.png", title: t("forms.catalog-edit-props.name") },
			{ path: "install.md", title: "Установка" },
			{ path: ".gramax/mr/archive/us-old.yaml", title: t("git.merge-requests.name") },
			{ path: "images/orphan.png" },
		]);
	});

	test("takes a logo the catalog no longer names for a settings file, since a commit's own props are not read", () => {
		const changed = groupServiceChangedFiles([{ path: ".doc-root.yaml" }, { path: "logo.png" }], settingsFiles);

		expect(changed).toEqual([{ path: ".doc-root.yaml", title: t("forms.catalog-edit-props.name") }]);
	});
});
