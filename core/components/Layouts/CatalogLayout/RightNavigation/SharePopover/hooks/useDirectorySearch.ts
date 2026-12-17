import { useEffect, useState } from "react";

type DirectoryAnswer<T> = { query: string; results: T[]; error: boolean };

const noResults: never[] = [];

/** Searches a directory for each comma-separated term of a typed query, keeping the answers of the latest query. */
export const useDirectorySearch = <T>(query: string, search?: (term: string) => Promise<T[]>) => {
	const [answer, setAnswer] = useState<DirectoryAnswer<T> | null>(null);
	useEffect(() => {
		if (!search || !query.trim()) return;
		let active = true;
		const timer = setTimeout(() => {
			const terms = query
				.split(/[,;]/)
				.map((part) => part.trim())
				.filter(Boolean);
			void Promise.allSettled(terms.map((term) => Promise.resolve().then(() => search(term)))).then((settled) => {
				if (!active) return;
				setAnswer({
					query,
					error: settled.some((result) => result.status === "rejected"),
					results: settled.flatMap((result) => (result.status === "fulfilled" ? result.value : [])),
				});
			});
		}, 200);
		return () => {
			active = false;
			clearTimeout(timer);
		};
	}, [query, search]);
	const isAnswered = answer?.query === query;
	return {
		results: isAnswered ? answer.results : noResults,
		error: isAnswered && answer.error,
		isPending: Boolean(search && query.trim()) && !isAnswered,
	};
};
