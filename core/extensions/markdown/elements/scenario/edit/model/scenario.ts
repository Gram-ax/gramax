import EditScenario from "@ext/markdown/elements/scenario/edit/components/EditScenario";
import renamePastedSteps from "@ext/markdown/elements/scenario/edit/logic/renamePastedSteps";
import { createStepNode, newStepAttrs } from "@ext/markdown/elements/scenario/edit/logic/scenarioCommands";
import createScenarioRunnerPlugin from "@ext/markdown/elements/scenario/edit/logic/scenarioRunnerPlugin";
import scenarioSchema from "@ext/markdown/elements/scenario/edit/model/scenarioSchema";
import { isScenarioChromeEvent } from "@ext/markdown/elements/scenario/render/logic/scenarioChrome";
import getExtensionOptions from "@ext/markdown/logic/getExtensionOptions";
import { mergeAttributes, Node } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { ReactNodeViewRenderer } from "@tiptap/react";

declare module "@tiptap/core" {
	interface Commands<ReturnType> {
		scenario: { setScenario: () => ReturnType };
	}
}

const Scenario = Node.create({
	...getExtensionOptions({ schema: scenarioSchema, name: "scenario" }),

	parseHTML() {
		return [{ tag: "scenario-react-component" }];
	},

	renderHTML({ HTMLAttributes }) {
		return ["scenario-react-component", mergeAttributes(HTMLAttributes), 0];
	},

	addNodeView() {
		// The default lets the editor ignore events in inputs; this view replaces it, so it keeps that for the title.
		return ReactNodeViewRenderer(EditScenario, {
			stopEvent: ({ event }) =>
				isScenarioChromeEvent(event) ||
				(event.target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName)),
		});
	},

	addProseMirrorPlugins() {
		return [
			createScenarioRunnerPlugin(),
			new Plugin({ props: { transformPasted: (slice, view) => renamePastedSteps(slice, view.state.doc) } }),
		];
	},

	addCommands() {
		return {
			setScenario:
				() =>
				({ state, tr, dispatch }) => {
					const step = createStepNode(state.schema, newStepAttrs(state.doc, ""));
					const scenario = state.schema.nodes.scenario.create(null, step);
					if (dispatch) tr.replaceSelectionWith(scenario).scrollIntoView();
					return true;
				},
		};
	},
});

export default Scenario;
