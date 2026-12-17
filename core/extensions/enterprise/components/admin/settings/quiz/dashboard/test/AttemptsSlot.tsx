import t from "@ext/localization/locale/translate";
import type { ReactNode } from "react";
import { formatInt } from "../format";

interface AttemptsSlotProps {
	count: number;
	children: ReactNode;
}

export const AttemptsSlot = ({ count, children }: AttemptsSlotProps) => (
	<section className="flex flex-col gap-3">
		<h6 className="font-medium">
			{t("enterprise.admin.quiz.dashboard.test.attempts.title")}{" "}
			<span className="text-sm font-normal text-muted">{formatInt(count)}</span>
		</h6>
		{children}
	</section>
);
