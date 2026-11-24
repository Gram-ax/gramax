import DiagramType from "@core/components/Diagram/DiagramType";
import { render, screen } from "@testing-library/react";
import DiagramRender from "./DiagramRender";

jest.mock("@components/AlertError", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: ({ title }: { title: string }) => <div role="alert">{title}</div>,
}));
jest.mock("@core-ui/ContextServices/ResourceService/ResourceService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: { id: "resource", provider: null } },
}));
jest.mock("@ext/article/Components/ArticleComponentResizer", () => ({ ArticleComponentResizer: () => null }));

describe("DiagramRender error title", () => {
	test.each([
		["Mermaid", DiagramType.mermaid],
		["PlantUML", DiagramType["plant-uml"]],
		["BPMN", DiagramType.bpmn],
	])("names a failed %s diagram as Wikipedia does", (shownName, diagramName) => {
		render(<DiagramRender diagramName={diagramName} error={new Error("render failed")} />);

		expect(screen.getByRole("alert").textContent).toMatch(new RegExp(`\\(${shownName}\\)$`));
	});
});
