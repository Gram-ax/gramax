import { ListGroupHeader } from "@ui-kit/ListGroupHeader";
import { Fragment, type ReactNode, useState } from "react";

type AccessSectionProps<T> = {
	getKey: (row: NoInfer<T>) => string;
	renderRow: (row: NoInfer<T>) => ReactNode;
	rows: readonly T[];
	title: string;
};

/** One block of the access list or of the search results, collapsed by its header; an empty block is left out. */
export const AccessSection = <T,>(props: AccessSectionProps<T>) =>
	props.rows.length ? <CollapsibleSection {...props} /> : null;

const CollapsibleSection = <T,>({ getKey, renderRow, rows, title }: AccessSectionProps<T>) => {
	const [open, setOpen] = useState(true);

	return (
		<section>
			<ListGroupHeader
				className="-mx-2 w-[calc(100%+1rem)]"
				count={rows.length}
				label={title}
				onToggle={() => setOpen((current) => !current)}
				open={open}
			/>
			{open && rows.map((row) => <Fragment key={getKey(row)}>{renderRow(row)}</Fragment>)}
		</section>
	);
};
