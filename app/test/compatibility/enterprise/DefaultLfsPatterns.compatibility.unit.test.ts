import { VIDEO_EXTENSIONS } from "@ext/markdown/elements/video/logic/videoFormats";
import { GES_CLOUD_DEFAULT_LFS_PATTERNS } from "../../../../services/target/enterprise-cloud/src/Logic/Git/DefaultLfsPatterns";

// services/ keeps its own list instead of importing the app's, so the video part of it is kept in step here.
describe("GES Cloud default LFS patterns", () => {
	it("cover every video extension an article takes", () => {
		const missing = VIDEO_EXTENSIONS.map((extension) => `*.${extension}`).filter(
			(pattern) => !GES_CLOUD_DEFAULT_LFS_PATTERNS.includes(pattern),
		);
		expect(missing).toEqual([]);
	});
});
