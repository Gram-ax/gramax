import { buildElementTextIndex } from "@components/Article/SearchHandler/logic/ArticleSearchFragmentHander";
import t from "@ext/localization/locale/translate";
import type { StepAttrs } from "@ext/markdown/elements/scenario/model/types";
import Scenario from "@ext/markdown/elements/scenario/render/component/Scenario";
import Step from "@ext/markdown/elements/scenario/render/component/Step";
import { DEFAULT_MAP_ZOOM, scenarioMapZoom } from "@ext/markdown/elements/scenario/render/logic/scenarioMapViewStore";
import { scenarioSearchHighlighter } from "@ext/markdown/elements/scenario/render/logic/scenarioSearchHighlighter";
import { act, fireEvent, render, waitFor, within } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { renderToString } from "react-dom/server";

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: { conf: { isReadOnly: true } } },
}));
jest.mock("@ui-kit/Icon", () => ({
	...jest.requireActual("@ui-kit/Icon"),
	Icon: () => null,
}));

const steps: StepAttrs[] = [
	{
		id: "type",
		title: "Тип карты",
		choices: [
			{ text: "Дебетовая", to: "reason" },
			{ text: "Не знает", to: "search" },
			{ text: "Без шага", to: "" },
		],
	},
	{ id: "search", title: "Поиск карты", choices: [{ text: "Нашли", to: "reason" }] },
	{
		id: "reason",
		title: "Причина",
		choices: [
			{ text: "Утеря", to: "loss" },
			{ text: "Назад к типу", to: "type" },
		],
	},
	{ id: "loss", title: "Утеря", choices: [] },
];

const scenario = (isPrint = false) => (
	<TooltipProvider>
		<Scenario isPrint={isPrint}>
			{steps.map((step) => (
				<Step isPrint={isPrint} key={step.id} {...step}>
					<p>{`Текст шага ${step.title}`}</p>
				</Step>
			))}
		</Scenario>
	</TooltipProvider>
);

const renderScenario = (isPrint = false) => render(scenario(isPrint));

const visibleStep = (container: HTMLElement) =>
	[...container.querySelectorAll<HTMLElement>(".scenario-steps > .scenario-step:not(.hidden)")].map(
		(element) => element.dataset.stepId,
	);

const choicesOf = (container: HTMLElement) =>
	[...container.querySelectorAll<HTMLElement>(".scenario-steps > .scenario-step:not(.hidden) .scenario-choice")].map(
		(element) => element.textContent,
	);

const historyRows = (container: HTMLElement) =>
	[...container.querySelectorAll<HTMLElement>("[data-qa='qa-scenario-history-row']")].map((row) => row.textContent);

const clickHistoryRow = (container: HTMLElement, position: number) =>
	fireEvent.click(container.querySelectorAll("[data-qa='qa-scenario-history-row']")[position]);

const visibleNumber = (container: HTMLElement) =>
	container.querySelector(".scenario-steps > .scenario-step:not(.hidden) .scenario-step-number").textContent;

// The steps on the map itself, not on the small copy of it in the corner.
const mapSteps = (container: HTMLElement) => [
	...container.querySelectorAll<SVGGElement>(".scenario-map-canvas > div:first-child [data-flowchart-node]"),
];

const clickChoice = (container: HTMLElement, text: string) => {
	const step = container.querySelector<HTMLElement>(".scenario-steps > .scenario-step:not(.hidden)");
	fireEvent.click(within(step).getByText(text).closest("button"));
};

