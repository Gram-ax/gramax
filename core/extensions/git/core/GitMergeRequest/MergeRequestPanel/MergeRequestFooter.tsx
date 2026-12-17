import isSameEmail from "@core/utils/isSameEmail";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import type { MergeRequestStatus } from "@ext/git/core/GitMergeRequest/components/Elements/Status";
import MergeButton from "@ext/git/core/GitMergeRequest/components/MergeButton";
import {
	ScheduleConflictAlert,
	ScheduleFailedAlert,
} from "@ext/git/core/GitMergeRequest/components/schedule/ScheduleAlerts";
import { ScheduledLine } from "@ext/git/core/GitMergeRequest/components/schedule/ScheduledLine";
import {
	ScheduleCheckbox,
	ScheduleSection,
	ScheduleSubmit,
} from "@ext/git/core/GitMergeRequest/components/schedule/ScheduleForm";
import {
	cancelSchedule,
	isWaiting,
	refreshBeforeAction,
	scheduleErrorText,
} from "@ext/git/core/GitMergeRequest/logic/schedule/scheduleActions";
import { type ScheduleClient, useScheduleClient } from "@ext/git/core/GitMergeRequest/logic/schedule/scheduleClient";
import {
	defaultForm,
	formOf,
	runAtError,
	type ScheduleFormValues,
} from "@ext/git/core/GitMergeRequest/logic/schedule/scheduleForm";
import { mergeRequestStore, useMergeRequestStore } from "@ext/git/core/GitMergeRequest/logic/store/MergeRequestStore";
import type { MergeRequest } from "@ext/git/core/GitMergeRequest/model/MergeRequest";
import t from "@ext/localization/locale/translate";
import { Description } from "@ui-kit/Description";
import { useEffect, useRef, useState } from "react";
import { MergeRequestApprovers } from "./MergeRequestApprovers";

/** The section, its form and its submit: what the scheduling checkbox or the change button opens. */
const useScheduleEditor = (mergeRequest: MergeRequest, client: ScheduleClient | null) => {
	const setSchedule = useMergeRequestStore((state) => state.setSchedule);
	const [mode, setMode] = useState<"new" | "edit" | null>(null);
	const [form, setForm] = useState<ScheduleFormValues>({ runAt: null, message: "" });
	const [serverError, setServerError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	const open = (schedule?: ScheduleFormValues) => {
		setForm(schedule ?? defaultForm(new Date()));
		setServerError(null);
		setMode(schedule ? "edit" : "new");
	};
	const close = () => setMode(null);

	const invalid = runAtError(form.runAt, new Date());
	const formError = invalid ? t(`git.merge-requests.schedule.errors.${invalid}`) : null;

	const submit = async () => {
		const { runAt } = form;
		if (invalid || !runAt) return;
		if (!client) return setServerError(scheduleErrorText("unavailable", "set", mergeRequest.targetBranchRef));
		setSaving(true);
		try {
			if (!(await refreshBeforeAction(mergeRequest, "schedule"))) return;
			const result = await client.api.setSchedule(client.token, {
				resourceId: client.resourceId,
				sourceBranch: mergeRequest.sourceBranchRef,
				runAt: runAt.toISOString(),
				message: form.message.trim() || null,
			});
			if (result.error)
				return setServerError(scheduleErrorText(result.error, "set", mergeRequest.targetBranchRef));
			setSchedule(result.schedule);
			close();
			void mergeRequestStore.getState().refresh();
		} finally {
			setSaving(false);
		}
	};

	return {
		mode,
		open,
		close,
		form,
		setForm,
		error: formError ?? serverError,
		canSubmit: !formError && !saving,
		saving,
		submit,
	};
};

/**
 * Keeps the open section at the bottom of the scrolled body in sight: in a short panel it opens out of sight, and its
 * message field, loaded on the client, appears only after the section has opened.
 */
const useSectionInSight = (open: boolean) => {
	const body = useRef<HTMLDivElement>(null);
	const section = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const scroller = body.current;
		if (!open || !scroller || !section.current) return;
		const toEnd = () => {
			scroller.scrollTop = scroller.scrollHeight;
		};
		const observer = new ResizeObserver(toEnd);
		observer.observe(section.current);
		return () => observer.disconnect();
	}, [open]);
	return { body, section };
};

type MergeRequestFooterProps = { mergeRequest: MergeRequest; pathnames: string[]; status: MergeRequestStatus };

