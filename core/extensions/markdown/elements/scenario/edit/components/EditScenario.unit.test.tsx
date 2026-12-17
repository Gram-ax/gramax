import t from "@ext/localization/locale/translate";
import { getBlockToolbarRegistry } from "@ext/markdown/elements/article/edit/helpers/BlockToolbarRegistry";
import { resolveToolbarContext } from "@ext/markdown/elements/article/edit/helpers/resolveToolbarContext";
import { createStepForChoice, deleteStep } from "@ext/markdown/elements/scenario/edit/logic/scenarioCommands";
import {
	getEditorRunner,
	getScenarioSteps,
	setEditorRunner,
} from "@ext/markdown/elements/scenario/edit/logic/scenarioRunnerPlugin";
import { selectStep, stopAtStepEdge } from "@ext/markdown/elements/scenario/edit/logic/stepKeymap";
import Scenario from "@ext/markdown/elements/scenario/edit/model/scenario";
import Step from "@ext/markdown/elements/scenario/edit/model/step";
import getScenarioErrors from "@ext/markdown/elements/scenario/logic/scenarioErrors";
import { act, findByText, fireEvent, render, waitFor, within } from "@testing-library/react";
import { Editor, Extension, type JSONContent, Node } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { UndoRedo } from "@tiptap/extensions";
import { closeHistory } from "@tiptap/pm/history";
import { DOMParser, DOMSerializer } from "@tiptap/pm/model";
import { NodeSelection, Plugin, TextSelection } from "@tiptap/pm/state";
import { EditorContent } from "@tiptap/react";
import { GlassToolbar } from "@ui-kit/GlassToolbar";
import { TooltipProvider } from "@ui-kit/Tooltip";

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: { conf: { isReadOnly: false } } },
}));
jest.mock("@ui-kit/Icon", () => ({
	...jest.requireActual("@ui-kit/Icon"),
	Icon: () => null,
}));

const Paragraph = Node.create({
	name: "paragraph",
	group: "block",
	content: "inline*",
	parseHTML: () => [{ tag: "p" }],
	renderHTML: () => ["p", 0],
});

const paragraph = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });
const step = (id: string, title: string, text: string, choices: { text: string; to: string }[] = []): JSONContent => ({
	type: "step",
	attrs: { id, title, choices },
	content: [paragraph(text)],
});
const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });
const scenario = (...steps: JSONContent[]): JSONContent => ({ type: "scenario", content: steps });

const threeSteps = () =>
	doc(
		paragraph("Перед сценарием"),
		scenario(
			step("type", "Тип карты", "Какая карта?", [{ text: "Дебетовая", to: "reason" }]),
			step("reason", "Причина", "Что случилось?", [{ text: "Утеря", to: "loss" }]),
			step("loss", "Утеря", "Заблокируйте карту."),
		),
	);

const createEditor = (content?: JSONContent, ...more: Extension[]) =>
	new Editor({
		extensions: [Document, Paragraph, Text, UndoRedo, Scenario, Step, ...more],
		content: content ?? doc(paragraph("")),
	});

const mount = (editor: Editor) =>
	render(
		<TooltipProvider>
			<EditorContent editor={editor} />
		</TooltipProvider>,
	);

const scenarioPos = (editor: Editor) => {
	let pos = -1;
	editor.state.doc.descendants((node, nodePos) => {
		if (pos < 0 && node.type.name === "scenario") pos = nodePos;
		return pos < 0;
	});
	return pos;
};

const stepPos = (editor: Editor, id: string) => {
	let pos = -1;
	editor.state.doc.descendants((node, nodePos) => {
		if (node.type.name === "step" && node.attrs.id === id) pos = nodePos;
		return true;
	});
	return pos;
};

const runnerOf = (editor: Editor) =>
	getEditorRunner(editor.state, scenarioPos(editor), editor.state.doc.nodeAt(scenarioPos(editor)));

const visibleSteps = (container: HTMLElement) =>
	[...container.querySelectorAll<HTMLElement>(".scenario-step:not(.hidden)")].map(
		(element) => element.dataset.stepId,
	);

