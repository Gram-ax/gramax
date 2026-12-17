import { Skeleton } from "@ui-kit/Skeleton";

export const NotificationSettingsSkeleton = ({ showSubscribers }: { showSubscribers: boolean }) => (
	<div aria-hidden className="flex flex-col gap-5">
		<div aria-hidden className="flex flex-col gap-5">
			{!showSubscribers &&
				[0, 1, 2].map((row) => (
					<div className="flex items-center justify-between gap-4" key={row}>
						<div className="flex flex-1 flex-col gap-2">
							<Skeleton className="h-4 w-3/5" />
							<Skeleton className="h-3 w-4/5" />
						</div>
						<Skeleton className="h-5 w-9 shrink-0 rounded-full" />
					</div>
				))}
			{showSubscribers && (
				<div className="flex flex-col gap-4 pt-4">
					<Skeleton className="h-4 w-1/3" />
					<Skeleton className="h-3 w-4/5" />
					{[0, 1].map((field) => (
						<div className="flex flex-col gap-2" key={field}>
							<Skeleton className="h-3 w-1/5" />
							<Skeleton className="h-9 w-full rounded-md" />
						</div>
					))}
				</div>
			)}
		</div>
	</div>
);
