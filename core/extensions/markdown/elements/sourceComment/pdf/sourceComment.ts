import type { Content } from "pdfmake/interfaces";

// A comment is for the authors of the file: an exported document has no place for it.
export const sourceCommentHandler = async (): Promise<Content[]> => [];
