import { env } from "@app/resolveModule/env";

const getIssueLink = (id: string) => {
	const baseUrl = env("ISSUE_TRACKER_URL").trim().replace(/\/+$/, "");
	return baseUrl ? `${baseUrl}/${id}` : `#${id}`;
};

export default getIssueLink;