/**
 * A request that turns into a draft while the form is open: the checkbox goes off, and nothing would close the form.
 * Only the change closes it: the author of a draft still opens the form of its plan from «Изменить».
 */
const useCloseWhenTurnedOff = (disabledReason: string | null, close: () => void) => {
	const previous = useRef(disabledReason);
	useEffect(() => {
		if (disabledReason && !previous.current) close();
		previous.current = disabledReason;
	}, [disabledReason, close]);
};

// The panel stays mounted across a checkout: a form left open belongs to the request it was opened for.
export const MergeRequestFooter = (props: MergeRequestFooterProps) => (
	<RequestFooter key={props.mergeRequest.sourceBranchRef} {...props} />
);

const RequestFooter = ({ mergeRequest, pathnames, status }: MergeRequestFooterProps) => {
	const { schedule, mainBranch, serverTimeZone, publishedWithLocalChanges, planConflict } = useMergeRequestStore(
		(state) => ({
			schedule: state.schedule,
			mainBranch: state.mainBranch,
			serverTimeZone: state.serverTimeZone,
			publishedWithLocalChanges: state.publishedWithLocalChanges,
			planConflict: state.planConflict,
		}),
	);
	const client = useScheduleClient();
	const timeZone = serverTimeZone ?? undefined;
	const editor = useScheduleEditor(mergeRequest, client);
	const isAuthor = isSameEmail(mergeRequest.creator.email, PageDataContextService.value?.user?.info?.mail);
	const waiting = isWaiting(schedule);
	const { body, section } = useSectionInSight(!!editor.mode);
	const canSchedule = mainBranch === mergeRequest.targetBranchRef && !(waiting && !editor.mode);
	const disabledReason =
		status === "draft"
			? t("git.merge-requests.schedule.toggle-draft")
			: !isAuthor
				? t("git.merge-requests.schedule.errors.not-author")
				: null;
	useCloseWhenTurnedOff(disabledReason, editor.close);

	// The window may show a plan the server has already published: what the buttons act on is read again first.
	const freshWaiting = async () => {
		await mergeRequestStore.getState().refresh();
		const { schedule } = mergeRequestStore.getState();
		return isWaiting(schedule) ? schedule : null;
	};
	const cancel = async () => {
		if (!client || !(await freshWaiting())) return;
		await cancelSchedule(client, mergeRequest);
		void mergeRequestStore.getState().refresh();
	};
	const edit = async () => {
		const fresh = await freshWaiting();
		if (fresh) editor.open(formOf(fresh));
	};

	return (
		// The open schedule section is taller than a short panel: what is above the buttons scrolls, the buttons stay.
		<div className="flex min-h-0 flex-col gap-4">
			<div className="min-h-0 space-y-4 overflow-y-auto" data-qa="merge-request-footer-body" ref={body}>
				<MergeRequestApprovers approvers={mergeRequest.approvers} pathnames={pathnames} />
				{schedule?.status === "failed" && !editor.mode && <ScheduleFailedAlert schedule={schedule} />}
				<ScheduleConflictAlert planned={waiting} />
				{publishedWithLocalChanges && (
					<Description className="mx-2" data-qa="schedule-published-with-changes" size="sm">
						{t("git.merge-requests.schedule.published-with-local-changes")}
					</Description>
				)}
				{canSchedule && (
					<ScheduleCheckbox
						checked={!!editor.mode}
						disabledReason={editor.mode ? null : disabledReason}
						onCheckedChange={(checked) => (checked ? editor.open() : editor.close())}
					/>
				)}
				{editor.mode && (
					<div ref={section}>
						<ScheduleSection
							error={editor.error}
							now={new Date()}
							onChange={editor.setForm}
							serverTimeZone={timeZone}
							value={editor.form}
						/>
					</div>
				)}
			</div>
			{waiting && !editor.mode ? (
				<ScheduledLine
					branch={mergeRequest.sourceBranchRef}
					canManage={isAuthor && schedule.status === "scheduled"}
					onCancel={cancel}
					onEdit={() => void edit()}
					schedule={schedule}
					serverTimeZone={timeZone}
				/>
			) : (
				<div className="shrink-0 px-2">
					{editor.mode ? (
						<ScheduleSubmit
							disabled={!editor.canSubmit}
							editing={editor.mode === "edit"}
							onSubmit={() => void editor.submit()}
							saving={editor.saving}
						/>
					) : (
						<MergeButton hasConflicts={!!planConflict} mergeRequest={mergeRequest} status={status} />
					)}
				</div>
			)}
		</div>
	);
};
