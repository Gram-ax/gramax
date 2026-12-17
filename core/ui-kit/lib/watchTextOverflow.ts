import { applyFadeReach, measureFadeReach, readOwnBox } from "./textFadeReach";

/** Every field a person types into. A field with a frame or ground of its own opts out: `text-fade-none`. */
const FADING_FIELD =
	"input:not([type='checkbox'], [type='radio'], [type='file'], [type='range'], [type='color'], [type='hidden'], [type='button'], [type='submit'], [type='reset'], [type='image'], [data-input-otp], .text-fade-none), textarea:not(.text-fade-none)";

/** Targets of the descendant variants used by the kit and the table filter. */
const FADING_VARIANTS = [
	"[class~='[&>span]:line-clamp-1'] > span",
	"[class~='[&>span:last-child]:truncate'] > span:last-child",
	"[class~='[&_div:has(>label)_label]:text-ellipsis'] div:has(> label) label",
].join(", ");

/** Elements `core/ui-kit/text-fade.css` fades, including the targets of descendant variants. */
const FADING_TEXT = `:is(.truncate, .text-ellipsis, [class*='line-clamp-'], ${FADING_VARIANTS}):not(.text-fade-none), ${FADING_FIELD}`;

type Field = HTMLInputElement | HTMLTextAreaElement;

const isFadingField = (target: unknown): target is Field =>
	(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) && target.matches(FADING_FIELD);

const isCaretAt = (field: Field, position: number) =>
	document.activeElement === field && field.selectionStart === position && field.selectionEnd === position;

type FieldFade = {
	field: Field;
	axis: "scrollLeft" | "scrollTop";
	overflows: boolean;
	scrolled: boolean;
	endShown: boolean;
	scrollTo?: number;
};

const endRoom = (field: Field) => parseFloat(getComputedStyle(field).paddingRight);

/** What a value may keep hidden at its end and still count as shown: the empty room after its last character. */
const hiddenRoomAtEnd = (field: Field) => {
	if (field instanceof HTMLTextAreaElement) return parseFloat(getComputedStyle(field).paddingBottom);
	// `email` and `number` inputs report no caret: without its end room their value ends at the frame.
	return field.selectionEnd === null ? endRoom(field) : 0;
};

/**
 * Reads a field laid out with its end room: an input does not overflow only if the value leaves that room free. A
 * caret just moved to either end brings that end into view in full, which the browser would not do for one already
 * shown; scrolling leaves it where it is, or a caret at the end would pull the text back under the person's hand.
 */
const readFieldFade = (field: Field, caretMoved: boolean, wasCut: boolean): FieldFade => {
	const isArea = field instanceof HTMLTextAreaElement;
	const axis = isArea ? "scrollTop" : "scrollLeft";
	const room = isArea ? field.scrollHeight - field.clientHeight : field.scrollWidth - field.clientWidth;
	const nothing: FieldFade = { field, axis, overflows: false, scrolled: false, endShown: false };
	if (room <= 0) return nothing;
	if (caretMoved && isCaretAt(field, 0)) return { ...nothing, overflows: true, scrollTo: 0 };
	if (caretMoved && isCaretAt(field, field.value.length)) return { ...nothing, scrolled: true, scrollTo: room };
	const position = field[axis];
	return {
		...nothing,
		overflows: position < room - hiddenRoomAtEnd(field) - 0.5,
		scrolled: position > 0,
		// A cut input has no end room to scroll into, so its last character shows short of the laid-out end.
		endShown: !isArea && wasCut && position > 0 && position >= room - endRoom(field) - 0.5,
	};
};

/** Without scroll timelines the stylesheet cannot tell overflowing text from text that fits. */
export const needsTextOverflowWatch = () => typeof CSS !== "undefined" && !CSS.supports("animation-timeline: scroll()");

type Reach = { reach: number; own: ReturnType<typeof readOwnBox> };

/**
 * Keeps `data-text-overflow` on every fading element under `root` while its text overflows, and runs the fade of
 * text cut off at its end on to the next box beside it or the edge of its surface (`textFadeReach.ts`).
 */