const inVisibleStep = <T extends Element = HTMLElement>(container: HTMLElement, qa: string) =>
	container.querySelector<T>(`.scenario-step:not(.hidden) [data-qa='${qa}']`);

const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;

const putCursorIn = (editor: Editor, id: string) =>
	act(() => {
		editor.view.dispatch(
			editor.state.tr.setSelection(TextSelection.create(editor.state.doc, stepPos(editor, id) + 3)),
		);
	});

const cursorStep = (editor: Editor) => {
	const { head } = editor.state.selection;
	let id = "";
	editor.state.doc.descendants((node, pos) => {
		if (node.type.name === "step" && head > pos && head < pos + node.nodeSize) id = node.attrs.id;
		return true;
	});
	return id;
};

describe("Scenario in the editor", () => {
	test("A step nobody reaches is marked under its title in the editor", async () => {
		const editor = createEditor(doc(scenario(step("a", "A", "a"), step("b", "B", "b"))));
		const { container } = mount(editor);
		await act(async () => {});
		act(() => {
			editor.view.dispatch(
				editor.state.tr.setSelection(TextSelection.create(editor.state.doc, stepPos(editor, "b") + 3)),
			);
		});
		const warnings = [...container.querySelectorAll("[data-qa='qa-scenario-step-warning']")].map(
			(w) => w.textContent,
		);
		expect(warnings).toEqual([t("editor.scenario.errors.unreachable-step")]);
		editor.destroy();
	});

	test("Inserting a scenario adds one step whose id is unique in the article", () => {
		const editor = createEditor();
		editor.commands.setScenario();
		editor.commands.setTextSelection(editor.state.doc.content.size);
		editor.commands.setScenario();
		const steps: JSONContent[] = [];
		editor.state.doc.descendants((node) => {
			if (node.type.name === "step") steps.push(node.toJSON());
			return true;
		});
		// The new step has no title of its own: its input shows the placeholder instead
		expect(steps.map((s) => s.attrs)).toEqual([
			{ id: "step", title: "", choices: [] },
			{ id: "step-2", title: "", choices: [] },
		]);
		editor.destroy();
	});

	test("The editor shows the first step and keeps the others in the document, hidden", async () => {
		const editor = createEditor(threeSteps());
		const { container } = mount(editor);
		await act(async () => {});
		expect(visibleSteps(container)).toEqual(["type"]);
		expect(container.querySelectorAll(".scenario-step")).toHaveLength(3);
		expect(container.querySelector<HTMLInputElement>("[data-qa='qa-scenario-step-title']").value).toBe("Тип карты");
		editor.destroy();
	});

	test("A title and a choice text typed in place change the step", async () => {
		const editor = createEditor(threeSteps());
		const { container } = mount(editor);
		await act(async () => {});
		const visible = container.querySelector(".scenario-step:not(.hidden)");
		fireEvent.change(visible.querySelector("[data-qa='qa-scenario-step-title']"), { target: { value: "Тип" } });
		fireEvent.change(visible.querySelector("[data-qa='qa-scenario-choice-text']"), {
			target: { value: "Кредитная" },
		});
		expect(editor.state.doc.nodeAt(stepPos(editor, "type")).attrs).toEqual({
			id: "type",
			title: "Тип",
			choices: [{ text: "Кредитная", to: "reason" }],
		});
		editor.destroy();
	});

	test("Typing in the middle of a title or an answer keeps the caret where it was", async () => {
		const editor = createEditor(threeSteps());
		const { container } = mount(editor);
		await act(async () => {});
		for (const qa of ["qa-scenario-step-title", "qa-scenario-choice-text"]) {
			const input = inVisibleStep<HTMLInputElement>(container, qa);
			input.focus();
			// As the browser does it: an act() around the event would hold the render the input relies on.
			setInputValue.call(input, `${input.value[0]}x${input.value.slice(1)}`);
			input.setSelectionRange(2, 2);
			input.dispatchEvent(new Event("input", { bubbles: true }));
			await act(async () => {});
			expect(input.selectionStart).toBe(2);
		}
		expect(editor.state.doc.nodeAt(stepPos(editor, "type")).attrs).toMatchObject({
			title: "Тxип карты",
			choices: [{ text: "Дxебетовая", to: "reason" }],
		});
		editor.destroy();
	});

	test("A click on where an answer leads follows it as on the portal, and the cursor goes along", async () => {
		const editor = createEditor(threeSteps());
		const { container } = mount(editor);
		await act(async () => {});
		putCursorIn(editor, "type");
		await act(async () => {
			fireEvent.click(inVisibleStep(container, "qa-scenario-choice-follow"));
		});
		expect(runnerOf(editor)).toEqual({ history: [{ stepId: "type", choice: 0 }], current: "reason" });
		expect(visibleSteps(container)).toEqual(["reason"]);
		expect(cursorStep(editor)).toBe("reason");
		editor.destroy();
	});

	test("A step anchor in the address does not pull the author back while they type in another step", async () => {
		window.location.hash = "#type";
		// jsdom has no scrolling; the anchor scrolls to the scenario on the next frame
		Element.prototype.scrollIntoView = jest.fn();
		const editor = createEditor(threeSteps());
		try {
			const { container } = mount(editor);
			await act(async () => {});
			putCursorIn(editor, "type");
			await act(async () => {
				fireEvent.click(inVisibleStep(container, "qa-scenario-choice-follow"));
			});
			await act(async () => {
				editor.view.dispatch(editor.state.tr.insertText("X", editor.state.selection.head));
			});
			await act(async () => {});
			expect(runnerOf(editor)).toEqual({ history: [{ stepId: "type", choice: 0 }], current: "reason" });
			expect(cursorStep(editor)).toBe("reason");
		} finally {
			window.location.hash = "";
			editor.destroy();
			delete Element.prototype.scrollIntoView;
		}
	});

	test("An answer row holds only its text and where it leads; an answer that leads nowhere asks for a step", async () => {
		const editor = createEditor(
			doc(
				scenario(
					step("a", "A", "a", [
						{ text: "B", to: "b" },
						{ text: "Никуда", to: "" },
					]),
					step("b", "B", "b"),
				),
			),
		);
		const { container } = mount(editor);
		await act(async () => {});
		const rows = [...container.querySelectorAll(".scenario-step:not(.hidden) [data-qa='qa-scenario-choice']")];
		expect(rows.map((row) => row.querySelector("[data-qa='qa-scenario-choice-follow']")?.textContent)).toEqual([
			"→",
			undefined,
		]);
		expect(rows[0].querySelectorAll("button")).toHaveLength(1);
		expect(rows[1].querySelector("[data-qa='qa-scenario-choice-target']").textContent).toBe(
			t("editor.scenario.choose-step"),
		);
		editor.destroy();
	});

	test("The menu of steps offers a new step before anything is typed, even for an answer without text", async () => {
		Element.prototype.scrollIntoView = jest.fn();
		const editor = createEditor(doc(scenario(step("a", "A", "a", [{ text: "", to: "" }]))));
		const { container } = mount(editor);
		await act(async () => {});
		await act(async () => {
			fireEvent.click(container.querySelector("[data-qa='qa-scenario-choice-target']"));
		});
		await act(async () => {
			fireEvent.click(
				await findByText(document.body, t("editor.scenario.create-step"), { selector: "[cmdk-item]" }),
			);
		});
		const steps: { id: string; title: string }[] = [];
		editor.state.doc.descendants((node) => {
			if (node.type.name === "step") steps.push({ id: node.attrs.id, title: node.attrs.title });
			return true;
		});
		expect(steps).toEqual([
			{ id: "a", title: "A" },
			{ id: "step", title: "" },
		]);
		expect(editor.state.doc.nodeAt(stepPos(editor, "a")).attrs.choices[0].to).toBe("step");
		// The author is taken to the step just created, as a reader following the answer would be
		await act(async () => {});
		expect(visibleSteps(container)).toEqual(["step"]);
		editor.destroy();
		delete Element.prototype.scrollIntoView;
	});

	test("The answer being edited has its own toolbar: where it leads and deleting it", async () => {
		// jsdom has no scrolling; the menu of steps scrolls its active item into view
		Element.prototype.scrollIntoView = jest.fn();
		const editor = createEditor(
			doc(
				paragraph("Перед сценарием"),
				scenario(
					step("a", "A", "a", [
						{ text: "B", to: "b" },
						{ text: "C", to: "b" },
					]),
					step("b", "B", "b"),
					step("c", "C", "c"),
				),
			),
		);
		const { container } = mount(editor);
		await act(async () => {});
		const toolbar = () => container.querySelector<HTMLElement>("[data-qa='qa-scenario-choice-toolbar']");
		expect(toolbar()).toBeNull();
		const answers = container.querySelectorAll<HTMLInputElement>(
			".scenario-step:not(.hidden) [data-qa='qa-scenario-choice-text']",
		);
		putCursorIn(editor, "a");
		act(() => {
			fireEvent.focus(answers[1]);
		});
		expect(toolbar().closest("[data-qa='qa-scenario-choice']")).toBe(
			answers[1].closest("[data-qa='qa-scenario-choice']"),
		);
		// The step's toolbar does not stand over the answer's: the editor's cursor left the scenario
		expect(resolveToolbarContext(editor.state).kind).toBe("text");
		await act(async () => {
			fireEvent.click(within(toolbar()).getByRole("button", { name: t("editor.scenario.change-target") }));
		});
		await act(async () => {
			fireEvent.click(await findByText(document.body, "C", { selector: "[cmdk-item] span" }));
		});
		expect(editor.state.doc.nodeAt(stepPos(editor, "a")).attrs.choices[1].to).toBe("c");
		act(() => {
			fireEvent.focus(
				container.querySelectorAll<HTMLInputElement>(
					".scenario-step:not(.hidden) [data-qa='qa-scenario-choice-text']",
				)[1],
			);
		});
		act(() => {
			fireEvent.click(within(toolbar()).getByText(t("editor.scenario.delete-choice")));
		});
		expect(editor.state.doc.nodeAt(stepPos(editor, "a")).attrs.choices).toEqual([{ text: "B", to: "b" }]);
		editor.destroy();
		delete Element.prototype.scrollIntoView;
	});

	test("A click on a passed step in the history returns the editor to it", async () => {
		const editor = createEditor(threeSteps());
		const { container } = mount(editor);
		await act(async () => {});
		putCursorIn(editor, "type");
		await act(async () => {
			fireEvent.click(inVisibleStep(container, "qa-scenario-choice-follow"));
		});
		await act(async () => {
			fireEvent.click(inVisibleStep(container, "qa-scenario-choice-follow"));
		});
		expect(runnerOf(editor).current).toBe("loss");
		expect(container.querySelector(".scenario-step:not(.hidden) .scenario-step-number").textContent).toBe("3");
		await act(async () => {
			fireEvent.click(container.querySelectorAll("[data-qa='qa-scenario-history-row']")[0]);
		});
		expect(runnerOf(editor)).toEqual({ history: [], current: "type" });
		expect(visibleSteps(container)).toEqual(["type"]);
		expect(cursorStep(editor)).toBe("type");
		editor.destroy();
	});

	test("A press on the path or the map stays with the scenario and does not move the cursor into a hidden step", async () => {
		const pressed: string[] = [];
		const spy = Extension.create({
			name: "pressSpy",
			addProseMirrorPlugins: () => [
				new Plugin({
					props: {
						handleDOMEvents: {
							mousedown: (_view, event) => {
								pressed.push((event.target as Element).tagName);
								return true;
							},
						},
					},
				}),
			],
		});
		const editor = createEditor(threeSteps(), spy);
		const { container } = mount(editor);
		await act(async () => {});
		await act(async () => {
			fireEvent.click(inVisibleStep(container, "qa-scenario-choice-follow"));
		});
		const mapStep = () =>
			container.querySelector(".scenario-map-canvas > div:first-child [data-flowchart-node='loss']");
		await waitFor(() => expect(mapStep()).not.toBeNull());
		fireEvent.mouseDown(container.querySelector("[data-qa='qa-scenario-history-row'] .scenario-step-number"));
		fireEvent.mouseDown(mapStep().firstElementChild);
		expect(pressed).toEqual([]);
		fireEvent.mouseDown(container.querySelector(".scenario-step:not(.hidden) .scenario-step-body p"));
		expect(pressed).toHaveLength(1);
		editor.destroy();
	});

	test("An arrow at the edge of the step on view leaves the scenario for the text around it, past the hidden steps", () => {
		const editor = createEditor(
			doc(paragraph("Перед сценарием"), ...threeSteps().content.slice(1), paragraph("После сценария")),
		);
		editor.view.endOfTextblock = () => true;
		const textAt = (text: string, atEnd: boolean) => {
			let found = -1;
			editor.state.doc.descendants((node, pos) => {
				if (found < 0 && node.isText && node.text === text) found = atEnd ? pos + text.length : pos;
			});
			return found;
		};
		const parentText = () => editor.state.selection.$head.parent.textContent;

		editor.commands.setTextSelection(textAt("Какая карта?", true));
		expect(stopAtStepEdge(editor, "down")).toBe(true);
		expect(parentText()).toBe("После сценария");

		editor.commands.setTextSelection(textAt("Какая карта?", false));
		expect(stopAtStepEdge(editor, "up")).toBe(true);
		expect(parentText()).toBe("Перед сценарием");
	});

	test("ArrowDown at the end of a scenario inside an isolating block-property inserts a paragraph inside the block instead of leaving it", () => {
		const BlockProperty = Node.create({
			name: "block-property",
			group: "block",
			content: "block+",
			isolating: true,
			defining: true,
			draggable: true,
			parseHTML: () => [{ tag: "block-property" }],
			renderHTML: () => ["block-property", 0],
		});

		const editor = createEditor(
			doc(
				paragraph("Шаблон до"),
				{ type: "block-property", content: threeSteps().content.slice(1) },
				paragraph("Шаблон после"),
			),
			BlockProperty,
		);
		editor.view.endOfTextblock = () => true;

		let endPos = -1;
		editor.state.doc.descendants((node, pos) => {
			if (endPos < 0 && node.isText && node.text === "Какая карта?") endPos = pos + node.text.length;
		});

		editor.commands.setTextSelection(endPos);
		expect(stopAtStepEdge(editor, "down")).toBe(true);

		const head = editor.state.selection.$head;
		expect(head.parent.type.name).toBe("paragraph");
		expect(head.parent.textContent).toBe("");
		expect(head.node(1).type.name).toBe("block-property");
		expect(head.node(1).childCount).toBe(2);

		editor.commands.setTextSelection(endPos);
		expect(stopAtStepEdge(editor, "down")).toBe(true);
		expect(editor.state.selection.$head.node(1).childCount).toBe(2);
		editor.destroy();
	});

	test("Renaming a step keeps the answers that lead to it", async () => {
		const editor = createEditor(threeSteps());
		const { container } = mount(editor);
		await act(async () => {});
		putCursorIn(editor, "reason");
		await act(async () => {
			fireEvent.change(inVisibleStep(container, "qa-scenario-step-title"), {
				target: { value: "Причина блокировки" },
			});
		});
		expect(editor.state.doc.nodeAt(stepPos(editor, "type")).attrs.choices).toEqual([
			{ text: "Дебетовая", to: "reason" },
		]);
		expect(getScenarioErrors(getScenarioSteps(editor.state.doc.nodeAt(scenarioPos(editor))))).toEqual([]);
		putCursorIn(editor, "type");
		expect(inVisibleStep(container, "qa-scenario-choice-follow").textContent).toBe("→ Причина блокировки");
		editor.destroy();
	});

	test("The step on view has its own toolbar with deleting that step", async () => {
		const editor = createEditor(threeSteps());
		mount(editor);
		await act(async () => {});
		putCursorIn(editor, "reason");
		const pos = stepPos(editor, "reason");
		expect(resolveToolbarContext(editor.state)).toEqual({ kind: "container", pos });
		const {
			getByRole,
			queryByRole,
			container: toolbar,
		} = render(
			<TooltipProvider>
				<GlassToolbar>{getBlockToolbarRegistry(editor).at(pos).actions}</GlassToolbar>
			</TooltipProvider>,
		);
		expect(queryByRole("radio", { name: t("editor.scenario.display-list") })).toBeNull();
		// Nothing follows the delete of the step, so no divider hangs after it
		expect(toolbar.querySelector("[role='separator']")).toBeNull();
		act(() => {
			fireEvent.click(getByRole("button", { name: t("editor.scenario.delete-step") }));
		});
		expect(stepPos(editor, "reason")).toBe(-1);
		expect(stepPos(editor, "loss")).toBeGreaterThan(-1);
		editor.destroy();
	});

	test("The scenario toolbar sets how answers look in every step", async () => {
		const editor = createEditor(threeSteps());
		const { container } = mount(editor);
		await act(async () => {});
		const pos = scenarioPos(editor);
		const { getByRole, queryByText } = render(
			<TooltipProvider>
				<GlassToolbar>{getBlockToolbarRegistry(editor).at(pos).actions}</GlassToolbar>
			</TooltipProvider>,
		);
		// Like the other blocks, the scenario's toolbar does not name the block; the two looks are one toggle group
		expect(queryByText(t("editor.scenario.name"))).toBeNull();
		expect(getByRole("radio", { name: t("editor.scenario.display-buttons") }).getAttribute("data-state")).toBe(
			"on",
		);
		act(() => {
			fireEvent.click(getByRole("radio", { name: t("editor.scenario.display-list") }));
		});
		await act(async () => {});
		expect(editor.state.doc.nodeAt(scenarioPos(editor)).attrs.display).toBe("list");
		expect(container.querySelectorAll("[data-qa='qa-scenario-list-trigger']")).toHaveLength(3);
		editor.destroy();
	});

	test("The scenario has the resize handle of an image at its edge, and a double click on it returns the column width", async () => {
		const wide = threeSteps();
		wide.content[1].attrs = { scale: "600px" };
		const editor = createEditor(wide);
		const { container } = mount(editor);
		await act(async () => {});
		expect(editor.state.doc.nodeAt(scenarioPos(editor)).attrs.scale).toBe("600px");
		act(() => {
			fireEvent.doubleClick(
				container.querySelector("[data-component='scenario'] [data-testid='component-resizer']"),
			);
		});
		await act(async () => {});
		expect(editor.state.doc.nodeAt(scenarioPos(editor)).attrs.scale).toBeNull();
		editor.destroy();
	});

	test("What a toolbar acts on is outlined: the selected scenario, the step with the cursor, the answer edited", async () => {
		const editor = createEditor(threeSteps());
		const { container } = mount(editor);
		await act(async () => {});
		const box = container.querySelector<HTMLElement>("[data-component='scenario'] [data-focusable]");
		expect(box.dataset.focusable).toBe("true");
		const outlined = () =>
			[...container.querySelectorAll<HTMLElement>(".scenario-step, [data-qa='qa-scenario-choice']")]
				.filter((element) => element.classList.contains("[outline-style:solid]"))
				.map((element) => element.dataset.stepId ?? "answer");
		expect(outlined()).toEqual([]);
		putCursorIn(editor, "type");
		await act(async () => {});
		expect(outlined()).toEqual(["type"]);
		act(() => {
			fireEvent.focus(inVisibleStep(container, "qa-scenario-choice-text"));
		});
		await act(async () => {});
		expect(outlined()).toEqual(["answer"]);
		editor.destroy();
	});

	test("A press in the scenario header outside the title selects the scenario", async () => {
		const editor = createEditor(threeSteps());
		const { container } = mount(editor);
		await act(async () => {});
		putCursorIn(editor, "type");
		act(() => {
			fireEvent.mouseDown(container.querySelector(".scenario-header"));
		});
		expect(resolveToolbarContext(editor.state)).toEqual({ kind: "node", pos: scenarioPos(editor) });
		editor.destroy();
	});

	test("A cursor in the title of the step on view brings up the step's toolbar", async () => {
		const editor = createEditor(threeSteps());
		const { container } = mount(editor);
		await act(async () => {});
		act(() => {
			editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 2)));
		});
		act(() => {
			fireEvent.focus(inVisibleStep(container, "qa-scenario-step-title"));
		});
		expect(resolveToolbarContext(editor.state)).toEqual({ kind: "container", pos: stepPos(editor, "type") });
		editor.destroy();
	});

	test("The scenario has a title of its own, and a cursor in it brings up the scenario's toolbar", async () => {
		const editor = createEditor(threeSteps());
		const { container } = mount(editor);
		await act(async () => {});
		const title = container.querySelector<HTMLInputElement>(".scenario-header input");
		expect(title.placeholder).toBe(t("editor.scenario.scenario-title"));
		// The header holds the title alone, without the kind and the number of steps
		expect([...container.querySelector(".scenario-header").children].map((el) => el.tagName)).toEqual(["H3"]);
		act(() => {
			fireEvent.focus(title);
		});
		const pos = scenarioPos(editor);
		expect(resolveToolbarContext(editor.state)).toEqual({ kind: "node", pos });
		expect(getBlockToolbarRegistry(editor).at(pos)).toBeTruthy();
		setInputValue.call(title, "Блокировка карты");
		title.dispatchEvent(new Event("input", { bubbles: true }));
		await act(async () => {});
		expect(editor.state.doc.nodeAt(scenarioPos(editor)).attrs.title).toBe("Блокировка карты");
		expect(resolveToolbarContext(editor.state)).toEqual({ kind: "node", pos });
		editor.destroy();
	});

	test("Enter in a choice adds the next one and Backspace in an empty choice removes it", async () => {
		const editor = createEditor(threeSteps());
		const { container } = mount(editor);
		await act(async () => {});
		const visible = () => container.querySelector(".scenario-step:not(.hidden)");
		await act(async () => {
			fireEvent.keyDown(visible().querySelector("[data-qa='qa-scenario-choice-text']"), { key: "Enter" });
		});
		expect(editor.state.doc.nodeAt(stepPos(editor, "type")).attrs.choices).toEqual([
			{ text: "Дебетовая", to: "reason" },
			{ text: "", to: "" },
		]);
		await act(async () => {
			fireEvent.keyDown(visible().querySelectorAll("[data-qa='qa-scenario-choice-text']")[1], {
				key: "Backspace",
			});
		});
		expect(editor.state.doc.nodeAt(stepPos(editor, "type")).attrs.choices).toEqual([
			{ text: "Дебетовая", to: "reason" },
		]);
		editor.destroy();
	});

	test("A step created from a choice goes to the end of the scenario and the choice leads to it", () => {
		const editor = createEditor(threeSteps());
		editor.view.dispatch(createStepForChoice(editor.state, stepPos(editor, "loss"), 0, "Утеря"));
		const scenarioNode = editor.state.doc.nodeAt(scenarioPos(editor));
		expect(scenarioNode.childCount).toBe(4);
		expect(scenarioNode.child(3).attrs).toEqual({ id: "утеря", title: "Утеря", choices: [] });
		expect(editor.state.doc.nodeAt(stepPos(editor, "loss")).attrs.choices).toEqual([]);

		editor.view.dispatch(closeHistory(editor.state.tr));
		editor.view.dispatch(createStepForChoice(editor.state, stepPos(editor, "reason"), 0, "Кража"));
		expect(editor.state.doc.nodeAt(stepPos(editor, "reason")).attrs.choices).toEqual([
			{ text: "Утеря", to: "кража" },
		]);
		editor.commands.undo();
		expect(editor.state.doc.nodeAt(scenarioPos(editor)).childCount).toBe(4);
		expect(editor.state.doc.nodeAt(stepPos(editor, "reason")).attrs.choices).toEqual([
			{ text: "Утеря", to: "loss" },
		]);
		editor.destroy();
	});

	test("Deleting a step removes only it, and the last step takes the scenario with it", () => {
		const editor = createEditor(doc(paragraph("Перед"), scenario(step("a", "A", "a"), step("b", "B", "b"))));
		editor.view.dispatch(deleteStep(editor.state, stepPos(editor, "b")));
		expect(editor.state.doc.nodeAt(scenarioPos(editor)).childCount).toBe(1);
		editor.view.dispatch(deleteStep(editor.state, stepPos(editor, "a")));
		expect(scenarioPos(editor)).toBe(-1);
		editor.destroy();
	});

	test("The cursor moving into a hidden step shows that step and the history records the jump", async () => {
		const editor = createEditor(threeSteps());
		const { container } = mount(editor);
		await act(async () => {});
		act(() => {
			editor.view.dispatch(
				editor.state.tr.setSelection(TextSelection.create(editor.state.doc, stepPos(editor, "loss") + 3)),
			);
		});
		expect(runnerOf(editor)).toEqual({ history: [{ stepId: "type", jump: true }], current: "loss" });
		expect(visibleSteps(container)).toEqual(["loss"]);
		editor.destroy();
	});

	test("The step on view stays the same when the text before the scenario changes", () => {
		const editor = createEditor(threeSteps());
		const pos = scenarioPos(editor);
		editor.view.dispatch(setEditorRunner(editor.state.tr, pos, { history: [], current: "reason" }));
		editor.view.dispatch(editor.state.tr.insertText("Еще ", 1));
		expect(scenarioPos(editor)).toBe(pos + 4);
		expect(runnerOf(editor).current).toBe("reason");
		editor.destroy();
	});

	test("A selection from the step on view to past the scenario stops at the step, so typing keeps the hidden steps", async () => {
		const content = threeSteps();
		content.content.push(paragraph("После сценария"));
		const editor = createEditor(content);
		mount(editor);
		await act(async () => {});
		const end = editor.state.doc.content.size - 2;
		act(() => {
			editor.view.dispatch(
				editor.state.tr.setSelection(TextSelection.create(editor.state.doc, stepPos(editor, "type") + 3, end)),
			);
		});
		act(() => {
			editor.view.dispatch(editor.state.tr.insertText("x"));
		});
		const ids: string[] = [];
		editor.state.doc.descendants((node) => {
			if (node.type.name === "step") ids.push(node.attrs.id);
			return true;
		});
		expect(ids).toEqual(["type", "reason", "loss"]);
		expect(editor.state.doc.lastChild.textContent).toBe("После сценария");
		editor.destroy();
	});

	test("A pasted copy of a scenario gets its own step ids, and its answers lead to its own steps", async () => {
		const editor = createEditor(threeSteps());
		mount(editor);
		await act(async () => {});
		const copied = NodeSelection.create(editor.state.doc, scenarioPos(editor)).content();
		const html = document.createElement("div");
		html.appendChild(DOMSerializer.fromSchema(editor.schema).serializeFragment(copied.content));
		act(() => {
			editor.commands.setTextSelection(1);
			let slice = DOMParser.fromSchema(editor.schema).parseSlice(html);
			editor.view.someProp("transformPasted", (transform) => {
				slice = transform(slice, editor.view, false);
			});
			editor.view.dispatch(editor.state.tr.replaceSelection(slice));
		});
		const steps: { id: string; to: string[] }[] = [];
		editor.state.doc.descendants((node) => {
			if (node.type.name === "step")
				steps.push({ id: node.attrs.id, to: node.attrs.choices.map((choice: { to: string }) => choice.to) });
			return true;
		});
		const ids = steps.map((step) => step.id);
		expect(new Set(ids).size).toBe(6);
		const copy = steps.slice(0, 3);
		expect(copy.map((step) => step.to)).toEqual([[copy[1].id], [copy[2].id], []]);
		expect(steps.slice(3).map((step) => step.id)).toEqual(["type", "reason", "loss"]);
		editor.destroy();
	});

	test("Select all inside a step selects that step only", () => {
		const editor = createEditor(threeSteps());
		editor.view.dispatch(
			editor.state.tr.setSelection(TextSelection.create(editor.state.doc, stepPos(editor, "type") + 3)),
		);
		selectStep(editor);
		const { from, to } = editor.state.selection;
		const typePos = stepPos(editor, "type");
		const typeEnd = typePos + editor.state.doc.nodeAt(typePos).nodeSize;
		expect(from).toBeGreaterThan(typePos);
		expect(to).toBeLessThan(typeEnd);
		expect(editor.state.doc.textBetween(from, to)).toBe("Какая карта?");
		editor.destroy();
	});
});
