import { initBackendModules } from "@app/resolveModule/backend";
import { extractTextsBpmn } from "@ext/serach/modulith/parsing/extractTextsBpmn";

beforeAll(async () => {
	await initBackendModules();
});

describe("Task names from a diagram reach the search index", () => {
	const process = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="D">
  <bpmn:process id="P" name="Согласование договора">
    <bpmn:task id="A" name="Проверить реквизиты"/>
    <bpmn:exclusiveGateway id="G" name="Реквизиты верны?"/>
    <bpmn:task id="B" name="Подписать"/>
  </bpmn:process>
</bpmn:definitions>`;

	test("names of tasks and gateways are extracted without drawing the diagram", async () => {
		const texts = await extractTextsBpmn(process);

		expect(texts).toEqual(
			expect.arrayContaining(["Согласование договора", "Проверить реквизиты", "Реквизиты верны?", "Подписать"]),
		);
	});

	test("markup itself does not reach the index", async () => {
		const texts = await extractTextsBpmn(process);

		expect(texts.join(" ")).not.toContain("bpmn:");
	});

	test("an empty file yields nothing", async () => {
		expect(await extractTextsBpmn("")).toEqual([]);
	});
});