describe("Scenario on the portal", () => {
	test("Only the first step shows, with its choices and where they lead; a choice without a step is not shown", () => {
		const { container } = renderScenario();
		expect(visibleStep(container)).toEqual(["type"]);
		expect(choicesOf(container)).toEqual(["Дебетовая→ Причина", "Не знает→ Поиск карты"]);
	});

	test("A choice opens its step and the passed step folds into a numbered row with the answer", () => {
		const { container } = renderScenario();
		expect(visibleNumber(container)).toBe("1");
		clickChoice(container, "Дебетовая");
		expect(visibleStep(container)).toEqual(["reason"]);
		expect(historyRows(container)).toEqual(["1Тип карты · Дебетовая"]);
		expect(visibleNumber(container)).toBe("2");
	});

	test("A step named like its choice shows the arrow alone", () => {
		const { container } = renderScenario();
		clickChoice(container, "Дебетовая");
		expect(choicesOf(container)).toEqual(["Утеря→", "Назад к типу→ Тип карты"]);
	});

	test("A click on a passed step returns to it, and another answer there rebuilds the path", () => {
		const { container } = renderScenario();
		clickChoice(container, "Дебетовая");
		clickChoice(container, "Утеря");
		expect(historyRows(container)).toEqual(["1Тип карты · Дебетовая", "2Причина · Утеря"]);
		expect(visibleNumber(container)).toBe("3");

		clickHistoryRow(container, 1);
		expect(visibleStep(container)).toEqual(["reason"]);
		expect(historyRows(container)).toEqual(["1Тип карты · Дебетовая"]);

		clickHistoryRow(container, 0);
		expect(visibleStep(container)).toEqual(["type"]);
		expect(historyRows(container)).toEqual([]);
		clickChoice(container, "Не знает");
		expect(historyRows(container)).toEqual(["1Тип карты · Не знает"]);
		expect(visibleStep(container)).toEqual(["search"]);
	});

	test("Answers as a list are set for the scenario: every step shows a drop-down list", () => {
		const { container } = render(
			<TooltipProvider>
				<Scenario display="list">
					{steps.map((step) => (
						<Step key={step.id} {...step}>
							<p>{`Текст шага ${step.title}`}</p>
						</Step>
					))}
				</Scenario>
			</TooltipProvider>,
		);
		const visible = container.querySelector(".scenario-steps > .scenario-step:not(.hidden)");
		expect(visible.querySelector("[role='combobox']")).not.toBeNull();
		expect(visible.querySelectorAll(".scenario-choice")).toHaveLength(0);
	});

	test("A step without choices ends the scenario with no note under it", () => {
		const { container } = renderScenario();
		clickChoice(container, "Дебетовая");
		clickChoice(container, "Утеря");
		const step = container.querySelector(".scenario-steps > .scenario-step:not(.hidden)");
		expect(step.querySelector(".scenario-choices")).toBeNull();
		expect(step.textContent).toBe("3УтеряТекст шага Утеря");
	});

	test("Digits pick a choice and Backspace goes back in the scenario touched last", () => {
		const { container } = renderScenario();
		fireEvent.pointerDown(container.querySelector("[data-component='scenario']"));
		fireEvent.keyDown(document, { key: "2" });
		expect(visibleStep(container)).toEqual(["search"]);
		fireEvent.keyDown(document, { key: "Backspace" });
		expect(visibleStep(container)).toEqual(["type"]);
	});

	test("Digits and Backspace stay with the page until the reader touches the scenario", () => {
		const { container } = renderScenario();
		const event = new KeyboardEvent("keydown", { key: "2", bubbles: true, cancelable: true });
		document.dispatchEvent(event);
		expect(event.defaultPrevented).toBe(false);
		expect(visibleStep(container)).toEqual(["type"]);
	});

	test("A click on a step of the map opens it and the history records the jump", async () => {
		const { container } = renderScenario();
		clickChoice(container, "Дебетовая");
		await waitFor(() => expect(mapSteps(container)).toHaveLength(4));
		fireEvent.click(mapSteps(container).find((node) => node.dataset.flowchartNode === "loss"));
		expect(visibleStep(container)).toEqual(["loss"]);
		expect(historyRows(container)).toEqual(["1Тип карты · Дебетовая", `2Причина · ${t("editor.scenario.jump")}`]);
		clickHistoryRow(container, 1);
		expect(visibleStep(container)).toEqual(["reason"]);
	});

	test("The map moves inside its frame to the current step and leaves the article where it is", async () => {
		const scrollIntoView = jest.fn();
		Element.prototype.scrollIntoView = scrollIntoView;
		const width = jest.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200);
		const height = jest.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(200);
		try {
			const { container } = renderScenario();
			await waitFor(() => expect(mapSteps(container)).toHaveLength(4));
			const layer = () =>
				container.querySelector<HTMLElement>(".scenario-map-canvas > div > div").style.transform;
			const before = layer();
			clickChoice(container, "Дебетовая");
			expect(layer()).not.toBe(before);
			expect(scrollIntoView).not.toHaveBeenCalled();
		} finally {
			width.mockRestore();
			height.mockRestore();
			delete Element.prototype.scrollIntoView;
		}
	});

	test("Print shows the whole map first, then every step in the order of the choices, as plain blocks, without the path", async () => {
		const { container } = renderScenario(true);
		await act(async () => {});
		const root = container.querySelector("[data-component='scenario']");
		await waitFor(() => expect(root.querySelectorAll(".scenario-print-map [data-flowchart-node]")).toHaveLength(4));
		const map = root.querySelector(".scenario-print-map");
		const firstStep = root.querySelector("h4.scenario-step-title");
		expect(map.compareDocumentPosition(firstStep) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		// Without a title the scenario has no header: no kind, no number of steps
		expect(root.querySelector(".scenario-header")).toBeNull();
		const titles = [...root.querySelectorAll<HTMLElement>(":scope > h4.scenario-step-title")];
		expect(titles.map((title) => title.dataset.stepId)).toEqual(["type", "search", "reason", "loss"]);
		expect(root.querySelector(":scope > p").textContent).toBe("Текст шага Тип карты");
		expect(container.querySelector(".scenario-history")).toBeNull();
		expect(container.querySelector(".scenario-step-number")).toBeNull();
		expect(container.querySelector(".scenario-map")).toBeNull();
		const links = [...root.querySelectorAll<HTMLAnchorElement>(".scenario-choice")].map((link) =>
			link.getAttribute("href"),
		);
		expect(links).toEqual(["#reason", "#search", "#reason", "#loss", "#type"]);
	});
});

