import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import { resolveFileKind } from "@core-ui/utils/resolveFileKind";
import type { Fragment, Node } from "@tiptap/pm/model";

// The async Clipboard API takes no custom types, so the Gramax payload rides in the HTML.
const PAYLOAD_ATTR = "data-gramax-clipboard";
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * The fragment copied in Gramax: its own type, or the HTML of a lone image written past the copy event. Only HTML
 * that is that image alone: a page that kept the attribute on a picture among other content is not the fragment.
 */
export const readGramaxClipboard = (data: DataTransfer): string => {
	const own = data.getData("text/gramax");
	if (own) return own;
	const html = data.getData("text/html");
	if (!html.includes(PAYLOAD_ATTR)) return "";
	// Wrappers a browser may add around it and its caption do not matter; any other element or text does.
	const body = new DOMParser().parseFromString(html, "text/html").body;
	const image = body.querySelector(`img[${PAYLOAD_ATTR}]`);
	const caption = image?.parentElement?.querySelector(":scope > figcaption");
	const isAround = (element: Element) => element === image || element.contains(image) || !!caption?.contains(element);
	const text = body.textContent.replace(caption?.textContent ?? "", "");
	const alone = !!image && !text.trim() && Array.from(body.querySelectorAll("*")).every(isAround);
	const payload = alone ? image.getAttribute(PAYLOAD_ATTR) : null;
	return payload ? decodeURIComponent(payload) : "";
};

const getLoneImage = (fragment: Fragment): Node | null => {
	const node = fragment.childCount === 1 ? fragment.firstChild : null;
	return node?.type.name === "image" || node?.type.name === "inlineImage" ? node : null;
};

const isPng = (buffer: Buffer) => PNG_SIGNATURE.every((byte, index) => buffer[index] === byte);

/** Only PNG goes to the clipboard as a picture: anything else is drawn into one, as the browser's own "Copy image" does. */
const toPng = async (buffer: Buffer): Promise<Blob> => {
	if (isPng(buffer)) return new Blob([buffer as BlobPart], { type: "image/png" });

	const url = URL.createObjectURL(new Blob([buffer as BlobPart], { type: resolveFileKind(buffer) }));
	try {
		const image = new Image();
		image.src = url;
		await image.decode();
		const canvas = document.createElement("canvas");
		canvas.width = image.naturalWidth;
		canvas.height = image.naturalHeight;
		canvas.getContext("2d").drawImage(image, 0, 0);
		return await new Promise<Blob>((resolve, reject) =>
			canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("image not drawn"))), "image/png"),
		);
	} finally {
		URL.revokeObjectURL(url);
	}
};

/** Word and other editors read the HTML first: it carries the picture too, and the caption beside it. */
const toHtml = (src: string, gramax: string, caption: string): string => {
	const image = document.createElement("img");
	image.src = src;
	image.setAttribute(PAYLOAD_ATTR, encodeURIComponent(gramax));
	if (!caption) return image.outerHTML;
	const figure = document.createElement("figure");
	const figcaption = document.createElement("figcaption");
	figcaption.textContent = caption;
	figure.append(image, figcaption);
	return figure.outerHTML;
};

const toDataUrl = (blob: Blob) =>
	new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(reader.result as string);
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(blob);
	});

/** Every copy in Gramax counts: a picture still being drawn for an earlier one must not land over a later one. */
let copies = 0;

/**
 * A lone image goes to other apps as the picture itself, and to Gramax as the fragment:
 * with its caption, crop, marks and own file.
 */
export const writeLoneImage = (
	fragment: Fragment,
	resourceService: ResourceServiceType,
	{ gramax, plain }: { gramax: string; plain: string },
): void => {
	const copy = ++copies;
	const image = getLoneImage(fragment);
	const buffer = image ? resourceService.getBuffer(image.attrs.src) : null;
	if (!buffer?.length || typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) return;

	// A rejected item aborts the whole write: the clipboard keeps what was copied after.
	const unlessCopiedAgain = <T>(value: T): T => {
		if (copy !== copies) throw new Error("copied again meanwhile");
		return value;
	};
	const png = toPng(buffer).then(unlessCopiedAgain);
	const caption: string = image.attrs.title ?? "";
	const html = png
		.then(toDataUrl)
		.then(unlessCopiedAgain)
		.then((src) => new Blob([toHtml(src, gramax, caption)], { type: "text/html" }));
	void navigator.clipboard
		.write([
			new ClipboardItem({
				"image/png": png,
				"text/html": html,
				"text/plain": new Blob([plain], { type: "text/plain" }),
			}),
		])
		// The copy event already holds the fragment for Gramax; only other apps go without the picture.
		.catch(() => undefined);
};
