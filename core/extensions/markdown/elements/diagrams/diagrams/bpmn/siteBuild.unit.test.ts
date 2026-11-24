import type Path from "@core/FileProvider/Path/Path";
import getComponents from "@ext/markdown/core/render/components/getComponents/getComponents";
import getComponentsHTML from "@ext/markdown/core/render/components/getComponents/getComponentsHTML";
import getTagElementRenderModels from "@ext/markdown/core/render/logic/getRenderElements/getTagElementRenderModels";

const parserContext = {
	getCatalog: () => ({ name: "catalog" }),
	getArticle: () => ({ logicPath: "article" }),
	getBasePath: () => ({ value: "" }),
} as never;

const contextRegistering = (registered: string[]) =>
	({
		getResourceManager: () => ({ set: (path: Path) => registered.push(path.value) }),
	}) as never;

describe("A site built without a browser carries the BPMN diagram", () => {
	test("the .bpmn file is registered as an article resource, so a static build ships it next to the page", () => {
		const registered: string[] = [];
		const schema = getTagElementRenderModels(contextRegistering(registered)).bpmn;

		const tag = schema.transform({ attributes: { path: "./process.bpmn", title: "Согласование" } } as never, {});

		expect(registered).toEqual(["./process.bpmn"]);
		expect(tag).toMatchObject({ name: "Bpmn", attributes: { src: "./process.bpmn", title: "Согласование" } });
	});

	test("the reading view draws every diagram through one component, so bpmn needs no entry of its own", () => {
		const components = getComponents();

		expect(components.diagrams).toBeDefined();
		expect(components.mermaid).toBeUndefined();
		expect(components.bpmn).toBeUndefined();
	});

	test("the public html of an article knows how to write a bpmn tag out", () => {
		const components = getComponentsHTML("requestURL.com", parserContext);

		expect(components.Bpmn).toBeDefined();
	});

	test("an article html built with no parser context stays empty instead of half-rendered", () => {
		expect(getComponentsHTML("requestURL.com", undefined)).toEqual({});
	});
});
