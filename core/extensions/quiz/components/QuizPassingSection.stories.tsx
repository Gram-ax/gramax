import { setEditorStore } from "@core-ui/stores/EditorStore";
import {
	createPropsEditorFormSchema,
	type PropsEditorFormValues,
} from "@ext/item/actions/propsEditor/logic/propsEditorFormSchema";
import { QuizPassingSection } from "@ext/quiz/components/QuizPassingSection";
import type { QuizSettings } from "@ext/quiz/models/types";
import { zodResolver } from "@hookform/resolvers/zod";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { Editor } from "@tiptap/core";
import { Button } from "@ui-kit/Button";
import { Dialog } from "@ui-kit/Dialog";
import { SettingsForm } from "@ui-kit/SettingsWindow/SettingsForm";
import { useForm } from "react-hook-form";

const MOCK_QUIZ_DOC = {
	type: "doc",
	content: Array.from({ length: 5 }, (_, index) => ({
		type: "question",
		attrs: { id: `q-${index}`, type: "one" },
		content: [{ type: "questionAnswer", attrs: { answerId: `a-${index}`, correct: true } }],
	})),
};

const FORM_SCHEMA = createPropsEditorFormSchema({ current: [] }, { current: [] }, { current: new Set() });

const QuizPassingSettingsView = ({ quiz }: { quiz?: QuizSettings }) => {
	setEditorStore({ editor: { getJSON: () => MOCK_QUIZ_DOC, isDestroyed: false } as unknown as Editor });
	const form = useForm<PropsEditorFormValues>({
		resolver: zodResolver(FORM_SCHEMA),
		defaultValues: { title: "Статья", fileName: "article", quiz },
		mode: "onChange",
	});

	return (
		<Dialog open>
			<div className="mx-auto flex h-dvh max-w-2xl flex-col border-x border-secondary-border bg-primary-bg">
				<SettingsForm
					form={form}
					onSubmit={form.handleSubmit(() => {})}
					primaryButton={<Button type="submit">Сохранить</Button>}
				>
					<QuizPassingSection form={form} />
				</SettingsForm>
			</div>
		</Dialog>
	);
};

const meta: Meta<typeof QuizPassingSettingsView> = {
	title: "core/extensions/quiz/QuizPassingSection",
	component: QuizPassingSettingsView,
	parameters: { layout: "fullscreen" },
};

export default meta;
type Story = StoryObj<typeof QuizPassingSettingsView>;

export const TestWithLimits: Story = {
	args: {
		quiz: {
			mode: "test",
			showAnswers: true,
			canRetake: true,
			maxAttempts: 3,
			timeLimit: 20,
			shuffleQuestions: false,
			countOfCorrectAnswers: 3,
		},
	},
};

export const UnlimitedTest: Story = {
	args: {
		quiz: {
			mode: "test",
			showAnswers: true,
			canRetake: true,
			shuffleQuestions: false,
			countOfCorrectAnswers: 3,
		},
	},
};

export const TestDefault: Story = {
	args: {
		quiz: {
			mode: "test",
			showAnswers: true,
			canRetake: false,
			shuffleQuestions: false,
			countOfCorrectAnswers: 4,
		},
	},
};

export const SurveyWithRetake: Story = {
	args: {
		quiz: {
			mode: "survey",
			canRetake: true,
			maxAttempts: 2,
			shuffleQuestions: true,
		},
	},
};
