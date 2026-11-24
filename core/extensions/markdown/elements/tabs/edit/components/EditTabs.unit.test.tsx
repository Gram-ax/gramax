import EditTabs from "@ext/markdown/elements/tabs/edit/components/EditTabs";
import type TabAttrs from "@ext/markdown/elements/tabs/model/TabAttrs";
import type { PropertyValue } from "@ext/properties/models";
import { render } from "@testing-library/react";
import type { NodeViewProps } from "@tiptap/react";
import { type Node, Schema } from "prosemirror-model";
import type { ReactNode } from "react";

type TabsProps = {
	childAttrs: TabAttrs[];
	getTabProperties: (index: number) => PropertyValue[];
	onAddClick: () => void;
	onRemoveClick: (idx: number) => void;
	onPropertyAdd: (index: number, property: string, value?: string) => void;
	onPropertyDelete: (index: number, property: string) => void;
};

const mockTabs: { props: TabsProps | null; properties: PropertyValue[][] } = { props: null, properties: [] };
const mockUpdateProperty = jest.fn();
const mockRemoveProperty = jest.fn();

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ext/markdown/core/element/NodeViewContextableWrapper", () => ({
	NodeViewContextableWrapper: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@ext/properties/logic/hooks/useUpdateNodeProperty", () => ({
	useUpdateNodeProperty: () => ({ update: mockUpdateProperty, remove: mockRemoveProperty }),
}));
jest.mock("@tiptap/react", () => ({ NodeViewContent: () => null }));
// Like TabCase, read every tab's properties while rendering.
jest.mock("@ext/markdown/elements/tabs/render/component/Tabs", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (props: TabsProps) => {
		mockTabs.props = props;
		mockTabs.properties = props.childAttrs.map((_, idx) => props.getTabProperties(idx));
		return null;
	},
}));

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { group: "block", content: "text*" },
		tabs: { group: "block", content: "tab+", attrs: { childAttrs: { default: [] } } },
		tab: { content: "paragraph+", attrs: { idx: { default: 0 }, property: { default: [] } } },
		text: {},
	},
});

const childAttrs: TabAttrs[] = [{ name: "A", idx: 0 } as TabAttrs, { name: "B", idx: 1 } as TabAttrs];
const bProperty: PropertyValue[] = [{ id: "level", value: ["2"] }];

const tabsNode = schema.node("tabs", { childAttrs }, [
	schema.node("tab", { idx: 0 }, [schema.node("paragraph", null, [schema.text("a")])]),
	schema.node("tab", { idx: 1, property: bProperty }, [schema.node("paragraph", null, [schema.text("b")])]),
]);

const renderTabs = (doc: Node, pos: number | undefined) => {
	const run = jest.fn();
	const chain = { focus: () => chain, setTab: () => chain, updateAttributes: () => chain, run };
	const editor = {
		state: { doc, tr: {} },
		view: { state: { tr: {} }, dispatch: jest.fn() },
		commands: { deleteRange: jest.fn() },
		chain: () => chain,
		isDestroyed: false,
	};
	const props = {
		node: tabsNode,
		editor,
		getPos: () => pos,
		updateAttributes: jest.fn(),
		deleteNode: jest.fn(),
	} as unknown as NodeViewProps;
	render(<EditTabs {...props} />);
	return { editor, run };
};

describe("EditTabs", () => {
	beforeEach(() => {
		mockTabs.props = null;
		mockTabs.properties = [];
		mockUpdateProperty.mockReset();
		mockRemoveProperty.mockReset();
	});

	test("reads tab properties by the node position", () => {
		renderTabs(schema.node("doc", null, [tabsNode]), 0);

		expect(mockTabs.properties).toEqual([[], bProperty]);
	});

	// Switching the branch replaces the document: a tabs node view still re-renders after its node is gone,
	// and getPos() returns undefined for it.
	test("renders a detached node view whose position is unknown", () => {
		const docWithoutTabs = schema.node("doc", null, [schema.node("paragraph", null, [schema.text("no tabs")])]);

		expect(() => renderTabs(docWithoutTabs, undefined)).not.toThrow();
		expect(mockTabs.properties).toEqual([[], []]);
	});

	test("ignores tab actions on a detached node view", () => {
		const docWithoutTabs = schema.node("doc", null, [schema.node("paragraph", null, [schema.text("no tabs")])]);
		const { editor, run } = renderTabs(docWithoutTabs, undefined);
		const props = mockTabs.props as TabsProps;

		expect(() => {
			props.onPropertyAdd(1, "level", "2");
			props.onPropertyDelete(1, "level");
			props.onAddClick();
			props.onRemoveClick(0);
		}).not.toThrow();
		expect(mockUpdateProperty).not.toHaveBeenCalled();
		expect(mockRemoveProperty).not.toHaveBeenCalled();
		expect(run).not.toHaveBeenCalled();
		expect(editor.view.dispatch).not.toHaveBeenCalled();
		expect(editor.commands.deleteRange).not.toHaveBeenCalled();
	});
});
