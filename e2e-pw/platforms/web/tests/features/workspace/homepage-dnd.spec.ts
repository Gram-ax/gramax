import { expect, type Locator, type Page } from "@playwright/test";
import { homeTest } from "@web/fixtures/home.fixture";

const catalog = (title: string) => ({
	".doc-root.yaml": `title: ${title}\ndescription: ${title} documentation\n`,
	"_index.md": `---\ntitle: ${title}\n---\n`,
});

const TITLES = [
	"Alpha",
	"Beta",
	"Gamma",
	"Delta",
	"Epsilon",
	"Zeta",
	"Eta",
	"Theta",
	"Iota",
	"Kappa",
	"Lambda",
	"Mu",
	"Nu",
	"Xi",
	"Omicron",
	"Pi",
	"Rho",
	"Sigma",
	"Tau",
	"Upsilon",
	"Phi",
	"Chi",
	"Psi",
	"Omega",
	"Aleph",
];

const yamlItem = (item: string) => `        - ${item}\n`;
const card = (title: string) => yamlItem(`{ type: catalog, name: ${title.toLowerCase()} }`);
// every HTML widget is named "HTML": the widgets are told apart by their order on the page
const HTML_WIDGETS = [
	"notes",
	"first",
	"second",
	"third",
	"banner",
	"fourth",
	"roadmap",
	"memo",
	"board",
	"plan",
	"neighbor",
	"growing",
];
const htmlWidget = (id: string, w: number, h: number) =>
	`{ type: widget, id: ${id}, widget: html, w: ${w}, h: ${h}, props: { html: "<p>${id}</p>" } }`;
const folder = (id: string, title: string, ...titles: string[]) =>
	yamlItem(
		`{ type: section, id: ${id}, title: ${title}, view: folder, items: [${titles.map((name) => `{ type: catalog, name: ${name.toLowerCase()} }`).join(", ")}] }`,
	);
const section = (id: string, title: string, items: string) =>
	`    - type: section\n      id: ${id}\n      title: ${title}\n      view: section\n      items:\n${items}`;

// every scenario has a section of its own: a catalog may stand in one place only, or the layout cannot be edited
const WORKSPACE = `name: Drag and drop\nlayout:\n  items:\n${[
	section(
		"widgets",
		"Widgets",
		card("Alpha") + card("Beta") + card("Gamma") + card("Delta") + yamlItem(htmlWidget("notes", 2, 2)),
	),
	section(
		"tail",
		"Tail",
		yamlItem(htmlWidget("first", 1, 2)) +
			yamlItem(htmlWidget("second", 1, 2)) +
			yamlItem(htmlWidget("third", 1, 2)) +
			card("Epsilon") +
			yamlItem(htmlWidget("banner", 4, 1)) +
			yamlItem(htmlWidget("fourth", 1, 2)) +
			card("Zeta"),
	),
	section("wide", "Wide", yamlItem(htmlWidget("roadmap", 2, 2)) + card("Eta")),
	section("merge", "Merge", card("Theta") + card("Iota")),
	section("source", "Source", card("Kappa") + card("Lambda")),
	section("target", "Target", card("Mu")),
	section("shelves", "Shelves", folder("shelf", "Shelf", "Nu", "Xi") + card("Omicron")),
	section("pass", "Pass", card("Pi") + card("Rho") + card("Sigma")),
	section("boxes", "Boxes", folder("box", "Box", "Tau", "Upsilon") + card("Phi")),
	section("memo", "Memo", yamlItem(htmlWidget("memo", 1, 2)) + card("Chi")),
	section("keys", "Keys", card("Psi") + card("Omega") + yamlItem(htmlWidget("board", 1, 2))),
	section("resize", "Resize", yamlItem(htmlWidget("plan", 1, 2)) + yamlItem(htmlWidget("neighbor", 1, 2))),
	section("grow", "Grow", card("Aleph") + yamlItem(htmlWidget("growing", 2, 2))),
].join("")}`;

homeTest.use({
	isolated: true,
	files: {
		"workspace.yaml": WORKSPACE,
		...Object.fromEntries(TITLES.map((title) => [title.toLowerCase(), catalog(title)])),
	},
});

