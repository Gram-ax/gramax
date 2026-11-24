import parseSaltFlow from "./parseSaltFlow";
import renderSaltFlow from "./renderSaltFlow";

const screen = (name: string) => `:{{\nsalt\n{+ ${name} }\n}};`;

const draw = (source: string) => {
	const root = document.createElement("div");
	root.innerHTML = renderSaltFlow(parseSaltFlow(source));
	return root.firstElementChild as HTMLElement;
};

const FORK = `${screen("Сборка")}\nif (Собралось?) then (да)\n${screen("Файл")}\nelse (ошибка)\n${screen("Ошибка")}\nendif`;

describe("A flow is drawn as a column of screens", () => {
	test("screens in order, each a mockup, the whole flow out of reach of the keyboard", () => {
		const flow = draw(`${screen("Диалог")}\n-> Экспортировать;\n${screen("Сборка")}`);
		expect(flow.matches(".salt-flow[inert]")).toBe(true);
		const screens = [...flow.querySelectorAll(".salt-flow-screen")];
		expect(screens.map((node) => node.textContent)).toEqual(["Диалог", "Сборка"]);
		expect(screens.every((node) => node.querySelector(":scope > .salt"))).toBe(true);
	});

	test("the diagram's title heads the column, its markup kept and made safe", () => {
		const flow = draw(`title Экспорт <b>в PDF</b><script>alert(1)</script>\n${screen("Диалог")}`);
		const heading = flow.firstElementChild;
		expect(heading.className).toBe("salt-flow-heading");
		expect(heading.querySelector("b").textContent).toBe("в PDF");
		expect(flow.querySelector("script")).toBeNull();
		expect(draw(screen("Диалог")).querySelector(".salt-flow-heading")).toBeNull();
	});

	test("an arrow carries its label and ends at the card of the next screen", () => {
		const flow = draw(`${screen("Диалог")}\n-> Экспортировать;\n${screen("Сборка")}`);
		const edge = flow.querySelector(".salt-flow-edge");
		expect(edge.querySelector(".salt-flow-label").textContent).toBe("Экспортировать");
		expect(edge.classList).toContain("from-screen");
		expect(edge.classList).toContain("to-screen");
		expect(edge.querySelector(".salt-flow-head")).not.toBeNull();
	});

	test("a question stands on the line, its ways side by side in equal columns, each labelled", () => {
		const flow = draw(FORK);
		expect(flow.querySelector(".salt-flow-question").textContent).toBe("Собралось?");
		const branch = flow.querySelector<HTMLElement>(".salt-flow-branch");
		expect(branch.style.gridTemplateColumns).toMatch(/^repeat\(2,\s*1fr\)$/);
		const arms = [...branch.querySelectorAll(":scope > .salt-flow-arm")];
		expect(arms.map((arm) => arm.className)).toEqual([
			"salt-flow-arm to-right fork-r",
			"salt-flow-arm to-left fork-l",
		]);
		expect(arms.map((arm) => arm.querySelector(".salt-flow-label").textContent)).toEqual(["да", "ошибка"]);
	});

	test("ways meet again only where something follows them", () => {
		expect(draw(FORK).querySelector(".salt-flow-branch.meets")).toBeNull();
		const after = draw(`${FORK}\n${screen("Каталог")}`);
		expect(after.querySelector(".salt-flow-branch.meets")).not.toBeNull();
		expect(after.querySelectorAll(".salt-flow-arm.reaches")).toHaveLength(2);
	});

	test("a way that stops does not reach the meeting line", () => {
		const flow = draw(
			`${screen("Сборка")}\nif (Ок?) then (да)\n${screen("Файл")}\nstop\nelse (нет)\n${screen("Ошибка")}\nendif\n${screen("Каталог")}`,
		);
		const arms = [...flow.querySelectorAll(".salt-flow-arm")];
		expect(arms.map((arm) => arm.classList.contains("reaches"))).toEqual([false, true]);
	});

	test("a label stands between two pieces of its line, so it sits halfway", () => {
		const flow = draw(`${screen("Диалог")}\n-> Экспортировать;\n${screen("Сборка")}`);
		const parts = [...flow.querySelector(".salt-flow-edge").children].map((part) => part.getAttribute("class"));
		expect(parts).toEqual(["salt-flow-line", "salt-flow-label", "salt-flow-line", "salt-flow-head"]);
	});

	test("notes stand on both sides of their screen, which keeps the column's middle", () => {
		const flow = draw(`${screen("Скачана")}\nnote left: слева\nnote right: справа`);
		const noted = flow.querySelector(".salt-flow-noted");
		expect([...noted.children].map((part) => part.className)).toEqual([
			"salt-flow-notes left",
			"salt-flow-body",
			"salt-flow-notes right",
		]);
		expect(noted.querySelector(".salt-flow-notes.left").textContent).toBe("слева");
		expect(noted.querySelector(".salt-flow-body > .salt")).not.toBeNull();
	});

	test("no arrow leads to a screen after a stop", () => {
		const flow = draw(`${screen("Один")}\nstop\n${screen("Два")}`);
		expect(flow.querySelector(".salt-flow-edge")).toBeNull();
		expect(flow.querySelector(".salt-flow-gap")).not.toBeNull();
	});

	test("the way past an if without else is drawn only where the ways meet again", () => {
		const past = `${screen("Форма")}\nif (Ошибки?) then (да)\n${screen("Ошибки")}\nendif`;
		expect(draw(past).querySelectorAll(".salt-flow-arm")).toHaveLength(1);
		const meets = draw(`${past}\n${screen("Готово")}`);
		expect(meets.querySelectorAll(".salt-flow-arm.reaches")).toHaveLength(2);
	});

	test("an arrow back is left for the page to draw beside the column, its label made safe", () => {
		const flow = draw(
			`repeat\n${screen("Сборка")}\n${screen("Ошибка")}\nrepeat while (<img src=x onerror=alert(1)>Повторить)`,
		);
		const [link] = JSON.parse(flow.dataset.links);
		const ids = [...flow.querySelectorAll<HTMLElement>("[data-node]")].map((node) => node.dataset.node);
		expect(link).toMatchObject({ from: ids[1], to: ids[0] });
		expect(link.label).toContain("Повторить");
		expect(link.label).not.toMatch(/onerror|src=/);
	});

	test("a branch marks the halves of each way that the fork and the meeting line cross, for a page without scripts", () => {
		const flow = draw(
			[
				screen("Сохранено"),
				"if (Формат?) then (PDF)",
				screen("PDF"),
				"elseif (DOCX)",
				screen("Word"),
				"stop",
				"else (HTML)",
				screen("HTML"),
				"endif",
				screen("Готово"),
			].join("\n"),
		);
		const bars = [...flow.querySelectorAll(".salt-flow-arm")].map((arm) =>
			[...arm.classList].filter((name) => /^(fork|meet)-/.test(name)),
		);
		expect(bars).toEqual([
			["fork-r", "meet-r"],
			["fork-l", "fork-r", "meet-l", "meet-r"],
			["fork-l", "meet-l"],
		]);
	});

	test("ways that do not meet again are crossed by the fork alone", () => {
		const bars = [...draw(FORK).querySelectorAll(".salt-flow-arm")].map((arm) =>
			[...arm.classList].filter((name) => /^(fork|meet)-/.test(name)),
		);
		expect(bars).toEqual([["fork-r"], ["fork-l"]]);
	});

	test("labels and questions keep only safe markup", () => {
		const flow = draw(`${screen("А")}\n-> <script>alert(1)</script><b>дальше</b>;\n${screen("Б")}`);
		expect(flow.querySelector("script")).toBeNull();
		expect(flow.querySelector(".salt-flow-label b").textContent).toBe("дальше");
	});
});
