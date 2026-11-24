import t from "@ext/localization/locale/translate";

jest.mock("@components/AlertError", () => () => null);

import DiagramError from "@ext/markdown/elements/diagrams/component/DiagramError";
import * as diagramErrors from "../../logic/diagramErrors";
import getPlantUmlDiagram from "./getPlantUmlDiagram";
import * as requests from "./requestPlantUmlDiagram";

const response = (status: number) =>
	({
		ok: status === 200,
		status,
		statusText: "response",
		url: "https://diagrams.example/convert/plantuml",
		text: async () => "<svg />",
	}) as Response;

describe("PlantUML failures", () => {
	afterEach(() => jest.restoreAllMocks());

	test("the renderer's syntax rejection is an expected error", async () => {
		jest.spyOn(requests, "requestPlantUmlDiagram").mockResolvedValue(response(400));
		await expect(getPlantUmlDiagram("invalid syntax", "https://diagrams.example")).rejects.toBeInstanceOf(
			diagramErrors.ExpectedDiagramError,
		);
	});

	test("the alert keeps PlantUML's line diagnostic in its details", async () => {
		const details = "[From string (line 3)]\nSyntax Error?";
		const body = `<svg><g><text>You will find more information about PlantUML syntax on</text>${"<text></text>".repeat(8)}<text>[From string (line 3)]</text><text>Syntax Error?</text></g></svg>`;
		jest.spyOn(requests, "requestPlantUmlDiagram").mockResolvedValue({ ...response(400), text: async () => body });
		const failure = await getPlantUmlDiagram("invalid syntax", "https://diagrams.example").catch((error) => error);
		expect(failure).toBeInstanceOf(diagramErrors.ExpectedDiagramError);
		expect(failure.cause.cause).toBe(details);
		const alert = DiagramError({ error: failure, diagramName: "Plant-uml" });
		expect(alert.props.error.stack).toContain(details);
	});

	test("a syntax rejection is not reported", async () => {
		jest.spyOn(requests, "requestPlantUmlDiagram").mockResolvedValue(response(400));
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
		await getPlantUmlDiagram("invalid syntax", "https://diagrams.example").catch(() => undefined);
		expect(report).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ phase: "renderer" }));
	});

	test("an unreachable renderer is shown as a connection problem and reported", async () => {
		const error = new TypeError("Failed to fetch");
		jest.spyOn(requests, "requestPlantUmlDiagram").mockRejectedValue(error);
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
		const failure = await getPlantUmlDiagram("@startuml\nA -> B\n@enduml", "https://diagrams.example").catch(
			(caught) => caught,
		);
		expect(failure).toBeInstanceOf(diagramErrors.ExpectedDiagramError);
		expect(failure.message).toBe(t("diagram.error.no-internet"));
		const [reported, context] = report.mock.calls[0] as [Error, unknown];
		expect(context).toEqual({ type: "Plant-uml", phase: "renderer" });
		expect(reported.message).toBe("PlantUML renderer request failed");
		expect(reported.cause).toBe(error);
	});

	test("a failed body transfer after receiving headers is also a connection problem", async () => {
		jest.spyOn(requests, "requestPlantUmlDiagram").mockResolvedValue({
			...response(200),
			text: async () => {
				throw new TypeError("Failed to fetch");
			},
		});
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
		await expect(
			getPlantUmlDiagram("@startuml\nA -> B\n@enduml", "https://diagrams.example"),
		).rejects.toBeInstanceOf(diagramErrors.ExpectedDiagramError);
		expect(report).toHaveBeenCalledWith(expect.any(Error), { type: "Plant-uml", phase: "renderer" });
	});

	test("an aborted request is not reported", async () => {
		jest.spyOn(requests, "requestPlantUmlDiagram").mockRejectedValue(
			Object.assign(new Error("aborted"), { name: "AbortError" }),
		);
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
		await expect(
			getPlantUmlDiagram("@startuml\nA -> B\n@enduml", "https://diagrams.example"),
		).rejects.toBeInstanceOf(diagramErrors.ExpectedDiagramError);
		expect(report).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ phase: "renderer" }));
	});

	test("something else answering at the renderer url is reported", async () => {
		jest.spyOn(requests, "requestPlantUmlDiagram").mockResolvedValue({
			...response(200),
			headers: new Headers({ "content-type": "text/html" }),
			text: async () => "<!doctype html><html><body>Welcome to nginx!</body></html>",
		});
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
		const failure = await getPlantUmlDiagram("@startuml\nA -> B\n@enduml", "https://diagrams.example").catch(
			(caught) => caught,
		);
		expect(failure).toBeInstanceOf(diagramErrors.ExpectedDiagramError);
		expect(failure.message).toBe(t("diagram.error.renderer-unknown-response"));
		const [reported, context] = report.mock.calls[0] as [Error, unknown];
		expect(context).toEqual({ type: "Plant-uml", phase: "renderer" });
		expect(reported.message).toBe("PlantUML renderer answered without SVG");
		expect((reported.cause as Error).message).toBe("content-type: text/html");
	});

	test("an unknown request failure is reported without being called a connection problem", async () => {
		const error = new TypeError("request serialization broke");
		jest.spyOn(requests, "requestPlantUmlDiagram").mockRejectedValue(error);
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
		await expect(getPlantUmlDiagram("@startuml\nA -> B\n@enduml", "https://diagrams.example")).rejects.toBe(error);
		expect(report).toHaveBeenCalledWith(error, expect.objectContaining({ type: "Plant-uml" }));
	});

	test("an HTTP 500 keeps the existing invalid-syntax message and is reported", async () => {
		jest.spyOn(requests, "requestPlantUmlDiagram").mockResolvedValue(response(500));
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
		const failure = await getPlantUmlDiagram("@startuml\nA -> B\n@enduml", "https://diagrams.example").catch(
			(error) => error,
		);
		expect(failure).toBeInstanceOf(diagramErrors.ExpectedDiagramError);
		expect(failure.message).toBe(t("diagram.error.invalid-syntax"));
		expect((report.mock.calls[0][0] as Error).message).toBe("PlantUML renderer returned HTTP 500");
	});

	test.each([502, 503, 504])(
		"a renderer availability failure is shown as usual and reported: HTTP %s",
		async (status) => {
			jest.spyOn(requests, "requestPlantUmlDiagram").mockResolvedValue(response(status));
			const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
			await expect(
				getPlantUmlDiagram("@startuml\nA -> B\n@enduml", "https://diagrams.example"),
			).rejects.toBeInstanceOf(diagramErrors.ExpectedDiagramError);
			const [reported, context] = report.mock.calls[0] as [Error, unknown];
			expect(context).toEqual({ type: "Plant-uml", phase: "renderer" });
			expect(reported.message).toBe(`PlantUML renderer returned HTTP ${status}`);
		},
	);

	test("an unrecognized response still reaches diagnostics", async () => {
		jest.spyOn(requests, "requestPlantUmlDiagram").mockResolvedValue(response(418));
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
		await expect(
			getPlantUmlDiagram("@startuml\nA -> B\n@enduml", "https://diagrams.example"),
		).rejects.not.toBeInstanceOf(diagramErrors.ExpectedDiagramError);
		expect(report).toHaveBeenCalledWith(expect.any(Error), { type: "Plant-uml", phase: "render" });
	});
});
