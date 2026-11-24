import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import { Tag } from "@ext/markdown/core/render/logic/Markdoc";
import { inlinePropertyHandler } from "@ext/markdown/elements/inlineProperty/pdf/inlineProperty";
import { inlinePropertyWordLayout } from "@ext/markdown/elements/inlineProperty/word/inlineProperty";
import type { pdfRenderContext } from "@ext/pdfExport/parseNodesPDF";
import { type Property, PropertyTypes } from "@ext/properties/models";

jest.mock("@ext/markdown/elements/paragraph/pdf/paragraph", () => ({
	paragraphCase: async (tag: Tag) => tag.children,
}));

const exportContext = () => {
	const status = { id: "status", name: "Status", type: PropertyTypes.text } as Property;
	const body = { id: "body", name: "Body", type: PropertyTypes.blockMd } as Property;
	const template = {
		props: {},
		getContent: async () => "[block-property:body]\n\n[/block-property]",
	};
	const article = { props: { template: "body-template", properties: [{ id: "status", value: ["Draft"] }] } };
	const catalog = {
		props: { properties: [body, status] },
		customProviders: { templateProvider: { getArticle: () => template } },
	} as unknown as ContextualCatalog;
	return { catalog, parserContext: { getArticle: () => article } };
};

it("keeps a target catalog property used inside a filled template block in Word", async () => {
	const rendered = await inlinePropertyWordLayout({
		tag: new Tag("inline-property", { bind: "status" }),
		state: { renderInline: (tag: Tag) => tag.children },
		wordRenderContext: exportContext(),
	} as unknown as Parameters<typeof inlinePropertyWordLayout>[0]);
	expect(rendered).toEqual(["Draft"]);
});

it("keeps a target catalog property used inside a filled template block in PDF", async () => {
	const rendered = await inlinePropertyHandler(
		new Tag("inline-property", { bind: "status" }),
		exportContext() as unknown as pdfRenderContext,
	);
	expect(rendered).toEqual(["Draft"]);
});
