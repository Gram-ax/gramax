import { useHomeLayoutEditBarSlot } from "@components/HomePage/HomeLayoutEditBarSlot";
import { useHomepageLayoutStore } from "@components/HomePage/store/homepageLayoutStore";
import { cn } from "@core-ui/utils/cn";
import { GlassPanel } from "@ui-kit/GlassPanel";
import type React from "react";

const TopMenuWrapper = ({ children, className }: { children: React.ReactNode; className?: string }) => {
	const editBar = useHomeLayoutEditBarSlot();
	const isEditing = useHomepageLayoutStore((state) => state.editScope !== null) && editBar !== null;

	return (
		<GlassPanel
			className={cn(
				"block w-full top-0 rounded-none pt-[var(--home-titlebar-offset,0rem)]",
				isEditing && "bg-primary-bg",
				className,
			)}
			data-qa="top-menu"
			data-testid="top-menu"
			elevation="none"
			role="menubar"
			style={{ position: "sticky", zIndex: "var(--z-index-top-menu)" }}
		>
			<div className="top-menu">
				<div
					className={cn(
						"grid py-1.5 lg:py-2.5",
						"[.menu-open[data-state=open]_&]:bg-[hsl(var(--alpha-high-05))]",
					)}
				>
					<div
						className={cn(
							"col-start-1 row-start-1 flex flex-row items-center justify-between",
							isEditing && "invisible",
						)}
					>
						{children}
					</div>
					{isEditing && (
						<div className="col-start-1 row-start-1 flex min-w-0 items-center" ref={editBar?.setSlot} />
					)}
				</div>
			</div>
		</GlassPanel>
	);
};

export const TopMenuLeftSide = ({ children }: { children: React.ReactNode }) => {
	return <div className="flex flex-row items-center gap-3 lg:gap-6">{children}</div>;
};

export const TopMenuLeftSideActions = ({ children }: { children?: React.ReactNode }) => {
	return <div className="flex flex-row items-center lg:gap-2">{children}</div>;
};

export const TopMenuRightSide = ({ children }: { children: React.ReactNode }) => {
	return <div className="flex flex-row items-center gap-0.5 lg:gap-2">{children}</div>;
};

export default TopMenuWrapper;
