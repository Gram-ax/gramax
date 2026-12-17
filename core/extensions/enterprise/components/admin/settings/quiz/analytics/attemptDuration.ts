export const attemptDuration = ({
	startedAt,
	createdAt,
}: {
	startedAt: Date | null;
	createdAt: Date | null;
}): number | null =>
	startedAt === null || createdAt === null ? null : (createdAt.getTime() - startedAt.getTime()) / 1000;

export const formatDuration = (seconds: number | null): string => {
	if (seconds === null) return "—";
	const rounded = Math.round(seconds);
	return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, "0")}`;
};
