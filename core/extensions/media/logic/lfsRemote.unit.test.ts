/** @jest-environment node */
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import { catalogRemote, gitLfsRemote } from "./lfsRemote";

const SOURCE = { domain: "ges.example", token: "user-token", gitServerUsername: "oauth2" } as GitSourceData;
const REMOTE = { protocol: "https" as const, host: "ges.example", repo: "gx/test/docs" };

describe("catalogRemote", () => {
	it("reads the repository of a remote URL without its credentials", () => {
		expect(catalogRemote("https://ci:secret@GitLab.example:8443/gx/test/temp/docs.git")).toEqual({
			protocol: "https",
			host: "gitlab.example:8443",
			repo: "gx/test/temp/docs",
		});
	});

	it.each(["git@gitlab.example:gx/docs.git", "https://gitlab.example/docs", "", undefined])(
		"has no remote to stream from for %p",
		(url) => {
			expect(catalogRemote(url)).toBeNull();
		},
	);
});

describe("gitLfsRemote", () => {
	it("asks the LFS of the repository the way the desktop's git does", () => {
		expect(gitLfsRemote(REMOTE, { ...SOURCE, protocol: "http" })).toEqual({
			batchUrl: "https://ges.example/gx/test/docs.git/info/lfs/objects/batch",
			headers: {
				Authorization: `Basic ${btoa("oauth2:user-token")}`,
				"x-private-token": "user-token",
				"x-git-username": "oauth2",
				"x-protocol": "http",
			},
		});
	});

	it("sends no credentials for a source without a token", () => {
		expect(gitLfsRemote(REMOTE, { domain: "ges.example", token: "" } as GitSourceData).headers).toEqual({
			"x-git-username": "git",
		});
	});
});
