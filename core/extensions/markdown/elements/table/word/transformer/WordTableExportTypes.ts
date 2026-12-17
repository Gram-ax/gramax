import type { JSONContent } from "@tiptap/core";
import type { ITableRowPropertiesOptions, TableCell, TableRow } from "docx";
import type { AddOptionsWord } from "../../../../../wordExport/options/WordTypes";
import type { WordSerializerState } from "../../../../../wordExport/WordExportState";
import type { WordTableExport } from "./WordTableExport";

export type WordTableChild = (
	state: WordSerializerState,
	tag: JSONContent,
	wordTableExport: WordTableExport,
	addOptions?: TableAddOptionsWord,
) => Promise<TableRow | TableRow[] | TableCell>;

export type TableAddOptionsWord = AddOptionsWord & ITableRowPropertiesOptions;

export type WordTableChildren = Record<string, WordTableChild>;