export const watchTextOverflow = (root: Element, { markOverflow = needsTextOverflowWatch() } = {}): (() => void) => {
	const pending = new Set<Element>();
	const reaching = new Map<Element, Reach>();
	const cutOff = new Set<Element>();
	const caretMoved = new Set<Element>();
	let frame = 0;
	let stopped = false;
	let fontsReady: Promise<FontFaceSet> | null = null;

	const flush = () => {
		frame = 0;
		const fields = [...pending].filter(isFadingField);
		const cutFields = new Set(fields.filter((field) => field.hasAttribute("data-text-overflow")));
		for (const field of fields) field.removeAttribute("data-text-overflow");
		const fieldStates = fields.map((field) => readFieldFade(field, caretMoved.has(field), cutFields.has(field)));
		caretMoved.clear();
		const texts = [...pending].filter((element) => !isFadingField(element));
		const states = texts.map((element) => {
			const overflowsInline = element.scrollWidth > element.clientWidth;
			const overflows = overflowsInline || element.scrollHeight > element.clientHeight;
			const current = reaching.get(element);
			if (overflowsInline) cutOff.add(element);
			else cutOff.delete(element);
			if (!overflowsInline) return { element, overflows, next: undefined };
			const own = current?.own ?? readOwnBox(element);
			const right = element.getBoundingClientRect().right - (current?.reach ?? 0);
			const reach = Math.round(measureFadeReach(element, right) * 2) / 2;
			return { element, overflows, next: reach ? { reach, own } : undefined };
		});
		// Layout starts pending font requests; reading `ready` before it may return the previous, resolved promise.
		const ready = document.fonts.ready;
		if (ready !== fontsReady) {
			fontsReady = ready;
			void ready.then(checkAfterFontsLoad);
		}
		pending.clear();
		for (const { field, axis, overflows, scrolled, endShown, scrollTo } of fieldStates) {
			field.toggleAttribute("data-text-overflow", overflows);
			field.toggleAttribute("data-text-scrolled", scrolled);
			field.toggleAttribute("data-text-end-shown", overflows && endShown);
			if (scrollTo !== undefined) field[axis] = scrollTo;
		}
		for (const { element, overflows, next } of states) {
			if (markOverflow) element.toggleAttribute("data-text-overflow", overflows);
			if (next?.reach === reaching.get(element)?.reach) continue;
			if (next) reaching.set(element, next);
			else reaching.delete(element);
			if (element instanceof HTMLElement) applyFadeReach(element, next?.reach ?? 0, next?.own);
		}
	};

	const check = (element: Element) => {
		pending.add(element);
		frame ||= requestAnimationFrame(flush);
	};

	const checkField = ({ target }: Event) => {
		if (isFadingField(target)) check(target);
	};

	const checkMovedCaret = (field: Element) => {
		caretMoved.add(field);
		check(field);
	};

	const checkFieldWithCaret = ({ target }: Event) => {
		if (isFadingField(target)) checkMovedCaret(target);
	};

	const checkFocusedField = () => {
		if (isFadingField(document.activeElement)) checkMovedCaret(document.activeElement);
	};

	const resizes = new ResizeObserver((entries) => {
		for (const entry of entries) check(entry.target);
	});

	const fadingIn = (node: Node): Element[] => {
		if (!(node instanceof Element)) return [];
		const inside = [...node.querySelectorAll(FADING_TEXT)];
		return node.matches(FADING_TEXT) ? [node, ...inside] : inside;
	};

	const checkAfterFontsLoad = () => {
		if (stopped) return;
		for (const element of fadingIn(root)) check(element);
	};

	const forget = (element: Element) => {
		resizes.unobserve(element);
		reaching.delete(element);
		cutOff.delete(element);
		pending.delete(element);
		caretMoved.delete(element);
	};

	const mutations = new MutationObserver((records) => {
		let layoutChanged = false;
		for (const record of records) {
			for (const node of record.addedNodes) for (const element of fadingIn(node)) resizes.observe(element);
			for (const node of record.removedNodes) {
				if (!(node instanceof Element)) continue;
				// A removed variant target no longer matches the selector rooted at its former parent.
				forget(node);
				for (const element of node.querySelectorAll("*")) forget(element);
			}
			if (record.type === "attributes" && record.attributeName !== "value") {
				for (const element of fadingIn(record.target)) {
					if (record.attributeName === "class") resizes.observe(element);
					// Inherited styles can change the scroll size without resizing an observed box.
					check(element);
				}
			}
			const target = record.target instanceof Element ? record.target : record.target.parentElement;
			const owner = target?.closest(FADING_TEXT);
			if (owner) check(owner);
			// A box that appears beside cut-off text (a row's buttons on hover) moves the edge its fade runs to.
			// Typing in the editor does not: its text never truncates.
			if (record.type !== "characterData" && !target?.closest("[contenteditable='true']")) layoutChanged = true;
		}
		if (layoutChanged) for (const element of cutOff) check(element);
	});

	for (const element of fadingIn(root)) resizes.observe(element);
	mutations.observe(root, {
		childList: true,
		subtree: true,
		characterData: true,
		attributes: true,
		// React mirrors a controlled input's value into this attribute; typing and scrolling come as events.
		// The selected navigation row changes its title's inherited font weight through data-active.
		attributeFilter: ["class", "value", "data-active"],
	});
	root.addEventListener("input", checkFieldWithCaret, true);
	root.addEventListener("focusin", checkFieldWithCaret);
	root.addEventListener("focusout", checkField);
	root.addEventListener("scroll", checkField, { capture: true, passive: true });
	document.addEventListener("selectionchange", checkFocusedField);
	document.fonts.addEventListener("loadingdone", checkAfterFontsLoad);

	return () => {
		stopped = true;
		root.removeEventListener("input", checkFieldWithCaret, true);
		root.removeEventListener("focusin", checkFieldWithCaret);
		root.removeEventListener("focusout", checkField);
		root.removeEventListener("scroll", checkField, true);
		document.removeEventListener("selectionchange", checkFocusedField);
		document.fonts.removeEventListener("loadingdone", checkAfterFontsLoad);
		mutations.disconnect();
		resizes.disconnect();
		cancelAnimationFrame(frame);
	};
};
