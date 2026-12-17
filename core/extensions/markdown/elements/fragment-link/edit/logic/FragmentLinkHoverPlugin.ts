import getFragmentScope from "@ext/markdown/elements/fragment/logic/getFragmentScope";
import { FragmentLinkHoverTooltip } from "@ext/markdown/elements/fragment-link/edit/logic/FragmentLinkHoverTooltip";
import { getEditorContext } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import type { Editor } from "@tiptap/core";
import { Plugin, PluginKey } from "prosemirror-state";

export function fragmentLinkHoverPlugin(editor: Editor): Plugin {
	let tooltip: FragmentLinkHoverTooltip | null = null;

	editor.on("destroy", () => {
		tooltip?.closeComponent();
	});

	return new Plugin({
		props: {
			handleDOMEvents: {
				mouseover: (_view, event) => {
					const target = event.target as HTMLElement;
					const markEl = target.closest("span.fragment-link-mark") as HTMLElement | null;

					if (markEl?.closest(".ProseMirror")) {
						const fragmentId = markEl.getAttribute("data-fragment-link");
						if (!fragmentId) return;
						const scope = getFragmentScope(markEl.getAttribute("data-fragment-type") ?? undefined);

						if (tooltip?.element === markEl && tooltip.fragmentId === fragmentId && tooltip.scope === scope)
							return;

						const { apiUrlCreator, pageDataContext } = getEditorContext(editor);
						if (!apiUrlCreator) return;

						tooltip?.closeComponent();
						tooltip = null;

						tooltip = new FragmentLinkHoverTooltip(document.body, apiUrlCreator, pageDataContext);
						tooltip.onDestroy = () => {
							tooltip = null;
						};
						tooltip.setFragmentId(fragmentId, apiUrlCreator, scope);
						tooltip.setComponent(markEl);
					}
				},
			},
		},
		key: new PluginKey("fragmentLinkHover"),
	});
}
