const parts = (key: string) => {
	const [year, month, day] = key.split("-").map(Number);
	return { year, monthIndex: month - 1, day };
};

export const dayStart = (key: string): Date => {
	const { year, monthIndex, day } = parts(key);
	return new Date(year, monthIndex, day);
};

export const dayEnd = (key: string): Date => {
	const { year, monthIndex, day } = parts(key);
	return new Date(year, monthIndex, day, 23, 59, 59, 999);
};
