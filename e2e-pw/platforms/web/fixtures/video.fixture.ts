import { VideoBlockPom } from "@web/pom/video-block.pom";
import { editorTest } from "./editor.fixture";

export const videoTest = editorTest.extend<{ videoBlock: VideoBlockPom }>({
	videoBlock: async ({ sharedPage }, use) => {
		await use(new VideoBlockPom(sharedPage));
	},
});
