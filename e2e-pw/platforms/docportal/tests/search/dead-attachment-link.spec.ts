/**
 * An article of a bare catalog links a file that is not in the repository. The portal reads attachments from the git
 * tree in a parse worker, and a missing file has to read as missing there: it stays out of the search and out of the
 * log's errors, and the attachment next to it is found as usual.
 */
import { expect, test } from "@playwright/test";
import { pdfWith } from "@utils/minimalPdf";
import { startMockGitHost } from "@utils/videoStream/mockGitHost";
import { cloneIntoPortal, startDocportal } from "../video-stream/portal";

const CATALOG = "dead-link";
const WORD = "wombat";
const ARTICLE = { path: "article", title: "Attachments" };

test.describe("dead attachment link on a portal", () => {
	test("leaves no parse failure in the log and the live attachment found", async ({ browser }, testInfo) => {
		test.setTimeout(180_000);
		const host = await startMockGitHost();
		host.addRepository(`gx/${CATALOG}`, {
			".doc-root.yaml": "title: Dead link\n",
			"article.md": `---\ntitle: ${ARTICLE.title}\n---\n\n[missing.pdf](./missing.pdf)\n\n[live.pdf](./live.pdf)\n`,
			"live.pdf": pdfWith(`${WORD} attachment`),
		});
		// The ports after the project's own are this test's, one for each worker.
		const port = Number(new URL(testInfo.project.use.baseURL as string).port) + 1 + testInfo.parallelIndex;
		const portal = await startDocportal(port, { GRAMAX_LOG_LEVEL: "commands", AUTO_PULL_INTERVAL: "-1" });
		try {
			await cloneIntoPortal(browser, portal.baseURL, host, { group: "gx", name: CATALOG }, ARTICLE);

			await expect
				.poll(
					async () => {
						const response = await fetch(
							`${portal.baseURL}/api/search/searchCommand?query=${WORD}&catalogName=${CATALOG}&resourceFilter=with`,
						);
						return response.ok ? ((await response.json()) as unknown[]).length : -1;
					},
					{ message: "the search finds the word of the live attachment", timeout: 90_000 },
				)
				.toBeGreaterThan(0);

			expect(portal.log(), "the log holds no parse failure").not.toContain("parse-failed");
			expect(portal.log(), "the log holds no failed worker request").not.toContain(
				"Resource parse worker request failed",
			);
		} finally {
			await portal.stop();
			await host.close();
		}
	});
});
