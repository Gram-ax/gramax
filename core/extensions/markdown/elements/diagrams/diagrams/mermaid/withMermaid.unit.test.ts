import getGanttModel from "./gantt/getGanttModel";
import withMermaid from "./withMermaid";

jest.unmock("mermaid");

const ganttOf = (...names: string[]) =>
	`gantt\n    dateFormat YYYY-MM-DD\n${names.map((name) => `    ${name} :2026-10-12, 1d`).join("\n")}`;

const pause = () => new Promise((resolve) => setTimeout(resolve, Math.random() * 3));

describe("Mermaid calls in a queue", () => {
	test("diagrams parsed together keep their own tasks", async () => {
		for (let run = 0; run < 50; run++) {
			const [first, second, neighbour] = await Promise.all([
				withMermaid((mermaid) => getGanttModel(mermaid, ganttOf("Альфа", "Бета"))),
				withMermaid((mermaid) => getGanttModel(mermaid, ganttOf("Гамма"))),
				withMermaid(async (mermaid) => {
					const diagram = await mermaid.mermaidAPI.getDiagramFromText(ganttOf("Дельта"));
					await pause();
					return (diagram.db as unknown as { getTasks: () => { task: string }[] }).getTasks();
				}),
			]);

			expect(first.tasks.map((task) => task.name)).toEqual(["Альфа", "Бета"]);
			expect(second.tasks.map((task) => task.name)).toEqual(["Гамма"]);
			expect(neighbour.map((task) => task.task.trim())).toEqual(["Дельта"]);
		}
		// Fifty rounds of three parses: the race shows up in a few of them, and a loaded machine needs the time.
	}, 60_000);

	test("a failed call does not stop the next one", async () => {
		await expect(withMermaid(() => Promise.reject(new Error("broken")))).rejects.toThrow("broken");
		expect(await withMermaid(async () => "next")).toBe("next");
	});
});
