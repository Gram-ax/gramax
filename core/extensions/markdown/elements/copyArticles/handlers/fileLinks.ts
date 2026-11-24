import Path from "@core/FileProvider/Path/Path";
import { isExternalReference } from "@core/Resource/ResourceManager";

const PICTURE = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;

/** `C:\\Docs\\a b#1.png` -> `file:///C:/Docs/a%20b%231.png`: every segment encoded, `#` and `?` included. */
const toFileUrl = (absolutePath: string) => {
	const segments = absolutePath.replaceAll("\\", "/").split("/").map(encodeURIComponent);
	const path = segments.join("/").replace(/^([A-Za-z])%3A/, "$1:");
	return `file://${path.startsWith("/") ? "" : "/"}${path}`;
};

/**
 * Standard markup inside Gramax's own tags, so that another app on this computer can show the pictures and
 * open the attachments: Gramax reads its tags back and ignores what is inside them.
 */
export const addFileLinks = (root: HTMLElement, workspacePath: string, articlePath: string) => {
	const articleDir = new Path(workspacePath).join(new Path(articlePath).parentDirectoryPath);
	const fileUrl = (src: string) => toFileUrl(articleDir.join(new Path(src)).value);
	const isFile = (src: string | null) => !!src && !isExternalReference(src);

	for (const element of Array.from(root.querySelectorAll("[src]"))) {
		const src = element.getAttribute("src");
		if (!isFile(src) || !PICTURE.test(src)) continue;
		const img = root.ownerDocument.createElement("img");
		img.setAttribute("src", fileUrl(src));
		img.setAttribute("alt", element.getAttribute("alt") ?? "");
		element.appendChild(img);
	}

	for (const element of Array.from(root.querySelectorAll("gr-file"))) {
		const resourcePath = element.getAttribute("resourcepath");
		if (!isFile(resourcePath)) continue;
		const link = root.ownerDocument.createElement("a");
		link.setAttribute("href", fileUrl(resourcePath));
		link.append(...Array.from(element.childNodes));
		element.appendChild(link);
	}
};
