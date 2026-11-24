import { Counter } from "@ui-kit/Counter";

export const NavigationDragPreview = ({ name, extraCount }: { name: string; extraCount: number }) => {
	return (
		<div className="flex h-7 items-center gap-2 rounded-lg bg-secondary-bg p-1.5 pl-2 text-sm font-normal text-primary-fg opacity-85 shadow-md whitespace-nowrap overflow-hidden">
			<span className="min-w-0 overflow-hidden">{name}</span>
			{extraCount > 0 && (
				<Counter className="ml-auto shrink-0 rounded-full" size="xs" variant="secondary">
					+{extraCount}
				</Counter>
			)}
		</div>
	);
};
