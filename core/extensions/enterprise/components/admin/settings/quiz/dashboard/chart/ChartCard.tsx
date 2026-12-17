import { Card } from "@ui-kit/Card";
import type { ReactNode } from "react";

interface ChartCardProps {
	title: string;
	tools?: ReactNode;
	children: ReactNode;
}

export const ChartCard = ({ title, tools, children }: ChartCardProps) => (
	<Card className="flex min-w-0 flex-col gap-4 p-6">
		<div className="flex flex-wrap items-start justify-between gap-3">
			<h6 className="font-medium">{title}</h6>
			{tools && <div className="flex flex-wrap items-center gap-3">{tools}</div>}
		</div>
		{children}
	</Card>
);
