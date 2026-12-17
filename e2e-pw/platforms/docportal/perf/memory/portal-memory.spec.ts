/**
 * What a portal holds and burns over auto-pull cycles with attachments to parse. Each cycle brings a real change to every
 * catalog: a parse worker terminated by task count or by idling leaves its memory behind under Bun, and the collector then
 * keeps a core busy on an idle portal.
 *
 * It does not catch the growth of glibc arenas seen on a real portal, 0.5 GB a cycle: without `MALLOC_ARENA_MAX` neither 8
 * nor 46 small catalogs grow here. That takes something these repositories lack, presumably large packs.
 *
 * The portal starts from `dist`, as the image does, with the environment the Dockerfile bakes in. It is not the image:
 * the job's container has no Docker, and the system libraries are the runner's. Linux only, for glibc and `/proc`.
 *
 * Started by hand (`bun run docportal:memory`), never gating an MR: its numbers are read against the change under review.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { pdfWith } from "@utils/minimalPdf";
import { env } from "@utils/utils";
import { startMockGitHost } from "@utils/videoStream/mockGitHost";
import { cloneIntoPortal, startDocportal } from "../../tests/video-stream/portal";

const DOCKERFILE = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../../apps/docportal/Dockerfile");

const CATALOGS = Number(env.optional("GX_E2E_PORTAL_MEMORY_CATALOGS") ?? 8);
const ATTACHMENTS = Number(env.optional("GX_E2E_PORTAL_MEMORY_ATTACHMENTS") ?? 30);
const CYCLES = Number(env.optional("GX_E2E_PORTAL_MEMORY_CYCLES") ?? 8);
const INTERVAL_SECONDS = 30;
const ARTICLE = { path: "article", title: "Attachments" };

// Linux runs of the MR that added this: parse workers kept, 8 catalogs, -15 MB and 1.4%; replaced by task count, three
// attempts, 76-217 MB and 95-101%. Growth is the noisier of the two.
const MAX_GROWTH_MB = 100;
const MAX_IDLE_CPU_PERCENT = 10;
// Linux runs in 10 s of idling: 4 with Bun's GC timer off, 32 with it. On a real portal the timer also brought bursts of full
// collections that took 72% of a core; those come with hours of traffic, so a run this short shows only that it is off.
const MAX_IDLE_COLLECTIONS = 10;
// A variable of the Dockerfile to leave out, to see what it is worth. GitLab passes job variables only on a job's first play.
const WITHOUT_ENV = env.optional("GX_E2E_PORTAL_MEMORY_WITHOUT_ENV");

/** Values only, as `ENV` sets them: a `${BUILD_ARG}` means nothing without the build. */
const COLLECTION_LOG = Object.fromEntries([["BUN_JSC_logGC", "1"]]);

// The port and the data folder are the test's own: `startDocportal` puts the variables given to it last.
const OWN_ENV = ["PORT", "ROOT_PATH"];

const bakedInEnvironment = () => {
	const dockerfile = readFileSync(DOCKERFILE, "utf8");
	const blocks = [...dockerfile.matchAll(/^ENV ((?:.*\\\n)*.*)$/gm)].map((match) => match[1]);
	const block = blocks.find((env) => env.startsWith("PORT=")) ?? "";
	return Object.fromEntries(
		block
			.split(/\\\n/)
			.map((line) => /^\s*([A-Z_]+)=(\S*)/.exec(line))
			.filter(
				(match): match is RegExpExecArray =>
					match !== null &&
					!match[2].includes("$") &&
					!OWN_ENV.includes(match[1]) &&
					match[1] !== WITHOUT_ENV,
			)
			.map((match) => [match[1], match[2].replaceAll('"', "")]),
	);
};

const statusValue = (pid: number, field: string) => {
	const line = readFileSync(`/proc/${pid}/status`, "utf8")
		.split("\n")
		.find((l) => l.startsWith(`${field}:`));
	return Number(line?.split(/\s+/)[1] ?? 0);
};
const megabytes = (pid: number, field: string) => Math.round(statusValue(pid, field) / 1024);

const cpuTicks = (pid: number) => {
	const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
	const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
	return Number(fields[11]) + Number(fields[12]);
};

const catalogOf = (i: number) => `memory-${i}`;
const wordOf = (cycle: number) => `quokka${cycle}x`;
const files = (cycle: number) => {
	const names = Array.from({ length: ATTACHMENTS }, (_, i) => `attachment-${i}.pdf`);
	return {
		".doc-root.yaml": "title: Memory\n",
		"article.md": `---\ntitle: ${ARTICLE.title}\n---\n\n${names.map((name) => `[${name}](./${name})`).join("\n\n")}\n\nCycle ${cycle}\n`,
		...Object.fromEntries(names.map((name, i) => [name, pdfWith(`${wordOf(cycle)} attachment ${i}`)])),
	};
};

