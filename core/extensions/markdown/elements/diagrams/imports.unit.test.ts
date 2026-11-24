describe("BPMN modules resolve", () => {
	test("block actions, editor and icon set import cleanly", async () => {
		const actions = await import("@ext/markdown/elements/diagrams/edit/components/DiagramActions");
		const editor = await import("@ext/markdown/elements/diagrams/diagrams/bpmn/BpmnEditor");
		const icons = await import("@components/Atoms/Icon/customIcons");

		expect(actions.default).toBeDefined();
		expect(editor.default).toBeDefined();
		expect(icons.default.bpmn).toBeDefined();
	});
});
