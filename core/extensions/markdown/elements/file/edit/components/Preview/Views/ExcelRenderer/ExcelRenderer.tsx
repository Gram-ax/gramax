import type { RendererProps } from "@ext/markdown/elements/file/edit/components/Preview/FilePreview";
import { useEffect, useMemo, useRef, useState } from "react";
import createExcelWorker from "./createExcelWorker";
import type { ExcelParseOkResponse, ExcelParseResponse } from "./excelParse.worker";
import { type AOAColumn, VirtualTable } from "./VirtualTable";

type ParsedSheet = Pick<ExcelParseOkResponse, "data" | "firstCol" | "colCount" | "colWidths" | "merges">;

const EMPTY_SHEET: ParsedSheet = { data: [], firstCol: 0, colCount: 0, merges: [] };

const encodeCol = (n: number): string => {
	let name = "";

	for (let col = n; col >= 0; col = Math.floor(col / 26) - 1) {
		name = String.fromCharCode(65 + (col % 26)) + name;
	}

	return name;
};

const ExcelRenderer = ({ file, onLoad, onError, onMetaChange, selectedSheetName }: RendererProps) => {
	const [sheet, setSheet] = useState<ParsedSheet>(EMPTY_SHEET);
	const workerRef = useRef<Worker>(null);

	useEffect(() => {
		const worker = createExcelWorker();
		workerRef.current = worker;

		worker.onmessage = (event: MessageEvent<ExcelParseResponse>) => {
			const response = event.data;

			if ("error" in response) {
				onError?.(new Error(response.error));
				return;
			}

			setSheet(response);
			onMetaChange?.({
				sheetCount: response.sheetCount,
				sheetName: response.sheetName,
				sheetNames: response.sheetNames,
			});
			onLoad?.();
		};

		worker.onerror = (e) => {
			onError?.(e);
		};

		const loadData = async () => {
			try {
				setSheet(EMPTY_SHEET);
				const buffer = await file.arrayBuffer();
				worker.postMessage({ buffer, sheetName: selectedSheetName }, [buffer]);
			} catch (err) {
				onError?.(err);
			}
		};

		void loadData();

		return () => {
			worker.terminate();
			workerRef.current = null;
		};
	}, [file, onLoad, onError, onMetaChange, selectedSheetName]);

	const columns: AOAColumn[] = useMemo(
		() =>
			Array.from({ length: sheet.colCount }, (_, i) => ({
				key: String(i),
				name: encodeCol(sheet.firstCol + i),
				width: sheet.colWidths?.[i],
			})),
		[sheet],
	);

	return (
		<div className="box-border flex h-full min-h-[420px] w-full flex-col items-center justify-center pb-6">
			<div className="min-h-0 w-full flex-1 overflow-hidden rounded-lg border border-primary-border bg-secondary-bg [&>div:first-of-type]:h-full">
				<VirtualTable columns={columns} merges={sheet.merges} rows={sheet.data} />
			</div>
		</div>
	);
};

export default ExcelRenderer;
