import collapseDeleted from "@ext/git/core/Diff/logic/collapseDeleted";
import { getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";
import { Extension } from "@tiptap/core";

const DiffPreviewCollapse = Extension.create({
	name: "diffPreviewCollapse",

	addProseMirrorPlugins() {
		return [
			collapseDeleted(
				() => this.editor.storage.diff?.changes,
				() => getCachedSetting("contentCompare.collapseThreshold"),
				{ gutter: false },
			),
		];
	},
});

export default DiffPreviewCollapse;
