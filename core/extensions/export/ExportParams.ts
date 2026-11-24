/** What the export dialog asks for, the same for PDF and DOCX. */
export interface ExportParams {
	titlePage: boolean;
	tocPage: boolean;
	titleNumber: boolean;
	articleTitle?: boolean;
	hideChildLinks?: boolean;
	template?: string;
}
