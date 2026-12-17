import { cn } from "@core-ui/utils/cn";
import { Fragment } from "react";

export interface QuizFact {
	label: string;
	value?: string;
}

export const QuizFacts = ({ items, className }: { items: QuizFact[]; className?: string }) => (
	<span className={cn("flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs", className)}>
		{items.map((item, index) => (
			<Fragment key={item.label}>
				{index > 0 && (
					<span aria-hidden className="text-muted opacity-60">
						/
					</span>
				)}
				<span>
					{item.label}
					{item.value !== undefined && (
						<>
							{" "}
							<span className="font-medium tabular-nums text-primary-fg">{item.value}</span>
						</>
					)}
				</span>
			</Fragment>
		))}
	</span>
);
