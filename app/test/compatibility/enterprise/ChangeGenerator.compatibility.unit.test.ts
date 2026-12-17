import { parseSections } from "@ext/workspace/layout/parseSections";
import ChangeGenerator from "../../../../services/core/Logic/EnterpriseConfig/ChangeLogger/ChangeGenerator";
import type { BaseWorkspace } from "../../../../services/core/Logic/EnterpriseConfig/Types/Workspace";

describe("Client layouts and server change logging", () => {
	const changeGenerator = new ChangeGenerator();
	it("does not report legacy sections as deleted during an equivalent layout migration", () => {
		const base = {
			name: "Workspace",
			git: { source: { repos: [], type: "GitLab", url: "https://gitlab.com" } },
			style: {},
			wordTemplates: [],
			pdfTemplates: [],
		} as BaseWorkspace;
		const sections = { docs: { title: "Docs", catalogs: ["a"] } };
		const oldWorkspace = { ...base, sections };
		const newWorkspace = {
			...base,
			layout: {
				items: parseSections([
					{ id: "docs", title: "Docs", items: [{ type: "catalog", name: "a" }] },
				]) as NonNullable<BaseWorkspace["layout"]>["items"],
			},
		};

		expect(changeGenerator.getWorkspaceChanges(oldWorkspace, newWorkspace)).toEqual([]);
	});
});
