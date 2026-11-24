import type GitStorageData from "@ext/git/core/model/GitStorageData";
import assert from "assert";

const getUrlFromGitStorageData = (data: GitStorageData, gitExtension = false): string => {
	assert(data, "expected GitStorageData to be not null");

	if (data.url) {
		if (data.url.startsWith("http")) return data.url;
		return `${data.source.protocol || "https"}://${data.url}`;
	}

	const repositoryPath = [data.group, data.name].filter(Boolean).join("/");

	return `${data.source.protocol || "https"}://${data.source.domain}/${repositoryPath}${gitExtension ? ".git" : ""}`;
};

export default getUrlFromGitStorageData;
