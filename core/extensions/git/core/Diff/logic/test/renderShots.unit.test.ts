import changeStops from "@ext/git/core/Diff/logic/changeStops";
import collapseDeleted, { collapseDeletedKey } from "@ext/git/core/Diff/logic/collapseDeleted";
import compareDocuments from "@ext/git/core/Diff/logic/compareDocuments";
import insertedText from "@ext/git/core/Diff/logic/insertedText";
import movedMarkers from "@ext/git/core/Diff/logic/movedMarkers";
import movedMarkersPlugin from "@ext/git/core/Diff/logic/movedMarkersPlugin";
import onlyChanges, { onlyChangesKey, setOnlyChanges } from "@ext/git/core/Diff/logic/onlyChanges";
import UiLanguage from "@ext/localization/core/model/Language";
import { AppSettings } from "@ext/settings/levels/app-settings";
import { cachedSettingsStore } from "@ext/settings/logic/cachedSettingsStore";
import { diffSnapshot } from "@gaurussel/tiptap-diff-utility";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";
import { Schema } from "prosemirror-model";
import { EditorState, Plugin } from "prosemirror-state";
import { EditorView } from "prosemirror-view";

// Not a test: renders HTML snapshots of real decorations for visual review.
//   RENDER_DIFF_SHOTS=/tmp/shots bun run test:unit --testPathPattern renderShots
const outDir = process.env.RENDER_DIFF_SHOTS;

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		heading: { group: "block", content: "text*", toDOM: () => ["h2", 0] },
		paragraph: { group: "block", content: "text*", toDOM: () => ["p", 0] },
		text: { inline: true },
	},
	marks: {},
});

const OPTIONS = {
	minSimilarity: AppSettings.contentCompare.minSimilarity.default,
	sensitivity: AppSettings.contentCompare.sensitivity.default,
	minMatchLength: AppSettings.contentCompare.minMatchLength.default,
};

const doc = (blocks: [string, string][]) =>
	schema.node(
		"doc",
		null,
		blocks.map(([type, text]) => schema.node(type, null, text ? [schema.text(text)] : [])),
	);

// base.css carries the app font; without it snapshots render the wrong font.
const styles = [
	...["vars.css", "themes.css", "base.css", "ProseMirror.css", "article.css"].map((name) =>
		join(__dirname, "..", "..", "..", "..", "..", "..", "styles", name),
	),
	join(__dirname, "..", "..", "styles", "diff.css"),
]
	.map((path) => readFileSync(path, "utf8"))
	.join("\n");

const shot = (
	name: string,
	before: ReturnType<typeof doc>,
	after: ReturnType<typeof doc>,
	collapsedMode = false,
	expandDeleted = false,
	expandInline = false,
) => {
	// Use `compareDocuments`, not `Diff.diff()`: raw `BlockChange` lacks `from`, and collapse
	// thresholds silently never fire.
	const changes = compareDocuments(before, after, schema, OPTIONS);
	// Collapsing relies on the `node-<type>` class that product node views set.
	const decorations = diffSnapshot(before, after, schema, {
		...OPTIONS,
		renderDeletedNode: (node) => {
			const wrapper = document.createElement("div");
			wrapper.className = `diff-deleted-block node-${node.type.name}`;
			const inner = document.createElement(node.type.name === "heading" ? "h2" : "p");
			inner.textContent = node.textContent;
			wrapper.appendChild(inner);
			return wrapper;
		},
	});
	const markers = movedMarkers(changes, before, after);

	const place = document.createElement("div");
	document.body.appendChild(place);

	const view = new EditorView(place, {
		state: EditorState.create({
			doc: after,
			plugins: [
				new Plugin({ props: { decorations: () => decorations } }),
				collapseDeleted(() => changes),
				insertedText(() => changes),
				movedMarkersPlugin(() => markers),
				onlyChanges(),
			],
		}),
	});

	view.dispatch(
		view.state.tr.setMeta(onlyChangesKey, {
			type: "model",
			stops: changeStops(changes),
			keepVisible: markers.filter((marker) => marker.side === "from").map((marker) => marker.pos),
		}),
	);

	if (collapsedMode) setOnlyChanges(view, true);

	if (expandDeleted) {
		const marker = view.dom.querySelector<HTMLElement>(".diff-deleted-marker");
		marker?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
	}

	if (expandInline) {
		const marker = view.dom.querySelector<HTMLElement>(".diff-inline-collapsible");
		marker?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
	}

	// Theme tokens are scoped under `[data-theme]`.
	const html = `<!doctype html>
<html lang="ru" data-theme="light"><head><meta charset="utf-8"><title>${name}</title><style>${styles}</style>
<style>
	:root { --secondary-bg: 0 0% 100%; --primary-bg: 0 0% 100%; }
	body { margin: 0; background: var(--color-article-bg); color: var(--color-article-text); }
	.shot { max-width: 46rem; margin: 0 auto; padding: 2.5rem 3rem; position: relative; }
	.shot h2 { margin-top: 1.4em; }
	.caption { font: 600 0.75rem/1.4 system-ui; letter-spacing: 0.06em; text-transform: uppercase; color: var(--color-placeholder); margin-bottom: 1.5rem; }
</style>
</head><body><div class="shot article"><div class="caption">${name}</div>${view.dom.outerHTML}</div></body></html>`;

	writeFileSync(join(outDir, `${name}.html`), html);
	const expanded = collapseDeletedKey.getState(view.state);
	view.destroy();
	place.remove();
	return { changes: changes.length, expanded: expanded?.size ?? 0 };
};

