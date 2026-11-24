/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */

import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import { render } from "@testing-library/react";
import { Editor, type Extensions } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { ArticleEditRenderer } from "./ArticleEditRenderer";

let mockIsWorkspaceTemplate = true;
let mockTemplate: string | undefined;
let mockExtensions: Extensions = [];
const mockArticleProps = () => ({
	ref: { path: ".workspace/tools/templates/one.md" },
	title: "Template",
	template: mockTemplate,
	fileName: "one",
});

jest.mock("@ext/workspaceTools/components", () => ({
	useIsWorkspaceTemplate: () => mockIsWorkspaceTemplate,
}));
jest.mock("@plugins/store", () => ({ modifyEditorExtensions: (extensions: Extensions) => extensions }));
jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({}) }));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({ __esModule: true, default: { value: {} } }));
jest.mock("@core-ui/ContextServices/ResourceService/ResourceService", () => ({
	__esModule: true,
	default: { value: {} },
}));
jest.mock("@core-ui/ContextServices/views/articleView/ArticleViewKey", () => ({ useArticleViewKey: () => "view" }));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	__esModule: true,
	default: { current: () => ({}) },
}));
jest.mock("@core-ui/hooks/useRenameAwareWrites", () => ({
	__esModule: true,
	default: () => ({ articlePropsRef: { current: mockArticleProps() }, apiUrlCreatorRef: { current: {} } }),
}));
jest.mock("@core-ui/hooks/useWatch", () => ({ __esModule: true, default: () => undefined }));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => ({ catalogName: "shared" }),
}));
jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: (selector: (state: object) => unknown) => selector({ data: mockArticleProps() }),
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: object) => unknown) => selector({ data: { behavior: {} } }),
}));
jest.mock("@core-ui/utils/EditorCallbacks", () => ({
	createOnUpdateCallback: () => undefined,
	createUpdateTitleFunction: () => undefined,
	createHandlePasteCallback: () => undefined,
}));
jest.mock("@ext/properties/components/PropertyService", () => ({ __esModule: true, default: { value: {} } }));
jest.mock("@components/Article/ArticleRenderer", () => ({
	ArticleParent: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("./ArticleUpdater/ArticleUpdater", () => ({
	__esModule: true,
	default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("./useForceSaveHandle", () => ({ useForceSaveHandle: () => undefined }));
jest.mock("./useSaveArticle", () => ({ useSaveArticle: () => ({ flush: jest.fn() }) }));
jest.mock("@ext/markdown/core/edit/components/ContentEditor", () => ({
	__esModule: true,
	default: ({ extensions }: { extensions: Extensions }) => {
		mockExtensions = extensions;
		return null;
	},
}));

const renderArticle = () =>
	render(<ArticleEditRenderer data={{ mode: "edit", content: "" } as never} isReadOnly={false} />);

describe("ArticleEditRenderer template extensions", () => {
	beforeEach(() => {
		mockIsWorkspaceTemplate = true;
		mockTemplate = undefined;
		mockExtensions = [];
	});

	it("can insert a block property into the shared template definition", () => {
		renderArticle();
		const block = mockExtensions.find((extension) => extension.name === "block-property");
		expect(block).toBeDefined();
		const editor = new Editor({
			extensions: [Document, Paragraph, Text, block.extend({ addNodeView: () => undefined })],
		});
		try {
			expect(editor.commands.setBlockProperty({ bind: "description" })).toBe(true);
			expect(editor.getJSON().content).toContainEqual({
				type: "block-property",
				attrs: { bind: "description" },
			});
		} finally {
			editor.destroy();
		}
	});

	it.each([false, true])("keeps instance fields editable with shared-template mode %s", (isWorkspaceTemplate) => {
		mockIsWorkspaceTemplate = isWorkspaceTemplate;
		mockTemplate = "selected";
		renderArticle();
		const block = mockExtensions.find((extension) => extension.name === "block-property");
		expect(block.options.canChangeProps).toBe(true);
	});

	it("keeps template extensions disabled for an ordinary article", () => {
		mockIsWorkspaceTemplate = false;
		renderArticle();
		expect(mockExtensions.some((extension) => extension.name === "block-property")).toBe(false);
	});
});
