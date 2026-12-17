/** Writes a DOCX export directly to a user-chosen file on desktop and reveals it in the file manager. */
export interface DocxFileSaver {
	chooseDestination: (fileName: string) => Promise<string | null>;
	save: (path: string, data: Uint8Array) => Promise<void>;
	showInFolder: (path: string) => Promise<void>;
}
