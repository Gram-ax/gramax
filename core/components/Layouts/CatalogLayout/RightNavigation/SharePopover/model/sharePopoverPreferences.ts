export type ShareLevel = "catalog" | "article";
export type ExportLevel = "catalog" | "category" | "article";
/** The file the user downloads; the server's `ExportFormat` names how a PDF or DOCX is rendered, and has no ZIP. */
export type ExportFileFormat = "pdf" | "docx" | "zip";
export type SharePopoverPreferences = {
	tab: "share" | "export" | "web";
	shareLevel: ShareLevel;
	exportLevel: ExportLevel;
	exportFormat: ExportFileFormat;
	webPublishLevel: ExportLevel;
};
