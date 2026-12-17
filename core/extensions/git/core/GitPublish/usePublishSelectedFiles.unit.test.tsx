import type { DiffFlattenTreeAnyItem, DiffTree } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import type { DiffResource } from "@ext/VersionControl/model/Diff";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { act, renderHook } from "@testing-library/react";
import usePublishSelectedFiles from "./usePublishSelectedFiles";

const resource = (path: string, parent?: string, oldPath = path): DiffResource => ({
	type: "resource",
	status: oldPath === path ? FileStatus.new : FileStatus.rename,
	title: path,
	filePath: { path, oldPath },
	parentPath: parent && { path: parent },
	isChanged: true,
	isLfs: true,
	size: 1024,
});

const resourceRow = (file: DiffResource, indent: number): DiffFlattenTreeAnyItem => ({
	type: "resource",
	name: file.title,
	filepath: { new: file.filePath.path, old: file.filePath.oldPath },
	parentPath: file.parentPath,
	overview: { status: file.status, added: 0, removed: 0, isLfs: file.isLfs, size: file.size },
	isChanged: true,
	indent,
	hasChilds: false,
});

const article = (
	path: string,
	indent: number,
	resources: DiffResource[],
	status: FileStatus = FileStatus.new,
): DiffFlattenTreeAnyItem => ({
	type: "item",
	name: path,
	logicpath: path,
	filepath: { new: path, old: path },
	overview: { status, added: 0, removed: 0, isLfs: false, size: 50 },
	isChanged: true,
	resources,
	indent,
	hasChilds: resources.length > 0,
});

const section = "section/_index.md";
const child = "section/child.md";
const cover = resource("section/cover.png", section, "section/old-cover.png");
const attachment = resource("section/attachment.bin", child);
const sharedPath = "section/shared.bin";
const sectionShared = resource(sharedPath, section);
const childShared = resource(sharedPath, child);
const standalone = resource("standalone.zip");
const diffTree: DiffTree = {
	data: [
		article(section, 0, [cover, sectionShared]),
		article(child, 1, [attachment, childShared]),
		resourceRow(attachment, 2),
		resourceRow(childShared, 2),
		resourceRow(cover, 1),
		resourceRow(sectionShared, 1),
		resourceRow(standalone, 0),
	],
	overview: {},
};

it("publishes the section's own attachments without attachments of its unselected child", () => {
	const { result } = renderHook(() => usePublishSelectedFiles({ diffTree }));
	act(() => result.current.selectAll(false));
	act(() => result.current.selectFile(section, true));

	expect(result.current.selectedFiles).toEqual(
		new Set([section, cover.filePath.path, cover.filePath.oldPath, sharedPath]),
	);
	expect(result.current.isSelected(attachment.filePath.path)).toBe(false);
});

it("includes a shared attachment when only its second article is selected", () => {
	const { result } = renderHook(() => usePublishSelectedFiles({ diffTree }));
	act(() => result.current.selectAll(false));
	act(() => result.current.selectFile(child, true));
	act(() => result.current.selectFile(standalone.filePath.path, true));

	expect(result.current.selectedFiles).toEqual(
		new Set([child, attachment.filePath.path, sharedPath, standalone.filePath.path]),
	);
	expect(result.current.isSelected(sharedPath)).toBe(true);
});

describe("the catalog settings row", () => {
	const settingsFile = (path: string): DiffFlattenTreeAnyItem =>
		Object.assign(resourceRow(resource(path), 1), { ownerPath: ".doc-root.yaml" });
	const settingsTree: DiffTree = {
		data: [
			article("install.md", 0, []),
			resourceRow(resource(".doc-root.yaml"), 0),
			settingsFile("logo.svg"),
			settingsFile(".gitattributes"),
		],
		overview: {},
	};

	it("publishes the settings files with their settings row and only with it", () => {
		const { result } = renderHook(() => usePublishSelectedFiles({ diffTree: settingsTree }));

		expect(result.current.selectedFiles).toEqual(
			new Set(["install.md", ".doc-root.yaml", "logo.svg", ".gitattributes"]),
		);

		act(() => result.current.selectFile(".doc-root.yaml", false));

		expect(result.current.selectedFiles).toEqual(new Set(["install.md"]));
		expect(result.current.isSelected("logo.svg")).toBe(false);
	});

	it("does not let a settings file be picked on its own", () => {
		const { result } = renderHook(() => usePublishSelectedFiles({ diffTree: settingsTree }));

		act(() => result.current.selectAll(false));
		act(() => result.current.selectFile("logo.svg", true));

		expect(result.current.selectedFiles.size).toBe(0);
	});

	it("publishes both paths of a settings file renamed under its row", () => {
		const renamed = Object.assign(resourceRow(resource("logo-new.svg", undefined, "logo.svg"), 1), {
			ownerPath: ".doc-root.yaml",
		});
		const tree: DiffTree = { data: [resourceRow(resource(".doc-root.yaml"), 0), renamed], overview: {} };
		const { result } = renderHook(() => usePublishSelectedFiles({ diffTree: tree }));

		expect(result.current.selectedFiles).toEqual(new Set([".doc-root.yaml", "logo-new.svg", "logo.svg"]));
	});
});

