export type EditorsSettings = {
	count: number;
	/** Absent from GES Cloud and from a GES older than this client. */
	unlimited?: boolean;
	editors: string[] | null;
};
