import { AdminHeaderProvider } from "@ext/enterprise/components/admin/contexts/AdminHeaderContext";
import { AdminHeaderOutlet } from "@ext/enterprise/components/admin/modal/AdminHeaderOutlet";
import { getQuizFixture, type QuizFixtureId } from "@sb/quizAnalyticsFixtures";
import { WithQuizAttempts } from "@sb/quizAttempts";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { toFormData } from "../../analytics/formData";
import type { FormData } from "../../analytics/types";
import { useDashboardScope } from "../useDashboardScope";
import { TestDashboard } from "./TestDashboard";

const fromFixture = (id: QuizFixtureId) => {
	const fixture = getQuizFixture(id);
	return { data: toFormData(fixture.articleId, fixture.dto), title: fixture.title, fixture: id };
};

interface HarnessProps {
	fixture: QuizFixtureId;
	data: FormData;
	title: string;
	isLoading?: boolean;
	version?: string | null;
}

const Harness = ({ fixture, data, title, isLoading = false, version = null }: HarnessProps) => {
	const scope = useDashboardScope(version);
	return (
		<WithQuizAttempts fixture={fixture}>
			<TestDashboard
				data={data}
				hasError={false}
				isLoading={isLoading}
				onBack={() => {}}
				onRetry={() => {}}
				scope={scope}
				title={title}
			/>
		</WithQuizAttempts>
	);
};

const meta = {
	title: "core/extensions/enterprise/admin/settings/quiz/dashboard/test/TestDashboard",
	component: Harness,
	parameters: { layout: "fullscreen" },
	decorators: [
		(Story) => (
			<AdminHeaderProvider>
				<div className="flex h-screen flex-col gap-4 p-6">
					<AdminHeaderOutlet />
					<div className="min-h-0 flex-1">
						<Story />
					</div>
				</div>
			</AdminHeaderProvider>
		),
	],
} satisfies Meta<typeof Harness>;

export default meta;
type Story = StoryObj<typeof meta>;

const ib = fromFixture("ib");

const kpiValue = (canvasElement: HTMLElement, label: RegExp) => {
	const value = within(canvasElement).getByText(label).nextElementSibling?.textContent ?? "";
	return Number.parseInt(value, 10);
};

const ATTEMPTS = /^(Попыток|Attempts)$/;
const PASS_RATE = /^(Сдали|Passed)$/;

export const Ib: Story = { args: ib };

export const PortalTest: Story = { args: fromFixture("portal-test") };

export const FewAnswers: Story = {
	args: { ...ib, data: { ...ib.data, answers: ib.data.answers.slice(0, 12) } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText(/Мало данных: замечания|Not enough data: remarks/)).toBeInTheDocument();
		await expect(canvas.queryByText(/Слишком сложный|Too hard|Слишком лёгкий|Too easy/)).toBeNull();
	},
};

export const EmptyPeriod: Story = { args: { ...ib, data: { ...ib.data, answers: [] } } };

export const Refreshing: Story = { args: { ...ib, isLoading: true } };

export const AttemptModeChangesKpis: Story = {
	args: ib,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const body = within(canvasElement.ownerDocument.body);
		const before = kpiValue(canvasElement, ATTEMPTS);
		await userEvent.click(await canvas.findByRole("combobox", { name: /Последняя|Last/ }));
		await userEvent.click(await body.findByRole("option", { name: /Все попытки|All attempts/ }));
		await waitFor(() => expect(kpiValue(canvasElement, ATTEMPTS)).toBeGreaterThan(before));
	},
};

export const ThresholdShowsRecalcBanner: Story = {
	args: ib,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const body = within(canvasElement.ownerDocument.body);
		const before = kpiValue(canvasElement, PASS_RATE);
		await userEvent.click(await canvas.findByRole("combobox", { name: /верных|correct/ }));
		await userEvent.click(await body.findByRole("option", { name: /^(1 верных|1 correct)$/ }));
		await expect(await canvas.findByText(/Пересчёт только в отчёте|Recalculated in the report only/)).toBeVisible();
		await waitFor(() => expect(kpiValue(canvasElement, PASS_RATE)).toBeGreaterThan(before));
		await userEvent.click(canvas.getByRole("button", { name: /Сбросить|Reset/ }));
		await waitFor(() => expect(kpiValue(canvasElement, PASS_RATE)).toBe(before));
	},
};

export const WhatIfOnLostLaptop: Story = {
	args: ib,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const body = within(canvasElement.ownerDocument.body);
		const before = kpiValue(canvasElement, PASS_RATE);
		await userEvent.click(await canvas.findByRole("button", { name: /Вы потеряли рабочий ноутбук/ }));
		await userEvent.click(await body.findByRole("radio", { name: /Сразу сообщить в службу ИБ/ }));
		await userEvent.click(
			await body.findByRole("button", { name: /Посчитать с этим ответом|Recalculate with this answer/ }),
		);
		await expect(await canvas.findByText(/Пересчёт только в отчёте|Recalculated in the report only/)).toBeVisible();
		await waitFor(() => expect(kpiValue(canvasElement, PASS_RATE)).toBeGreaterThan(before));
	},
};

export const HistogramColumnSetsAttemptsFilter: Story = {
	args: ib,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const columns = await canvas.findAllByRole("button", { pressed: false, name: /верных: [1-9]|correct: [1-9]/ });
		await userEvent.click(columns[0]);
		await expect(columns[0]).toHaveAttribute("aria-pressed", "true");
		await expect(await canvas.findByText(/^(Верных|Correct): \d+$/)).toBeInTheDocument();
	},
};

const timedVersions = ib.data.versions.map((version, index) => ({
	...version,
	settings: { ...version.settings, timeLimit: index === 0 ? 5 : undefined },
}));
export const TimedOlderVersion: Story = {
	args: {
		...ib,
		data: {
			...ib.data,
			versions: timedVersions,
			latest: timedVersions[timedVersions.length - 1],
			answers: ib.data.answers.map((answer, index) => ({
				...answer,
				startedAt: index % 3 ? new Date(answer.createdAt.getTime() - ((index % 5) + 1) * 60_000) : null,
				timedOut: index % 4 === 0,
			})),
		},
	},
};
