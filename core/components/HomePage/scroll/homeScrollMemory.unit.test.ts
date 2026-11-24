type HomeScrollMemoryModule = typeof import("./homeScrollMemory");

// `positions`/`pendingReveal` live at module scope (by design: the home page unmounts while a
// catalog is open, and the memory has to outlive it). Each test needs its own copy so one case
// can't leak state into the next.
const loadHomeScrollMemory = (): HomeScrollMemoryModule => {
	let module!: HomeScrollMemoryModule;
	jest.isolateModules(() => {
		module = require("./homeScrollMemory");
	});
	return module;
};

const stubRect = (element: HTMLElement, rect: Partial<DOMRect>) => {
	jest.spyOn(element, "getBoundingClientRect").mockReturnValue({
		top: 0,
		left: 0,
		right: 0,
		bottom: 0,
		width: 0,
		height: 0,
		x: 0,
		y: 0,
		toJSON: () => ({}),
		...rect,
	} as DOMRect);
};

const WORKSPACE = "/workspace";

const buildGroup = (groupKey: string, folderId: string) => {
	const group = document.createElement("div");
	group.setAttribute("data-group-key", groupKey);
	const target = document.createElement("div");
	target.setAttribute("data-folder", folderId);
	group.append(target);
	return { group, target };
};

