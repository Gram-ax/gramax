import type { Locator, Page } from "@playwright/test";
import { videoPlayer, videoPlayerFrame } from "@utils/videoPlayer";
import type { ArticleEditorPom } from "./editor.pom";

type ChosenFiles = Parameters<Locator["setInputFiles"]>[0];

export class VideoBlockPom {
	constructor(private readonly _page: Page) {}

	get chooseFileButton(): Locator {
		return this._page.getByRole("button", { name: "Choose file", exact: true });
	}

	get linkButton(): Locator {
		return this._page.getByRole("button", { name: "Video link", exact: true });
	}

	get linkField(): Locator {
		return this._page.getByRole("textbox", { name: "Video link", exact: true });
	}

	/** The Play of the box a catalog video stands in before its player. */
	get playButton(): Locator {
		return this._page
			.getByRole("figure")
			.filter({ hasNot: this._page.getByTestId("player-video") })
			.getByRole("button", { name: "Play", exact: true });
	}

	get emptyBlock(): Locator {
		return this._page.getByRole("region", { name: "Your video will be here", exact: true });
	}

	/** The box a catalog video stands in before its player, named after the file: Play, a status or an upload. */
	box(file: string): Locator {
		return this._page.getByRole("figure", { name: file, exact: true });
	}

	/** The block a file is being saved into, named after the file as it was given. */
	uploading(name: string): Locator {
		return this.box(name).filter({ hasText: "Uploading video" });
	}

	cancelUploadButton(name: string): Locator {
		return this.uploading(name).getByRole("button", { name: "Cancel", exact: true });
	}

	player(file: string): Locator {
		return videoPlayer(this._page, file);
	}

	/** The player with its controls: the picture, the round Play and the control bar. */
	frame(file: string): Locator {
		return videoPlayerFrame(this._page, file);
	}

	/** An empty video block above "After video", selected: its toolbar is open. */
	async selectEmpty(editor: ArticleEditorPom) {
		await editor.setMarkdown('<video path="" />\n\n(*)After video');
		await editor.press("ArrowUp");
	}

	async enterLink(link: string) {
		await this.linkButton.click();
		await this.linkField.fill(link);
		await this.linkField.press("Enter");
	}

	async chooseFile(files: ChosenFiles) {
		const chooser = this._page.waitForEvent("filechooser");
		await this.chooseFileButton.click();
		await (await chooser).setFiles(files);
	}
}
