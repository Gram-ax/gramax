const localMidnight = (day: string): Date => {
	const [year, month, date] = day.split("-").map(Number);
	return new Date(year, month - 1, date);
};

export const periodOfDays = (startDate: string, endDate: string): { from: string; to: string } => ({
	from: localMidnight(startDate).toISOString(),
	to: localMidnight(endDate).toISOString(),
});
