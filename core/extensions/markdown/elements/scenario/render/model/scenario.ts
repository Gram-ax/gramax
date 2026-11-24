import { fillStepIds } from "@ext/markdown/elements/scenario/logic/stepId";
import { type Schema, SchemaType, Tag } from "../../../../core/render/logic/Markdoc/index";

const isChoice = (node: unknown): node is Tag => node instanceof Tag && node.name === "choice";

export const scenario: Schema = {
	render: "scenario",
	attributes: {
		title: { type: String },
		display: { type: String },
	},
	selfClosing: false,
	type: SchemaType.block,
	transform: async (node, config) => {
		const children = await node.transformChildren(config);
		const steps = children.filter((child): child is Tag => child instanceof Tag && child.name === "step");
		fillStepIds(steps.map((step) => step.attributes)).forEach((id, index) => {
			steps[index].attributes.id = id;
		});
		return new Tag("scenario", { title: node.attributes.title ?? "", display: node.attributes.display }, children);
	},
};

export const step: Schema = {
	render: "step",
	attributes: {
		id: { type: String },
		title: { type: String },
	},
	selfClosing: false,
	type: SchemaType.block,
	transform: async (node, config) => {
		const children = await node.transformChildren(config);
		const choices = children.filter(isChoice).map((choice) => ({
			to: choice.attributes.to ?? "",
			text: choice.attributes.text ?? "",
		}));
		return new Tag(
			"step",
			{ ...node.attributes, choices },
			children.filter((child) => !isChoice(child)),
		);
	},
};

export const choice: Schema = {
	render: "choice",
	attributes: {
		to: { type: String },
		text: { type: String },
	},
	selfClosing: true,
	type: SchemaType.block,
	transform: async (node) => new Tag("choice", node.attributes, []),
};
