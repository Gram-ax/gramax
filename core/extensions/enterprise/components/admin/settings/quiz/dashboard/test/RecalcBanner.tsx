import { Button } from "@ext/enterprise/components/admin/ui-kit/Button";
import t from "@ext/localization/locale/translate";
import { Alert, AlertDescription, AlertIcon } from "@ui-kit/Alert";
import { AnimatePresence, motion } from "motion/react";

interface RecalcBannerProps {
	visible: boolean;
	onReset: () => void;
}

export const RecalcBanner = ({ visible, onReset }: RecalcBannerProps) => (
	<AnimatePresence initial={false}>
		{visible && (
			<motion.div
				animate={{ opacity: 1, height: "auto" }}
				exit={{ opacity: 0, height: 0 }}
				initial={{ opacity: 0, height: 0 }}
				key="recalc-banner"
				style={{ overflow: "hidden" }}
				transition={{ duration: 0.15, ease: "easeOut" }}
			>
				<Alert focus="low" status="info">
					<AlertIcon className="self-center" icon="info" />
					<AlertDescription className="flex items-center justify-between gap-4">
						{t("enterprise.admin.quiz.dashboard.test.recalc.banner")}
						<Button onClick={onReset} size="sm" variant="text">
							{t("enterprise.admin.quiz.dashboard.test.recalc.reset")}
						</Button>
					</AlertDescription>
				</Alert>
			</motion.div>
		)}
	</AnimatePresence>
);
