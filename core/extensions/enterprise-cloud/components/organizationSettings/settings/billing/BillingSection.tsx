import { cn } from "@core-ui/utils/cn";
import type { ReactNode } from "react";

interface BillingSectionProps {
	title: string;
	children: ReactNode;
}

export const BillingSection = ({ title, children }: BillingSectionProps) => (
	<section className="flex flex-col gap-3">
		<h2 className="font-semibold text-base">{title}</h2>
		{children}
	</section>
);

export const BillingCard = ({ children, className }: { children: ReactNode; className?: string }) => (
	<div className={cn("overflow-hidden rounded-xl border", className)}>{children}</div>
);
