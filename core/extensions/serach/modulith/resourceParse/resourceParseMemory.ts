/** What parsing one file may take where the machine's memory is unknown, as on a server. */
export const DEFAULT_PARSE_MEMORY_BYTES = 500 * 1024 * 1024;

/**
 * A tenth of the machine's memory, at most the default: 205 MB on a 2 GB machine. It bounds what a library reads whole
 * (an xls, xlsb or ods, a slide of a deck) and the shared strings of a workbook; a file above it is found by its name.
 */
export const parseMemoryBytesFor = (totalMemoryBytes: number | undefined): number =>
	totalMemoryBytes ? Math.min(DEFAULT_PARSE_MEMORY_BYTES, totalMemoryBytes / 10) : DEFAULT_PARSE_MEMORY_BYTES;
