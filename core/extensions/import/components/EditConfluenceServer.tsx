import { useSetFooterButton } from "@core-ui/hooks/useFooterPortal";
import ConfluenceServerError from "@ext/confluence/core/server/logic/ConfluenceServerError";
import type ConfluenceServerSourceData from "@ext/confluence/core/server/model/ConfluenceServerSourceData.schema";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import validateConfluenceServerSource from "@ext/import/logic/validateConfluenceServerSource";
import t from "@ext/localization/locale/translate";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@ui-kit/Button";
import { Form, FormField, FormStack } from "@ui-kit/Form";
import { Input, SecretInput } from "@ui-kit/Input";
import { type BaseSyntheticEvent, useCallback, useLayoutEffect } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

interface EditConfluenceServerProps {
	data?: Partial<ConfluenceServerSourceData>;
	onSubmit: (data: ConfluenceServerSourceData) => void;
}

const validateToken = (token: string) => Array.from(token).every((char) => char.charCodeAt(0) <= 0xff);

const getFormSchema = () =>
	z.object({
		url: z.string(),
		token: z.string().refine((val) => validateToken(val), {
			message: `${t("invalid2")} ${t("token")}`,
		}),
	});

const EditConfluenceServer = ({ onSubmit, data }: EditConfluenceServerProps) => {
	const { setPrimaryButton } = useSetFooterButton();

	const form = useForm({
		resolver: zodResolver(getFormSchema()),
		defaultValues: {
			url: data?.domain,
			token: data?.token,
		},
		mode: "onChange",
	});

	const { handleSubmit, clearErrors, setError } = form;
	const formSubmit = useCallback(
		(e: BaseSyntheticEvent) => {
			void handleSubmit(async (data) => {
				clearErrors();
				let source: ConfluenceServerSourceData;
				try {
					source = await validateConfluenceServerSource({ url: data.url, token: data.token });
				} catch (error) {
					if (error instanceof ConfluenceServerError) {
						setError(error.field, { type: "server", message: error.message });
					} else {
						ErrorConfirmService.notify(
							new DefaultError(null, error, { errorCode: ErrorCode.CommandFailed }),
						);
					}
					return;
				}
				onSubmit(source);
			})(e);
		},
		[handleSubmit, clearErrors, setError, onSubmit],
	);

	useLayoutEffect(() => {
		const primaryButton = (
			<Button onClick={formSubmit} type="submit">
				{t("add")}
			</Button>
		);

		setPrimaryButton(primaryButton);

		return () => {
			setPrimaryButton(null);
		};
	}, [formSubmit, setPrimaryButton]);

	return (
		<Form asChild {...form}>
			<form className="contents ui-kit" onSubmit={formSubmit}>
				<FormStack>
					<FormField
						control={({ field }) => (
							<Input
								{...field}
								placeholder={t("forms.confluence-server-source-data.props.domain.placeholder")}
								readOnly={!!data?.domain}
							/>
						)}
						description={t("forms.confluence-server-source-data.props.domain.description")}
						name="url"
						title={t("forms.confluence-server-source-data.props.domain.name")}
					/>
					<FormField
						control={({ field }) => (
							<SecretInput
								{...field}
								placeholder={t("forms.confluence-server-source-data.props.token.placeholder")}
								showClearIcon
							/>
						)}
						description={
							<>
								{t("forms.confluence-server-source-data.props.token.description")}.
								<a
									href="https://confluence.atlassian.com/enterprise/using-personal-access-tokens-1026032365.html"
									rel="noreferrer"
									target="_blank"
								>
									<Button size="xs" type="button" variant="link">
										{t("more")}
									</Button>
								</a>
							</>
						}
						name="token"
						title={t("forms.confluence-server-source-data.props.token.name")}
					/>
				</FormStack>
			</form>
		</Form>
	);
};

export default EditConfluenceServer;