(outDir ? describe : describe.skip)("diff shots", () => {
	beforeAll(() => {
		// biome-ignore lint/suspicious/noExplicitAny: test environment stub
		(document as any).elementFromPoint = () => null;
		cachedSettingsStore.getState().set("general.language", UiLanguage.ru);
		if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
	});

	it("renders the language of changes", () => {
		const before = doc([
			["heading", "Регламент публикации"],
			["paragraph", "Черновик проходит проверку редактора и только потом уходит в общий доступ."],
			["paragraph", "Абзац, который удалили целиком, чтобы был виден шов на его месте."],
			["paragraph", "Сроки согласования не превышают двух рабочих дней."],
		]);
		const after = doc([
			["heading", "Регламент публикации"],
			["paragraph", "Черновик проходит проверку редактора и уходит в общий доступ после согласования."],
			["paragraph", "Сроки согласования не превышают двух рабочих дней."],
			["paragraph", "Новый абзац про то, кто именно согласовывает изменения."],
		]);

		expect(shot("1-yazyk-izmenenij", before, after).changes).toBeGreaterThan(0);
		expect(shot("1b-udalenie-raskryto", before, after, false, true).changes).toBeGreaterThan(0);
	});

	it("renders a collapsed inline deletion", () => {
		const before = doc([
			["heading", "Расчет расстояния"],
			[
				"paragraph",
				"Система считает пройденное расстояние в километрах за день, за месяц и между точками маршрута. Точность расчета — до ста метров. Результат виден в карточке сотрудника.",
			],
			["paragraph", "Отчет выгружается в Excel."],
		]);
		const after = doc([
			["heading", "Расчет расстояния"],
			[
				"paragraph",
				"Система считает пройденное расстояние в километрах за день, за месяц и между точками маршрута. Погрешность не превышает половины километра при любом масштабе карты. Итог выводится отдельным отчетом по каждому маршруту.",
			],
			["paragraph", "Отчет выгружается в Excel."],
		]);

		const collapsed = shot("1c-svernutoe-predlozhenie", before, after);
		expect(collapsed.changes).toBeGreaterThan(0);

		expect(shot("1d-predlozhenie-raskryto", before, after, false, false, true).changes).toBeGreaterThan(0);
	});

	it("renders a moved block", () => {
		const before = doc([
			["heading", "Порядок работ"],
			["paragraph", "Первый шаг: собрать требования."],
			["paragraph", "Второй шаг: согласовать смету."],
			["paragraph", "Третий шаг: подписать акт."],
		]);
		const after = doc([
			["heading", "Порядок работ"],
			["paragraph", "Второй шаг: согласовать смету."],
			["paragraph", "Третий шаг: подписать акт."],
			["paragraph", "Первый шаг: собрать требования."],
		]);

		expect(shot("2-peremeshchenie", before, after).changes).toBeGreaterThan(0);
	});

	it("renders only-changes mode", () => {
		const blocks: [string, string][] = [["heading", "Инструкция по обслуживанию"]];
		for (let index = 1; index <= 14; index++) {
			blocks.push(["paragraph", `Пункт ${index}. Обычный текст инструкции, которого правка не касается.`]);
		}
		const before = doc(blocks);
		const changed: [string, string][] = blocks.map((block, index) =>
			index === 12 ? ["paragraph", "Пункт 12. Значение допуска изменено с 0,5 мм на 0,2 мм."] : block,
		);

		expect(shot("3-tolko-izmeneniya", before, doc(changed), true).changes).toBeGreaterThan(0);
		expect(shot("4-vsya-statya", before, doc(changed), false).changes).toBeGreaterThan(0);
	});
});
