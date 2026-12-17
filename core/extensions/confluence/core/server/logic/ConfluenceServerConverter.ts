import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import assertMaxFileSize from "@core/Resource/assertMaxFileSize";
import fileNameUtils from "@core-ui/fileNameUtils";
import type ConfluenceServerAPI from "@ext/confluence/core/api/ConfluenceServerAPI";
import getConfluenceExtension from "@ext/confluence/core/api/getConfluenceExtension";
import generateConfluenceArticleLink from "@ext/confluence/core/logic/generateConfluenceArticleLink";
import type { ConfluenceArticle } from "@ext/confluence/core/model/ConfluenceArticle";
import type ConfluenceConverter from "@ext/confluence/core/model/ConfluenceConverter";
import convertHTMLUnsupportedNode from "@ext/confluence/core/server/logic/convertHTMLUnsupportedNode";
import getServerConvertors from "@ext/confluence/core/server/logic/getServerConvertors";
import type ConfluenceServerSourceData from "@ext/confluence/core/server/model/ConfluenceServerSourceData.schema";
import type HTMLNodeConverter from "@ext/confluence/core/server/model/HTMLNodeConverter";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { makeSourceApi } from "@ext/git/actions/Source/makeSourceApi";
import t from "@ext/localization/locale/translate";
import { logError } from "@ext/loggers/opentelemetry";
import type { JSONContent } from "@tiptap/core";

export default class ConfluenceServerConverter implements ConfluenceConverter {
	private _confluencePageUrl: string;
	private _articleId: string;
	private _articlePath: Path;
	private _allFileNames: string[];
	private _conversionMap: Record<string, HTMLNodeConverter>;

	constructor(
		private _data: ConfluenceServerSourceData,
		private _fp: FileProvider,
	) {
		this._conversionMap = getServerConvertors();
	}

	async convert(article: ConfluenceArticle, articlePath: Path): Promise<JSONContent> {
		this._allFileNames = [];
		this._confluencePageUrl = generateConfluenceArticleLink(article, false);
		const parser = new DOMParser();
		const doc = parser.parseFromString(confFixBadHTML(article.content), "text/html");
		this._articleId = article.id;
		this._articlePath = articlePath;

		return this._convertConfluenceToGramax(doc.body);
	}

	private async _convertConfluenceToGramax(node: HTMLElement): Promise<JSONContent> {
		const gramaxNode = await this._convertConfluenceNodeToGramaxNode(node);

		if (!gramaxNode) return;
		const childNodes = Array.from(node.childNodes) as HTMLElement[];
		if (childNodes.length > 0) {
			const newContent = [];
			for (const child of childNodes) {
				const newNode = await this._convertConfluenceToGramax(child);
				if (newNode) newContent.push(newNode);
			}
			if (!gramaxNode?.content) gramaxNode.content = newContent;
		}
		return gramaxNode;
	}

	private async _convertConfluenceNodeToGramaxNode(htmlNode: HTMLElement): Promise<JSONContent> {
		if (htmlNode.nodeType === Node.TEXT_NODE && !htmlNode.textContent?.trim()) {
			return Promise.resolve(null);
		}

		let tagName = htmlNode?.tagName?.toLowerCase() ?? "text";

		if (tagName === "ac:structured-macro") tagName = htmlNode.getAttribute("ac:name");

		const convert: HTMLNodeConverter = this._conversionMap[tagName];

		return convert
			? await convert(htmlNode, {
					save: this._saveAttachment.bind(this),
					confluencePageUrl: this._confluencePageUrl,
					data: this._data,
				})
			: convertHTMLUnsupportedNode(htmlNode, this._confluencePageUrl);
	}

	private async _saveAttachment(fileName: string, articleId = this._articleId) {
		try {
			const api = makeSourceApi(this._data) as ConfluenceServerAPI;
			const attachment = await api.getAttachmentData(fileName, articleId);

			if (!attachment) {
				const values = { fileName };
				throw new DefaultError(t("confluence.error.couldnt-find-file", values), null, {
					messageTemplate: { key: "confluence.error.couldnt-find-file", values },
				});
			}

			assertMaxFileSize(attachment.fileSize);

			const { fileNameWithoutExtension, extension } = getConfluenceExtension(attachment.title);

			if (!extension) {
				const values = { ext: attachment.mediaType };
				throw new DefaultError(t("import.error.ext-not-supported", values), null, {
					messageTemplate: { key: "import.error.ext-not-supported", values },
				});
			}

			const blob = await api.downloadAttachment(attachment.downloadLink);
			const newName = fileNameUtils.getNewName(this._allFileNames, fileNameWithoutExtension, extension);
			this._allFileNames.push(newName);
			const filePath = this._articlePath.parentDirectoryPath.join(new Path(newName));

			await this._fp.write(filePath, Buffer.from(await blob.arrayBuffer()));
			return { newName, title: attachment.title };
		} catch (error) {
			logError("confluence-attachment-download-failed", error);
		}
	}
}

export const confFixBadHTML = (content: string): string => {
	const emoticonRegex = /<ac:emoticon[^>]*ac:emoji-id="([^"]+)"[^>]*\/>/g;
	return content.replace(emoticonRegex, (_match, emojiId) => {
		return `<emoji id="${emojiId}"></emoji>`;
	});
};