it("excludes conflictPaths and their colliding siblings from auto-selection while allowing explicit selectAll", () => {
	const siblingTree: DiffTree = {
		data: [article("guide.md", 0, []), article("other.md", 0, [])],
		overview: {},
	};
	const { result, rerender } = renderHook(
		({ conflictPaths }: { conflictPaths?: Iterable<string> }) =>
			usePublishSelectedFiles({ diffTree: siblingTree, conflictPaths }),
		{ initialProps: { conflictPaths: undefined as Iterable<string> | undefined } },
	);

	expect(result.current.selectedFiles).toEqual(new Set(["guide.md", "other.md"]));
	expect(result.current.isSelectedAll).toBe(true);

	rerender({ conflictPaths: new Set(["guide/_index.md"]) });

	expect(result.current.selectedFiles).toEqual(new Set(["other.md"]));
	expect(result.current.isSelectedAll).toBe(false);
	expect(result.current.isSelected("guide.md")).toBe(false);
	expect(result.current.isSelected("other.md")).toBe(true);

	act(() => result.current.selectAll(true));
	expect(result.current.isSelectedAll).toBe(true);
	expect(result.current.selectedFiles).toEqual(new Set(["guide.md", "other.md"]));

	act(() => result.current.selectAll(false));
	expect(result.current.isSelectedAll).toBe(false);
	expect(result.current.selectedFiles).toEqual(new Set());

	act(() => result.current.selectFile("guide.md", true));
	expect(result.current.isSelectedAll).toBe(false);
	expect(result.current.selectedFiles).toEqual(new Set(["guide.md"]));
});

it("keeps isSelectedAll false when every entry is conflicted until selectAll is explicitly toggled", () => {
	const conflictTree: DiffTree = {
		data: [article("a.md", 0, [], FileStatus.conflict)],
		overview: {},
	};
	const { result } = renderHook(() => usePublishSelectedFiles({ diffTree: conflictTree }));

	expect(result.current.selectedFiles).toEqual(new Set());
	expect(result.current.isSelectedAll).toBe(false);

	act(() => result.current.selectAll(true));
	expect(result.current.selectedFiles).toEqual(new Set(["a.md"]));
	expect(result.current.isSelectedAll).toBe(true);

	act(() => result.current.selectAll(false));
	expect(result.current.selectedFiles).toEqual(new Set());
	expect(result.current.isSelectedAll).toBe(false);
});

it("keeps selectedFiles reference stable across rerenders with equivalent conflictPaths", () => {
	const { result, rerender } = renderHook(
		({ conflictPaths }: { conflictPaths?: Iterable<string> }) =>
			usePublishSelectedFiles({ diffTree, conflictPaths }),
		{ initialProps: { conflictPaths: new Set<string>() as Iterable<string> } },
	);

	const initialSelection = result.current.selectedFiles;
	rerender({ conflictPaths: new Set<string>() });

	expect(result.current.selectedFiles).toBe(initialSelection);
});

test("prunes removed paths from selectedFiles when diffTree shrinks with isSelectedAll false", () => {
	const { result, rerender } = renderHook(({ diffTree }) => usePublishSelectedFiles({ diffTree }), {
		initialProps: {
			diffTree: {
				data: [article("a.md", 0, []), article("b.md", 0, [])],
			} as never,
		},
	});

	act(() => result.current.selectFile("a.md", false));
	expect(result.current.isSelectedAll).toBe(false);
	expect(result.current.selectedFiles).toEqual(new Set(["b.md"]));

	rerender({
		diffTree: {
			data: [article("a.md", 0, [])],
		} as never,
	});

	expect(result.current.selectedFiles).toEqual(new Set());
	expect(result.current.isSelected("b.md")).toBe(false);
});
