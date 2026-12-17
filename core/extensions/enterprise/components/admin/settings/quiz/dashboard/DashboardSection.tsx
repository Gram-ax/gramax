import type { ReactNode } from "react";

interface DashboardSectionProps {
	title: string;
	count?: number | string;
	tools?: ReactNode;
	children: ReactNode;
}

export const DashboardSection = ({ title, count, tools, children }: DashboardSectionProps) => (
	<section className="flex min-w-0 flex-col gap-3">
		<div className="flex flex-wrap items-center justify-between gap-3">
			<h6 className="flex items-center gap-2 font-medium">
				{title}
				{count !== undefined && <span className="text-sm font-normal text-muted">{count}</span>}
			</h6>
			{tools}
		</div>
		{children}
	</section>
);