describe("Scenario map size", () => {
	const mapShare = (container: HTMLElement) =>
		container.querySelectorAll<HTMLElement>("[data-panel-size]")[1].getAttribute("data-panel-size");
	const resizer = (container: HTMLElement) =>
		container.querySelector<HTMLElement>("[data-qa='qa-scenario-map-resizer']");

	beforeEach(() => {
		localStorage.clear();
		scenarioMapZoom.setState({ zoom: DEFAULT_MAP_ZOOM });
	});

	test("The kit's handle between the steps and the map widens the map up to its limit; a double click returns it", () => {
		const { container } = renderScenario();
		expect(mapShare(container)).toBe("45.0");
		fireEvent.keyDown(resizer(container), { key: "ArrowLeft" });
		expect(mapShare(container)).toBe("55.0");
		fireEvent.keyDown(resizer(container), { key: "ArrowLeft" });
		expect(mapShare(container)).toBe("60.0");
		fireEvent.doubleClick(resizer(container));
		expect(mapShare(container)).toBe("45.0");
	});

	test("A reader gets no handle to resize the block", () => {
		const { container } = renderScenario();
		expect(container.querySelector("[data-testid='component-resizer']")).toBeNull();
	});

	const widenAndZoomIn = async () => {
		const first = renderScenario();
		await waitFor(() => expect(mapSteps(first.container)).toHaveLength(4));
		fireEvent.keyDown(resizer(first.container), { key: "ArrowLeft" });
		fireEvent.click(
			within(first.container.querySelector(".scenario-map")).getByRole("button", {
				name: t("editor.scenario.map-zoom-in"),
			}),
		);
		// The kit saves the split a moment after it moves.
		await waitFor(() => expect(localStorage.getItem("react-resizable-panels:scenario-map")).toContain("55"));
		first.unmount();
	};

	test("The width and the scale of the map stay for the next scenario", async () => {
		const width = jest.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200);
		const height = jest.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(200);
		try {
			await widenAndZoomIn();

			const { container } = renderScenario();
			await waitFor(() => expect(mapSteps(container)).toHaveLength(4));
			expect(mapShare(container)).toBe("55.0");
			const layer = container.querySelector<HTMLElement>(".scenario-map-canvas > div > div").style.transform;
			expect(layer).toContain(`scale(${DEFAULT_MAP_ZOOM * 1.25})`);
		} finally {
			width.mockRestore();
			height.mockRestore();
		}
	});

	test("The server's markup hydrates as it is, whatever width and scale the reader saved", async () => {
		const width = jest.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200);
		const height = jest.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(200);
		const errors = jest.spyOn(console, "error").mockImplementation(() => {});
		try {
			// The server knows no reader: it draws the default width and scale.
			const container = document.createElement("div");
			container.innerHTML = renderToString(scenario());
			await widenAndZoomIn();
			errors.mockClear();

			document.body.appendChild(container);
			const hydrated = render(scenario(), { container, hydrate: true });
			await waitFor(() => expect(mapShare(hydrated.container)).toBe("55.0"));
			expect(
				errors.mock.calls.map(([message]) => String(message)).filter((m) => /did not match|hydrat/i.test(m)),
			).toEqual([]);
		} finally {
			errors.mockRestore();
			width.mockRestore();
			height.mockRestore();
		}
	});
});