const enterEditMode = async (page: Page) => {
	await page.getByRole("button", { name: "Account" }).click();
	await page.getByText("Configure home view", { exact: true }).click();
	await expect(page.getByText("Editing personal view", { exact: true })).toBeVisible();
	// the draggable layer replaces the static one a moment later; its handles are what a drag needs
	await expect(page.getByRole("button", { name: "Move section" }).first()).toBeVisible();
};

const catalogItem = (page: Page, title: string) =>
	page.getByRole("button", { name: `${title} ${title} documentation` }).first();
const widgetItem = (page: Page, id: string) =>
	page
		.getByRole("button", { name: "HTML", exact: true })
		.or(page.getByRole("article", { name: "HTML", exact: true }))
		.nth(HTML_WIDGETS.indexOf(id));
const folderItem = (page: Page, title: string) => page.getByRole("button", { name: new RegExp(`^${title}`) }).first();

type Point = { x: number; y: number };

const topLeft = async (item: Locator): Promise<Point> => {
	const box = await item.boundingBox();
	expect(box, "item is on screen").not.toBeNull();
	return { x: box!.x, y: box!.y };
};

/** Grabs the item near its top-left corner and carries that corner over `to`; the button stays pressed. */
const carry = async (page: Page, item: Locator, to: Point) => {
	const from = await topLeft(item);
	const grab = { x: from.x + 12, y: from.y + 12 };
	await page.mouse.move(grab.x, grab.y);
	await page.mouse.down();
	// past the 8 px the pointer sensor waits for before a drag starts
	await page.mouse.move(grab.x + 12, grab.y + 12, { steps: 4 });
	await page.mouse.move(to.x + 12, to.y + 12, { steps: 12 });
};

const centerOf = (box: { x: number; y: number; width: number; height: number }): Point => ({
	x: box.x + box.width / 2,
	y: box.y + box.height / 2,
});

/** Grabs the box at its center and carries the center to `to`; the button stays pressed. */
const dragCenterTo = async (page: Page, box: { x: number; y: number; width: number; height: number }, to: Point) => {
	const grab = centerOf(box);
	await page.mouse.move(grab.x, grab.y);
	await page.mouse.down();
	// past the 8 px the pointer sensor waits for before a drag starts
	await page.mouse.move(grab.x, grab.y + 12, { steps: 4 });
	await page.mouse.move(to.x, to.y, { steps: 12 });
};

const expectAt = async (item: Locator, at: Point, message: string) =>
	expect
		.poll(
			async () => {
				const box = await item.boundingBox();
				return box ? Math.round(Math.hypot(box.x - at.x, box.y - at.y)) : Number.POSITIVE_INFINITY;
			},
			{ message },
		)
		.toBeLessThanOrEqual(2);

/** The items' places over 50 frames once every running animation has ended: a still grid gives one snapshot. */
const placesOverTime = (items: Locator) =>
	items.evaluateAll(
		(elements) =>
			new Promise<string[]>((resolve) => {
				const snapshots = new Set<string>();
				let frames = 0;
				const sample = () => {
					// A scroll-driven animation (the text fade) runs for as long as its element can scroll.
					const isMoving = (animation: Animation) =>
						animation.timeline instanceof DocumentTimeline && animation.playState === "running";
					if (document.getAnimations().some(isMoving)) {
						requestAnimationFrame(sample);
						return;
					}
					snapshots.add(
						elements
							.map((element) => {
								const rect = element.getBoundingClientRect();
								return `${Math.round(rect.x)},${Math.round(rect.y)}`;
							})
							.join("|"),
					);
					if (++frames < 50) requestAnimationFrame(sample);
					else resolve([...snapshots]);
				};
				requestAnimationFrame(sample);
			}),
	);

