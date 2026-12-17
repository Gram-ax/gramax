import type { FragmentReference } from "@ext/markdown/elements/fragment/edit/model/types";
import { fragmentLinkHoverPlugin } from "@ext/markdown/elements/fragment-link/edit/logic/FragmentLinkHoverPlugin";
import type { FragmentLinkAttributes } from "@ext/markdown/elements/fragment-link/render/model/fragmentLink";
import addShortcuts from "@ext/markdown/elementsUtils/keyboardShortcuts/addShortcuts";
import getExtensionOptions from "@ext/markdown/logic/getExtensionOptions";
import arrowRight from "@ext/markdown/logic/keys/marks/arrowRight";
import space from "@ext/markdown/logic/keys/marks/space";
import { Mark } from "@tiptap/core";
import fragmentLinkSchema from "./fragmentLinkSchema";

declare module "@tiptap/core" {
	interface Commands<ReturnType> {
		"fragment-link": {
			setFragmentLink: (attrs: FragmentReference) => ReturnType;
			unsetFragmentLink: () => ReturnType;
		};
	}
}

export const FragmentLink = Mark.create({
	...getExtensionOptions({ schema: fragmentLinkSchema, name: "fragment-link" }),

	addProseMirrorPlugins() {
		return [fragmentLinkHoverPlugin(this.editor)];
	},

	inclusive() {
		return false;
	},

	parseHTML() {
		return [
			{
				tag: "span[data-fragment-link]",
				getAttrs: (element) => {
					const el = element as HTMLElement;
					return {
						id: el.getAttribute("data-fragment-link"),
						type: el.getAttribute("data-fragment-type") || null,
						branch: el.getAttribute("data-fragment-branch") || null,
						markupAttrs: null,
					};
				},
			},
		];
	},

	renderHTML({ HTMLAttributes, mark }) {
		const { material, reference } = mark.attrs as FragmentLinkAttributes;
		return [
			"span",
			{
				"data-fragment-link": HTMLAttributes.id,
				...(HTMLAttributes.type ? { "data-fragment-type": HTMLAttributes.type } : {}),
				...(HTMLAttributes.branch ? { "data-fragment-branch": HTMLAttributes.branch } : {}),
				class: "fragment-link-mark",
				"data-material-kind": material?.kind,
				"data-material-owner": material?.owner,
				"data-material-path": material?.path,
				"data-material-reference-id": reference?.id,
				"data-material-reference-looked-up-in": reference?.lookedUpIn,
				"data-material-reference-scope": reference ? (reference.scope ?? "") : undefined,
			},
			0,
		];
	},

	addCommands() {
		return {
			setFragmentLink:
				(attrs) =>
				({ commands }) => {
					return commands.setMark(this.name, {
						id: attrs.id,
						type: attrs.type ?? null,
						branch: attrs.branch ?? null,
						markupAttrs: null,
						material: null,
						reference: null,
						error: null,
					});
				},
			unsetFragmentLink:
				() =>
				({ commands }) => {
					return commands.unsetMark(this.name);
				},
		};
	},

	addKeyboardShortcuts() {
		return addShortcuts(
			[
				{ key: "Space", focusShouldBeInsideNode: false, rules: [space("unsetFragmentLink", this.type.name)] },
				{ key: "ArrowRight", focusShouldBeInsideNode: false, rules: [arrowRight("unsetFragmentLink")] },
			],
			this.type.name,
		);
	},
});

export default FragmentLink;