describe("Scenario in search", () => {
	test("A search hit in a hidden step opens that step", () => {
		const { container } = renderScenario();
		const hit = [...container.querySelectorAll("p")].find((p) => p.textContent === "Текст шага Причина");
		act(() => scenarioSearchHighlighter(hit));
		expect(visibleStep(container)).toEqual(["reason"]);
		expect(historyRows(container)).toEqual([]);
	});

	test("Search counts the text of the steps, not the answers, the path or the numbers", () => {
		const { container } = renderScenario();
		clickChoice(container, "Дебетовая");
		const text = buildElementTextIndex(container).get(container.firstElementChild);
		expect(text).toContain("Текст шага Тип карты");
		expect(text).toContain("Причина");
		expect(text).not.toContain("Дебетовая");
		expect(text).not.toContain("Утеря→");
		expect(text).not.toMatch(/\b2\b/);
	});
});

describe("Scenario on paper", () => {
	test("A step with a repeated id or without one is printed once, with its own text", () => {
		const printed: StepAttrs[] = [
			{ id: "start", title: "Начало", choices: [{ text: "Дальше", to: "next" }] },
			{ id: "next", title: "Дальше", choices: [] },
			{ id: "next", title: "Повтор", choices: [] },
			{ id: "", title: "Без id", choices: [] },
		];
		const { container } = render(
			<TooltipProvider>
				<Scenario isPrint>
					{printed.map((step, index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: the ids repeat on purpose
						<Step isPrint key={index} {...step}>
							<p>{`Текст ${step.title}`}</p>
						</Step>
					))}
				</Scenario>
			</TooltipProvider>,
		);
		expect([...container.querySelectorAll("p")].map((p) => p.textContent)).toEqual([
			"Текст Начало",
			"Текст Дальше",
			"Текст Повтор",
			"Текст Без id",
		]);
	});
});

describe("Scenario inside a step", () => {
	const inner: StepAttrs[] = [
		{ id: "in-a", title: "Внутри А", choices: [{ text: "Во внутреннее Б", to: "in-b" }] },
		{ id: "in-b", title: "Внутри Б", choices: [] },
	];
	const outer: StepAttrs[] = [
		{ id: "out-a", title: "Снаружи А", choices: [{ text: "Во внешнее Б", to: "out-b" }] },
		{ id: "out-b", title: "Снаружи Б", choices: [] },
	];
	const renderNested = () =>
		render(
			<TooltipProvider>
				<Scenario>
					<Step key="out-a" {...outer[0]}>
						<p>Текст снаружи А</p>
					</Step>
					<Step key="out-b" {...outer[1]}>
						<Scenario>
							{inner.map((step) => (
								<Step key={step.id} {...step}>
									<p>{`Текст ${step.title}`}</p>
								</Step>
							))}
						</Scenario>
					</Step>
				</Scenario>
			</TooltipProvider>,
		);
	const shown = (container: HTMLElement) =>
		[...container.querySelectorAll<HTMLElement>(".scenario-step")]
			.filter((step) => !step.closest(".hidden"))
			.map((step) => step.dataset.stepId);

	test("A search hit in a step of a scenario inside a hidden step opens both steps", () => {
		const { container } = renderNested();
		const hit = [...container.querySelectorAll("p")].find((p) => p.textContent === "Текст Внутри Б");
		act(() => scenarioSearchHighlighter(hit));
		expect(shown(container)).toEqual(["out-b", "in-b"]);
	});

	test("Digits go to the scenario inside the step the reader pressed, not to the one around it", () => {
		const { container } = renderNested();
		act(() =>
			scenarioSearchHighlighter(
				[...container.querySelectorAll("p")].find((p) => p.textContent === "Текст Внутри А"),
			),
		);
		const innerStep = container.querySelector<HTMLElement>("[data-step-id='in-a']");
		fireEvent.pointerDown(innerStep);
		fireEvent.keyDown(document, { key: "1" });
		expect(shown(container)).toEqual(["out-b", "in-b"]);
	});
});

describe("Scenario and anchors", () => {
	// jsdom has no scrolling; the anchor scrolls to the scenario on the next frame
	beforeEach(() => {
		Element.prototype.scrollIntoView = jest.fn();
	});
	afterEach(() => {
		delete Element.prototype.scrollIntoView;
	});

	test("A heading with the same id as a step keeps its anchor: the scenario stays on its first step", () => {
		window.location.hash = "#reason";
		try {
			const heading = document.createElement("h2");
			heading.id = "reason";
			document.body.appendChild(heading);
			const { container } = renderScenario();
			expect(visibleStep(container)).toEqual(["type"]);
			heading.remove();
		} finally {
			window.location.hash = "";
		}
	});

	test("A link to a step opens the scenario on that step", () => {
		window.location.hash = "#reason";
		try {
			const { container } = renderScenario();
			expect(visibleStep(container)).toEqual(["reason"]);
		} finally {
			window.location.hash = "";
		}
	});
});
