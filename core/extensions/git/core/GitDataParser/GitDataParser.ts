import type SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import type Path from "../../../../logic/FileProvider/Path/Path";

export class GitDataParser {
	getEditFileLink(
		sourceName: string,
		group: string,
		repName: string,
		branch: string,
		filePath: Path,
		sourceType: SourceType,
	): string {
		const links: Record<SourceType, string> = {
			Git: "",
			GitHub: `https://${sourceName}/${group}/${repName}/edit/${branch}/${filePath.value}`,
			GitLab: `https://${sourceName}/-/ide/project/${group}/${repName}/blob/${branch}/-/${filePath.value}`,
			GitVerse: `https://${sourceName}/${group}/${repName}/content/${branch}/${filePath.value}`,
			Gitea: `https://${sourceName}/${group}/${repName}/src/branch/${branch}/${filePath.value}`,

			"Confluence Cloud": "",
			"Confluence self-hosted server": "",

			Notion: "",

			"GES Cloud site": "",
		};
		return links[sourceType];
	}
}

const gitDataParser = new GitDataParser();

export default gitDataParser;
