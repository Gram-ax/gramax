export enum ResponseKind {
	json = "json",
	plain = "plain",
	css = "css",
	blob = "blob",
	file = "file",
	none = "none",
	redirect = "redirect",
	html = "html",
	stream = "stream",
	/** A file served by HTTP byte ranges; the command answers with a `ByteRangeBody` (`@core/Api/byteRange`). */
	byteRange = "byteRange",
}
