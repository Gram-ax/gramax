import type { PrintNodeHandler } from "@ext/print/utils/pagination/nodeHandlers";
import { nextFrame } from "@ext/print/utils/pagination/scheduling";

/** A picture that never loads must not hold the export: past this the mockup goes to paper as it stands. */
const IMAGE_TIMEOUT_MS = 10_000;

const loaded = (image: HTMLImageElement, signal?: AbortSignal): Promise<void> =>
	image.complete
		? Promise.resolve()
		: new Promise<void>((resolve) => {
				const done = () => {
					clearTimeout(timer);
					image.removeEventListener("load", done);
					image.removeEventListener("error", done);
					signal?.removeEventListener("abort", done);
					resolve();
				};
				const timer = setTimeout(done, IMAGE_TIMEOUT_MS);
				image.addEventListener("load", done);
				image.addEventListener("error", done);
				signal?.addEventListener("abort", done);
			});

/**
 * A picture in a mockup is not a resource of the article, so the print view does not wait for it. The paginator
 * would measure the mockup without it, and the mockup refits its width once the picture arrives -- a frame later.
 */
const waitForSaltImages = async (source: HTMLElement, signal?: AbortSignal): Promise<void> => {
	const images = Array.from(source.querySelectorAll<HTMLImageElement>(".salt img"));
	if (!images.length || signal?.aborted) return;
	await Promise.all(images.map((image) => loaded(image, signal)));
	if (signal?.aborted) return;
	await nextFrame();
	await nextFrame();
};

const saltPrintHandler: PrintNodeHandler = {
	handle: () => false,
	waitForReady: waitForSaltImages,
};

export default saltPrintHandler;
