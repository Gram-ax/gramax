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

const article = (path: string, indent: number, resources: DiffResource[]): DiffFlattenTreeAnyItem => ({
	type: "item",
	name: path,
	logicpath: path,
	filepath: { new: path, old: path },
	overview: { status: FileStatus.new, added: 0, removed: 0, isLfs: false, size: 50 },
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