homeTest.describe("Homepage drag and drop", () => {
	// `sharedPage` is worker-scoped: the taller viewport keeps every section on screen and is put back after each test
	let viewport: { width: number; height: number } | null = null;

	homeTest.beforeEach(async ({ sharedPage }) => {
		viewport = sharedPage.viewportSize();
		await sharedPage.setViewportSize({ width: 1280, height: 4400 });
	});

	homeTest.afterEach(async ({ sharedPage }) => {
		if (viewport) await sharedPage.setViewportSize(viewport);
	});

	homeTest(
		"a widget takes the place under it after a pause, and the catalogs make room",
		async ({ homePage, sharedPage }) => {
			await enterEditMode(sharedPage);
			const notes = widgetItem(sharedPage, "notes");
			const alpha = catalogItem(sharedPage, "Alpha");
			const gamma = catalogItem(sharedPage, "Gamma");
			const [alphaAt, gammaAt, notesAt] = await Promise.all([topLeft(alpha), topLeft(gamma), topLeft(notes)]);

			await carry(sharedPage, notes, alphaAt);

			await expectAt(notes, alphaAt, "the widget stands where Alpha was");
			await expectAt(alpha, gammaAt, "Alpha moves two columns right");
			await expectAt(gamma, notesAt, "Gamma wraps to where the widget was");

			await sharedPage.mouse.up();
			await sharedPage.getByRole("button", { name: "Save", exact: true }).click();
			await expect(sharedPage.getByText("Editing personal view", { exact: true })).toBeHidden();
			await sharedPage.reload();
			await homePage.waitForLoad();
			const saved = [
				notes,
				...["Alpha", "Beta", "Gamma", "Delta"].map((title) => catalogItem(sharedPage, title)),
			];
			const places = await Promise.all(saved.map(topLeft));
			const readingOrder = places
				.map((_, index) => index)
				.sort((a, b) => Math.round(places[a].y) - Math.round(places[b].y) || places[a].x - places[b].x);
			expect(readingOrder, "the widget, Alpha, Beta, Gamma, Delta").toEqual([0, 1, 2, 3, 4]);
		},
	);

	homeTest("a still pointer leaves the grid still after the move", async ({ sharedPage }) => {
		await enterEditMode(sharedPage);
		const notes = widgetItem(sharedPage, "notes");
		const alphaAt = await topLeft(catalogItem(sharedPage, "Alpha"));

		await carry(sharedPage, notes, alphaAt);
		await expectAt(notes, alphaAt, "the widget stands where Alpha was");

		const places = await placesOverTime(
			sharedPage.getByRole("button", { name: /^(Alpha|Beta|Gamma|Delta) / }).or(notes),
		);
		expect(places, "every frame shows the same layout").toHaveLength(1);
		await sharedPage.mouse.up();
	});

	homeTest(
		"a catalog dropped on the empty end of a section goes right after the last item",
		async ({ sharedPage }) => {
			await enterEditMode(sharedPage);
			const epsilon = catalogItem(sharedPage, "Epsilon");
			const [epsilonAt, thirdAt, fourthAt] = await Promise.all([
				topLeft(epsilon),
				topLeft(widgetItem(sharedPage, "third")),
				topLeft(widgetItem(sharedPage, "fourth")),
			]);

			// the last row holds Fourth and Zeta; its columns 3 and 4 are empty, and Epsilon is carried to column 4
			await carry(sharedPage, epsilon, { x: epsilonAt.x, y: fourthAt.y });
			await sharedPage.mouse.up();

			await expectAt(epsilon, { x: thirdAt.x, y: fourthAt.y }, "Epsilon stands in column 3, right after Zeta");
		},
	);

	homeTest("a catalog passes a widget, and the widget makes room", async ({ sharedPage }) => {
		await enterEditMode(sharedPage);
		const roadmap = widgetItem(sharedPage, "roadmap");
		const eta = catalogItem(sharedPage, "Eta");
		const [roadmapBox, etaBox] = await Promise.all([roadmap.boundingBox(), eta.boundingBox()]);
		const roadmapAt = { x: roadmapBox!.x, y: roadmapBox!.y };
		const columnPitch = etaBox!.x - roadmapBox!.x - (roadmapBox!.width - etaBox!.width);

		await carry(sharedPage, eta, roadmapAt);
		await sharedPage.mouse.up();

		await expectAt(eta, roadmapAt, "Eta stands first");
		await expectAt(roadmap, { x: roadmapAt.x + columnPitch, y: roadmapAt.y }, "the widget moves one column right");
	});

	homeTest("a catalog dropped on the center of another becomes a folder with it", async ({ sharedPage }) => {
		await enterEditMode(sharedPage);
		const theta = catalogItem(sharedPage, "Theta");
		const [thetaBox, iotaBox] = await Promise.all([
			theta.boundingBox(),
			catalogItem(sharedPage, "Iota").boundingBox(),
		]);

		await sharedPage.mouse.move(thetaBox!.x + thetaBox!.width / 2, thetaBox!.y + thetaBox!.height / 2);
		await sharedPage.mouse.down();
		await sharedPage.mouse.move(thetaBox!.x + thetaBox!.width / 2, thetaBox!.y + thetaBox!.height / 2 + 12, {
			steps: 4,
		});
		await sharedPage.mouse.move(iotaBox!.x + iotaBox!.width / 2, iotaBox!.y + iotaBox!.height / 2, { steps: 12 });
		await sharedPage.mouse.up();

		await expect(sharedPage.getByText("Iota & Theta", { exact: true })).toBeVisible();
		await expect(theta).toHaveCount(0);
	});

	homeTest("a catalog moves into another section", async ({ sharedPage }) => {
		await enterEditMode(sharedPage);
		const lambda = catalogItem(sharedPage, "Lambda");
		const [kappaAt, lambdaAt, muAt] = await Promise.all([
			topLeft(catalogItem(sharedPage, "Kappa")),
			topLeft(lambda),
			topLeft(catalogItem(sharedPage, "Mu")),
		]);
		const besideMu = { x: muAt.x + (lambdaAt.x - kappaAt.x), y: muAt.y };

		await carry(sharedPage, lambda, besideMu);
		await sharedPage.mouse.up();

		await expectAt(lambda, besideMu, "Lambda stands next to Mu in the other section");
	});

	homeTest("a catalog dropped on a folder goes into it", async ({ sharedPage }) => {
		await enterEditMode(sharedPage);
		const omicron = catalogItem(sharedPage, "Omicron");
		const [omicronBox, shelfBox] = await Promise.all([
			omicron.boundingBox(),
			folderItem(sharedPage, "Shelf").boundingBox(),
		]);

		await dragCenterTo(sharedPage, omicronBox!, centerOf(shelfBox!));
		await sharedPage.mouse.up();

		await expect(omicron).toHaveCount(0);
		await folderItem(sharedPage, "Shelf").click();
		await expect(catalogItem(sharedPage, "Omicron")).toBeVisible();
	});

	homeTest(
		"a catalog carried across the center of another and past it is placed, not merged",
		async ({ sharedPage }) => {
			await enterEditMode(sharedPage);
			const pi = catalogItem(sharedPage, "Pi");
			const [piBox, sigmaBox] = await Promise.all([
				pi.boundingBox(),
				catalogItem(sharedPage, "Sigma").boundingBox(),
			]);

			// the center of Pi crosses Rho and stops in the right edge of Sigma, outside its merge band
			await dragCenterTo(sharedPage, piBox!, {
				x: sigmaBox!.x + sigmaBox!.width * 0.95,
				y: sigmaBox!.y + sigmaBox!.height / 2,
			});
			await expectAt(pi, sigmaBox!, "Pi takes the place of Sigma");
			await sharedPage.mouse.up();

			await expectAt(pi, sigmaBox!, "Pi stays in the place of Sigma");
			await expect(sharedPage.getByText(/ & Pi$/)).toHaveCount(0);
		},
	);

	homeTest("a folder dropped on the center of a catalog is placed, not merged", async ({ sharedPage }) => {
		await enterEditMode(sharedPage);
		const box = folderItem(sharedPage, "Box");
		const phi = catalogItem(sharedPage, "Phi");
		const [boxBox, phiBox] = await Promise.all([box.boundingBox(), phi.boundingBox()]);

		await dragCenterTo(sharedPage, boxBox!, centerOf(phiBox!));
		await sharedPage.mouse.up();

		await expectAt(box, phiBox!, "the folder takes the place of Phi");
		await expectAt(phi, boxBox!, "Phi stays a catalog in the place of the folder");
	});

	homeTest("a widget dropped on the center of a catalog is placed, not merged", async ({ sharedPage }) => {
		await enterEditMode(sharedPage);
		const memo = widgetItem(sharedPage, "memo");
		const chi = catalogItem(sharedPage, "Chi");
		const [memoBox, chiBox] = await Promise.all([memo.boundingBox(), chi.boundingBox()]);

		await dragCenterTo(sharedPage, memoBox!, centerOf(chiBox!));
		await sharedPage.mouse.up();

		await expectAt(memo, chiBox!, "the widget takes the place of Chi");
		await expectAt(chi, memoBox!, "Chi stays a catalog in the place of the widget");
	});

	homeTest("a section dragged by its handle above another changes places with it", async ({ sharedPage }) => {
		// edit mode shows section titles in inputs, so their order is read on the saved page
		const titles = sharedPage.getByText(/^(Source|Target)$/);
		await expect(titles).toHaveText(["Source", "Target"]);
		await enterEditMode(sharedPage);
		// the handles stand in the order of the sections: Source is the fifth section, Target the sixth
		const handles = sharedPage.getByRole("button", { name: "Move section" });
		const [sourceHandle, targetHandle] = await Promise.all([
			handles.nth(4).boundingBox(),
			handles.nth(5).boundingBox(),
		]);

		await dragCenterTo(sharedPage, targetHandle!, { x: centerOf(sourceHandle!).x, y: sourceHandle!.y - 20 });
		await sharedPage.mouse.up();
		await sharedPage.getByRole("button", { name: "Save", exact: true }).click();

		await expect(titles).toHaveText(["Target", "Source"]);
	});

	homeTest("Escape during a drag puts every item back", async ({ sharedPage }) => {
		await enterEditMode(sharedPage);
		const kappa = catalogItem(sharedPage, "Kappa");
		const lambda = catalogItem(sharedPage, "Lambda");
		const [kappaAt, lambdaBox] = await Promise.all([topLeft(kappa), lambda.boundingBox()]);
		const lambdaAt = { x: lambdaBox!.x, y: lambdaBox!.y };

		// a catalog over the middle of another one would merge, so the box ends near the right edge of Lambda
		await carry(sharedPage, kappa, { x: lambdaAt.x + lambdaBox!.width * 0.45, y: lambdaAt.y });
		await expectAt(kappa, lambdaAt, "Kappa takes the place of Lambda");
		await sharedPage.keyboard.press("Escape");
		await sharedPage.mouse.up();

		await expectAt(kappa, kappaAt, "Kappa is back in its place");
		await expectAt(lambda, lambdaAt, "Lambda is back in its place");
	});

	homeTest("catalogs inside an open folder change places", async ({ sharedPage }) => {
		await enterEditMode(sharedPage);
		await folderItem(sharedPage, "Shelf").click();
		const titles = sharedPage.getByText(/^(Nu|Xi)$/);
		await expect(titles).toHaveText(["Nu", "Xi"]);
		await expect(catalogItem(sharedPage, "Nu")).toBeVisible();
		await expect(catalogItem(sharedPage, "Xi")).toBeVisible();
		const [nuBox, xiBox] = await Promise.all([
			catalogItem(sharedPage, "Nu").boundingBox(),
			catalogItem(sharedPage, "Xi").boundingBox(),
		]);

		await dragCenterTo(sharedPage, xiBox!, centerOf(nuBox!));
		await sharedPage.mouse.up();

		await expect(titles).toHaveText(["Xi", "Nu"]);
	});

	homeTest("a catalog dropped on the zone of an open folder returns to the main page", async ({ sharedPage }) => {
		await enterEditMode(sharedPage);
		await folderItem(sharedPage, "Shelf").click();
		const zone = sharedPage.getByText("Drag a catalog here to take it out of the folder.", { exact: true });
		const nu = catalogItem(sharedPage, "Nu");
		await expect(zone).toBeVisible();
		await expect(nu).toBeVisible();
		const [nuBox, zoneBox] = await Promise.all([nu.boundingBox(), zone.boundingBox()]);

		await dragCenterTo(sharedPage, nuBox!, centerOf(zoneBox!));
		await sharedPage.mouse.up();

		await expect(catalogItem(sharedPage, "Nu")).toHaveCount(0);
		await sharedPage.getByRole("button", { name: "Back", exact: true }).click();
		await expect(catalogItem(sharedPage, "Nu")).toBeVisible();
	});

	homeTest("a widget moved with the keyboard takes the place it is carried to", async ({ sharedPage }) => {
		await enterEditMode(sharedPage);
		const board = widgetItem(sharedPage, "board");
		const omega = catalogItem(sharedPage, "Omega");
		const [boardAt, omegaAt] = await Promise.all([topLeft(board), topLeft(omega)]);

		await board.focus();
		await sharedPage.keyboard.press("Space");
		// an arrow moves the dragged box by 25 px; eleven of them carry it one column left
		for (let step = 0; step < 11; step++) await sharedPage.keyboard.press("ArrowLeft");
		await expectAt(board, omegaAt, "the widget takes the place of Omega");
		await sharedPage.keyboard.press("Space");

		await expectAt(board, omegaAt, "the widget stays in the place of Omega");
		await expectAt(omega, boardAt, "Omega moves to where the widget was");
	});

	homeTest(
		"a widget stretched by its corner takes two columns, and its neighbour makes room",
		async ({ sharedPage }) => {
			await enterEditMode(sharedPage);
			const plan = widgetItem(sharedPage, "plan");
			const neighbor = widgetItem(sharedPage, "neighbor");
			const [planBox, neighborBox] = await Promise.all([plan.boundingBox(), neighbor.boundingBox()]);
			const columnPitch = neighborBox!.x - planBox!.x;

			const handle = plan.getByRole("button", { name: "Drag to resize" });
			await expect(handle, "the corner is there without hovering the widget").toBeVisible();
			const corner = await handle.boundingBox();
			const grab = centerOf(corner!);
			await sharedPage.mouse.move(grab.x, grab.y);
			await sharedPage.mouse.down();
			await sharedPage.mouse.move(grab.x + columnPitch, grab.y, { steps: 12 });
			await sharedPage.mouse.up();

			await expect
				.poll(async () => Math.round((await plan.boundingBox())!.width), {
					message: "the widget is two columns wide",
				})
				.toBe(Math.round(columnPitch + planBox!.width));
			await expectAt(
				neighbor,
				{ x: neighborBox!.x + columnPitch, y: neighborBox!.y },
				"the neighbour moves one column right",
			);
		},
	);

	homeTest(
		"a widget in the middle pulled to the right edge takes the whole row, and the catalog before it moves down",
		async ({ sharedPage }) => {
			await enterEditMode(sharedPage);
			const growing = widgetItem(sharedPage, "growing");
			const aleph = catalogItem(sharedPage, "Aleph");
			const [alephBox, growingBox] = await Promise.all([aleph.boundingBox(), growing.boundingBox()]);
			const gap = growingBox!.width - 2 * alephBox!.width;

			const corner = await growing.getByRole("button", { name: "Drag to resize" }).boundingBox();
			const grab = centerOf(corner!);
			await sharedPage.mouse.move(grab.x, grab.y);
			await sharedPage.mouse.down();
			// the grid ends near the window edge: the room left to it stands for both columns the widget gains
			await sharedPage.mouse.move(sharedPage.viewportSize()!.width - 2, grab.y, { steps: 16 });
			await sharedPage.mouse.up();

			await expectAt(growing, alephBox!, "the widget starts the row where Aleph was");
			await expect
				.poll(async () => Math.round((await growing.boundingBox())!.width), {
					message: "the widget is four columns wide",
				})
				.toBe(Math.round(4 * alephBox!.width + 3 * gap));
			await expectAt(
				aleph,
				{ x: alephBox!.x, y: growingBox!.y + growingBox!.height + gap },
				"Aleph moves to the next row",
			);
		},
	);
});