describe("homeScrollMemory", () => {
	let saveHomeScroll: HomeScrollMemoryModule["saveHomeScroll"];
	let requestHomeReveal: HomeScrollMemoryModule["requestHomeReveal"];
	let applyHomeScroll: HomeScrollMemoryModule["applyHomeScroll"];
	let enterHomeScrollWorkspace: HomeScrollMemoryModule["enterHomeScrollWorkspace"];
	let retryHomeReveal: HomeScrollMemoryModule["retryHomeReveal"];
	let cancelHomeReveal: HomeScrollMemoryModule["cancelHomeReveal"];
	let leaveHomeScreen: HomeScrollMemoryModule["leaveHomeScreen"];

	beforeEach(() => {
		const module = loadHomeScrollMemory();
		saveHomeScroll = module.saveHomeScroll;
		requestHomeReveal = module.requestHomeReveal;
		applyHomeScroll = module.applyHomeScroll;
		enterHomeScrollWorkspace = module.enterHomeScrollWorkspace;
		retryHomeReveal = module.retryHomeReveal;
		cancelHomeReveal = module.cancelHomeReveal;
		leaveHomeScreen = module.leaveHomeScreen;
		// the memory belongs to the workspace whose home page was shown last
		applyHomeScroll(document.createElement("div"), WORKSPACE, "/", "home");
	});

	test("showing the home page of another workspace forgets the saved positions", () => {
		const container = document.createElement("div");
		saveHomeScroll("/", 240);

		applyHomeScroll(container, "/other-workspace", "/", "home");
		expect(container.scrollTop).toBe(0);

		applyHomeScroll(container, WORKSPACE, "/", "home");
		expect(container.scrollTop).toBe(0);
	});

	test("visiting a workspace whose home page shows no positions still forgets the saved ones", () => {
		const container = document.createElement("div");
		saveHomeScroll("/", 240);

		enterHomeScrollWorkspace("/empty-workspace");
		applyHomeScroll(container, WORKSPACE, "/", "home");

		expect(container.scrollTop).toBe(0);
	});

	test("showing the home page of another workspace drops a pending reveal", () => {
		const container = document.createElement("div");
		const { group, target } = buildGroup("docs", "guides");
		container.append(group);
		stubRect(container, { top: 0, height: 400 });
		// a reveal still pending here would center this target to 125
		stubRect(target, { top: 300, height: 50 });

		requestHomeReveal("/", '[data-folder="guides"]');
		applyHomeScroll(container, "/other-workspace", "/", "home");

		expect(container.scrollTop).toBe(0);
	});

	test("restores a previously saved position", () => {
		const container = document.createElement("div");
		saveHomeScroll("home", 240);

		applyHomeScroll(container, WORKSPACE, "home", "home");

		expect(container.scrollTop).toBe(240);
	});

	test("a folder shown again without the home screen in between restores its position", () => {
		const container = document.createElement("div");
		applyHomeScroll(container, WORKSPACE, "/home/guides", "folder");
		saveHomeScroll("/home/guides", 180);

		applyHomeScroll(container, WORKSPACE, "/home/guides", "folder");

		expect(container.scrollTop).toBe(180);
	});

	test("showing the home screen forgets the folder positions but keeps its own", () => {
		const container = document.createElement("div");
		saveHomeScroll("/", 240);
		applyHomeScroll(container, WORKSPACE, "/home/guides", "folder");
		saveHomeScroll("/home/guides", 180);

		applyHomeScroll(container, WORKSPACE, "/", "home");
		expect(container.scrollTop).toBe(240);

		applyHomeScroll(container, WORKSPACE, "/home/guides", "folder");
		expect(container.scrollTop).toBe(0);
	});

	test("falls back to 0 for a key that has never been saved or revealed", () => {
		const container = document.createElement("div");

		applyHomeScroll(container, WORKSPACE, "never-seen", "home");

		expect(container.scrollTop).toBe(0);
	});

	test("a saved position wins over a pending reveal for the same key", () => {
		const container = document.createElement("div");
		saveHomeScroll("saved-wins", 300);
		requestHomeReveal("saved-wins", "[data-folder='x']");

		applyHomeScroll(container, WORKSPACE, "saved-wins", "home");

		expect(container.scrollTop).toBe(300);
	});

	test("a reveal only centers once; a later apply for the same key does not recompute from geometry", () => {
		const container = document.createElement("div");
		const { group, target } = buildGroup("docs", "guides");
		container.append(group);
		stubRect(container, { top: 0, height: 400 });
		stubRect(target, { top: 300, height: 50 });

		requestHomeReveal("reveal-once", '[data-group-key="docs"] [data-folder="guides"]');
		applyHomeScroll(container, WORKSPACE, "reveal-once", "home");
		expect(container.scrollTop).toBe(125);

		// if the reveal were recomputed, this geometry would center to 0 instead
		stubRect(target, { top: 0, height: 0 });
		applyHomeScroll(container, WORKSPACE, "reveal-once", "home");

		expect(container.scrollTop).toBe(125);
	});

	test("a pending reveal for a different key is ignored, and the mismatch still clears it", () => {
		const containerA = document.createElement("div");
		const containerB = document.createElement("div");
		const { group, target } = buildGroup("docs", "a");
		containerA.append(group);
		stubRect(containerA, { top: 0, height: 400 });
		// a reveal still pending here would center this target to 125
		stubRect(target, { top: 300, height: 50 });

		requestHomeReveal("reveal-key-a", "[data-folder='a']");

		applyHomeScroll(containerB, WORKSPACE, "reveal-key-b", "home");
		expect(containerB.scrollTop).toBe(0);

		applyHomeScroll(containerA, WORKSPACE, "reveal-key-a", "home");
		expect(containerA.scrollTop).toBe(0);
	});

	test("a screen shown with no saved position and no reveal remembers it was left at zero", () => {
		const container = document.createElement("div");

		applyHomeScroll(container, WORKSPACE, "cold-start", "home");
		expect(container.scrollTop).toBe(0);

		container.scrollTop = 777;
		applyHomeScroll(container, WORKSPACE, "cold-start", "home");

		expect(container.scrollTop).toBe(0);
	});

	test("a reveal centers the target relative to the current scroll position", () => {
		const container = document.createElement("div");
		const { group, target } = buildGroup("docs", "x");
		container.append(group);
		container.scrollTop = 50;
		stubRect(container, { top: 100, height: 400 });
		stubRect(target, { top: 300, height: 50 });

		requestHomeReveal("home", '[data-group-key="docs"] [data-folder="x"]');
		applyHomeScroll(container, WORKSPACE, "home", "home");

		// targetCenter = 300 + 50/2 - 100 = 225; result = max(0, 50 + 225 - 400/2) = 75
		expect(container.scrollTop).toBe(75);
	});

	test("falls back to 0 when the revealed target is not found in the container", () => {
		const container = document.createElement("div");
		requestHomeReveal("missing-target", "[data-folder='missing']");

		applyHomeScroll(container, WORKSPACE, "missing-target", "home");

		expect(container.scrollTop).toBe(0);
	});

	test("never returns a negative scrollTop even when the centering formula goes negative", () => {
		const container = document.createElement("div");
		const target = document.createElement("div");
		target.setAttribute("data-folder", "x");
		container.append(target);
		stubRect(container, { top: 0, height: 400 });
		stubRect(target, { top: 50, height: 0 });

		requestHomeReveal("negative", "[data-folder='x']");
		applyHomeScroll(container, WORKSPACE, "negative", "home");

		// targetCenter = 50; raw = 0 + 50 - 200 = -150, clamped to 0
		expect(container.scrollTop).toBe(0);
	});
	describe("a reveal the user is sent to", () => {
		const CARD = '[data-catalog-card="guides"]';

		// a card that will center to 125 once it is on screen
		const container = () => {
			const element = document.createElement("div");
			stubRect(element, { top: 0, height: 400 });
			return element;
		};
		const showCard = (element: HTMLElement) => {
			const card = document.createElement("div");
			card.setAttribute("data-catalog-card", "guides");
			stubRect(card, { top: 300, height: 50 });
			element.append(card);
		};

		test("wins over the saved position of the screen", () => {
			const element = container();
			showCard(element);
			saveHomeScroll("/", 240);

			requestHomeReveal("/", CARD, { overSaved: true });
			applyHomeScroll(element, WORKSPACE, "/", "home");

			expect(element.scrollTop).toBe(125);
		});

		test("waits for a card the screen has not rendered yet, keeping the saved position meanwhile", () => {
			const element = container();
			saveHomeScroll("/", 240);

			requestHomeReveal("/", CARD, { overSaved: true });
			applyHomeScroll(element, WORKSPACE, "/", "home");
			expect(element.scrollTop).toBe(240);

			retryHomeReveal(element, "/");
			expect(element.scrollTop).toBe(240);

			showCard(element);
			retryHomeReveal(element, "/");
			// the card's rect is relative to the viewport, so it centers from where the screen stands: 240 + 125
			expect(element.scrollTop).toBe(365);
		});

		test("is found once: later data changes do not pull the screen back to the card", () => {
			const element = container();
			showCard(element);
			requestHomeReveal("/", CARD, { overSaved: true });
			applyHomeScroll(element, WORKSPACE, "/", "home");

			element.scrollTop = 600;
			retryHomeReveal(element, "/");

			expect(element.scrollTop).toBe(600);
		});

		test("requested on the screen already shown is retried when its data changes", () => {
			const element = container();
			applyHomeScroll(element, WORKSPACE, "/", "home");

			requestHomeReveal("/", CARD, { overSaved: true });
			showCard(element);
			retryHomeReveal(element, "/");

			expect(element.scrollTop).toBe(125);
		});

		test("is given up when the user scrolls by hand", () => {
			const element = container();
			requestHomeReveal("/", CARD, { overSaved: true });
			applyHomeScroll(element, WORKSPACE, "/", "home");

			cancelHomeReveal();
			showCard(element);
			retryHomeReveal(element, "/");

			expect(element.scrollTop).toBe(0);
		});

		test("is given up when the user leaves the screen it waits on", () => {
			const element = container();
			requestHomeReveal("/", CARD, { overSaved: true });
			applyHomeScroll(element, WORKSPACE, "/", "home");

			leaveHomeScreen("/");
			showCard(element);
			applyHomeScroll(element, WORKSPACE, "/", "home");

			expect(element.scrollTop).toBe(0);
		});

		test("for another screen survives leaving the current one", () => {
			const element = container();
			applyHomeScroll(element, WORKSPACE, "/", "home");

			requestHomeReveal("/home/docs/guides", CARD, { overSaved: true });
			leaveHomeScreen("/");
			showCard(element);
			applyHomeScroll(element, WORKSPACE, "/home/docs/guides", "folder");

			expect(element.scrollTop).toBe(125);
		});

		test("for another screen survives a hand scroll of the current one", () => {
			const element = container();
			applyHomeScroll(element, WORKSPACE, "/", "home");

			requestHomeReveal("/home/docs/guides", CARD, { overSaved: true });
			cancelHomeReveal();
			leaveHomeScreen("/");
			showCard(element);
			applyHomeScroll(element, WORKSPACE, "/home/docs/guides", "folder");

			expect(element.scrollTop).toBe(125);
		});

		test("is given up when another screen is shown instead", () => {
			const element = container();
			requestHomeReveal("/home/docs/guides", CARD, { overSaved: true });
			applyHomeScroll(element, WORKSPACE, "/", "home");

			showCard(element);
			applyHomeScroll(element, WORKSPACE, "/home/docs/guides", "folder");

			expect(element.scrollTop).toBe(0);
		});

		test("is given up when the workspace changes", () => {
			const element = container();
			requestHomeReveal("/", CARD, { overSaved: true });
			applyHomeScroll(element, WORKSPACE, "/", "home");

			enterHomeScrollWorkspace("/other-workspace");
			showCard(element);
			retryHomeReveal(element, "/");

			expect(element.scrollTop).toBe(0);
		});
	});

	test("a reveal without priority is dropped by a saved position and not retried later", () => {
		const container = document.createElement("div");
		stubRect(container, { top: 0, height: 400 });
		saveHomeScroll("/", 240);

		requestHomeReveal("/", "[data-folder='x']");
		applyHomeScroll(container, WORKSPACE, "/", "home");
		const target = document.createElement("div");
		target.setAttribute("data-folder", "x");
		stubRect(target, { top: 300, height: 50 });
		container.append(target);
		retryHomeReveal(container, "/");

		expect(container.scrollTop).toBe(240);
	});
});
