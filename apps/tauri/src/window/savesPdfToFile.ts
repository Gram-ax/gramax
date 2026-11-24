/**
 * Desktop builds that register `save_pdf`: on macOS and Windows the webview prints the page to a file itself,
 * without the print dialog. The Linux build keeps the dialog.
 */
const savesPdfToFile = (userAgent: string) => /Mac|Windows/.test(userAgent);

export default savesPdfToFile;
