import { Button } from "@ext/enterprise/components/admin/ui-kit/Button";
import t from "@ext/localization/locale/translate";

interface QuizScanMoreProps {
	scanned: number;
	isEmpty: boolean;
	isLoading: boolean;
	onLoadMore: () => void;
}

export const QuizScanMore = ({ scanned, isEmpty, isLoading, onLoadMore }: QuizScanMoreProps) => (
	<div className="flex items-center justify-between gap-3 text-sm text-muted">
		<span>
			{t(isEmpty ? "enterprise.admin.quiz.attempts.not-found" : "enterprise.admin.quiz.attempts.scanned", {
				n: scanned,
			})}
		</span>
		<Button disabled={isLoading} onClick={onLoadMore} size="sm" variant="outline">
			{t("enterprise.admin.quiz.attempts.load-more")}
		</Button>
	</div>
);
