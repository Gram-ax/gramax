import type { TemplateLink } from "@ext/errorHandlers/model/MessageTemplate";

export const gramaxIssuesLink: TemplateLink = {
	href: "https://github.com/gram-ax/gramax/issues",
	text: "GitHub",
};

export const gramaxDownloadLink = (text: string): TemplateLink => ({ href: "https://gram.ax", text });
