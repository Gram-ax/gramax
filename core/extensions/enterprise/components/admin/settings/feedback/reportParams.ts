export const reportParams = (query: object): URLSearchParams => {
	const params = new URLSearchParams();
	for (const [key, value] of Object.entries(query)) {
		for (const item of Array.isArray(value) ? value : [value]) {
			if ((typeof item === "string" && item) || typeof item === "number") params.append(key, String(item));
		}
	}
	return params;
};
