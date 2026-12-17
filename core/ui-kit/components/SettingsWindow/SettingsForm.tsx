import { Form, FormFooter } from "@ui-kit/Form";
import type { ComponentProps, FormEventHandler, ReactNode, Ref } from "react";

type FooterProps = Pick<ComponentProps<typeof FormFooter>, "primaryButton" | "secondaryButton" | "leftContent">;

export interface SettingsFormProps extends FooterProps {
	form: Omit<ComponentProps<typeof Form>, "children" | "asChild">;
	onSubmit: FormEventHandler<HTMLFormElement>;
	formRef?: Ref<HTMLFormElement>;
	children: ReactNode;
}

/** The fixed bar under a section that keeps Save in view. */
export const SettingsFooter = ({ primaryButton, secondaryButton, leftContent }: FooterProps) => (
	<FormFooter
		className="flex-shrink-0 border-t border-secondary-border !px-3 !py-2.5"
		leftContent={leftContent}
		primaryButton={primaryButton}
		secondaryButton={secondaryButton}
	/>
);

/** The right side of a settings window: the section, and under it the bar with Save. */
export const SettingsForm = ({
	form,
	onSubmit,
	formRef,
	primaryButton,
	secondaryButton,
	leftContent,
	children,
}: SettingsFormProps) => (
	<Form asChild {...form}>
		<form className="flex h-full min-h-0 flex-col" onSubmit={onSubmit} ref={formRef}>
			<div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
			<SettingsFooter leftContent={leftContent} primaryButton={primaryButton} secondaryButton={secondaryButton} />
		</form>
	</Form>
);