test.describe("memory of a portal over auto-pull cycles", () => {
	test("stops growing, stays up and goes quiet when idle", async ({ browser }, testInfo) => {
		test.skip(process.platform !== "linux", "reads /proc and needs glibc");
		test.setTimeout((CYCLES + 4) * (INTERVAL_SECONDS + 60) * 1000);

		const catalogs = Array.from({ length: CATALOGS }, (_, i) => catalogOf(i));
		const host = await startMockGitHost();
		const port = Number(new URL(testInfo.project.use.baseURL as string).port) + 1;
		const portal = await startDocportal(port, {
			...bakedInEnvironment(),
			...COLLECTION_LOG,
			AUTO_PULL_TOKEN: host.token,
			AUTO_PULL_USERNAME: "git",
			AUTO_PULL_INTERVAL: String(INTERVAL_SECONDS),
			GRAMAX_LOG_LEVEL: "commands",
		}).catch(async (error) => {
			await host.close();
			throw error;
		});
		const pid = portal.pid as number;
		const assertRunning = () => expect(portal.exitStatus(), "the portal is still running").toBeNull();
		const finishedCycles = () => {
			assertRunning();
			return portal.log().split("Auto-pull cycle done").length - 1;
		};
		const findsAttachment = async (catalog: string, word: string) => {
			const params = new URLSearchParams({ query: word, catalogName: catalog });
			const response = await fetch(`${portal.baseURL}/api/search/searchCommand?${params}`);
			return response.ok && ((await response.json()) as unknown[]).length > 0;
		};
		const samples: { cycle: number; anonMb: number; threads: number }[] = [];

		try {
			for (const catalog of catalogs) host.addRepository(`gx/${catalog}`, files(0));
			for (const catalog of catalogs)
				await cloneIntoPortal(browser, portal.baseURL, host, { group: "gx", name: catalog }, ARTICLE);

			for (let cycle = 1; cycle <= CYCLES; cycle++) {
				for (const catalog of catalogs) host.commit(`gx/${catalog}`, files(cycle));
				const before = finishedCycles();
				await expect
					.poll(finishedCycles, { message: `cycle ${cycle} ends`, timeout: (INTERVAL_SECONDS + 60) * 1000 })
					.toBeGreaterThan(before);
				await expect
					.poll(
						async () => {
							assertRunning();
							const indexed = await Promise.all(
								catalogs.map((catalog) => findsAttachment(catalog, wordOf(cycle))),
							);
							return catalogs.filter((_, i) => !indexed[i]);
						},
						{ message: `catalogs missing the attachment text from cycle ${cycle}`, timeout: 60_000 },
					)
					.toEqual([]);
				samples.push({ cycle, anonMb: megabytes(pid, "RssAnon"), threads: statusValue(pid, "Threads") });
			}

			const ticksBefore = cpuTicks(pid);
			const logBefore = portal.log().length;
			await new Promise((done) => setTimeout(done, 10_000));
			assertRunning();
			const idleCpuPercent = (cpuTicks(pid) - ticksBefore) / 10;
			const idleCollections = portal.log().slice(logBefore).split(": START ").length - 1;
			const settled = samples[Math.min(2, samples.length - 1)];
			const growthMb = samples[samples.length - 1].anonMb - settled.anonMb;
			const report = {
				catalogs: CATALOGS,
				attachments: ATTACHMENTS,
				samples,
				growthMb,
				idleCpuPercent,
				idleCollections,
				peakMb: megabytes(pid, "VmHWM"),
			};

			await testInfo.attach("portal-memory.json", {
				body: JSON.stringify(report, null, 2),
				contentType: "application/json",
			});
			console.log(`portal memory: ${JSON.stringify(report)}`);

			expect(portal.log().split("Server started at").length - 1, "the portal started once").toBe(1);
			expect(portal.log(), "the log holds no parse failure").not.toContain("parse-failed");
			expect(growthMb, `anon grows at most ${MAX_GROWTH_MB} MB after cycle 3`).toBeLessThanOrEqual(MAX_GROWTH_MB);
			expect(idleCpuPercent, "the idle portal is quiet").toBeLessThanOrEqual(MAX_IDLE_CPU_PERCENT);
			expect(idleCollections, "the idle portal does not collect on a timer").toBeLessThanOrEqual(
				MAX_IDLE_COLLECTIONS,
			);
		} finally {
			await portal.stop().finally(() => host.close());
		}
	});
});
