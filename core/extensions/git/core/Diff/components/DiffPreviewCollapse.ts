import collapseDeleted from "@ext/git/core/Diff/logic/collapseDeleted";
import { getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";
import { Extension } from "@tiptap/core";

export interface DiffPreviewCollapseOptions {
	enabled: boolean;
}

const DiffPreviewCollapse = Extension.create<DiffPreviewCollapseOptions>({
	name: "diffPreviewCollapse",

	addOptions() {
		return {
			enabled: true,
		};
	},

	addProseMirrorPlugins() {
		if (!this.options.enabled) return [];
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
