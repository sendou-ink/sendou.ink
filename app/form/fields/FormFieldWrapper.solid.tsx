// twin-of: FormFieldWrapper.tsx@a577827a9941
import type { JSX } from "@solidjs/web";
import { children } from "solid-js";
import { FormMessage } from "~/components/FormMessage";
import { Label } from "~/components/Label";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	ariaAttributes,
	errorMessageId,
	infoMessageId,
	labelId,
} from "../utils";
import styles from "./FormFieldWrapper.module.css";

const FORM_ERRORS_PREFIX = "forms:errors.";

/** Translates the texts that are translation keys (`ns:key`), keeping plain texts as they are. Fields are accessors. */
export function useTranslatedTexts(texts: {
	label?: () => string | undefined;
	error?: () => string | undefined;
	bottomText?: () => string | undefined;
}) {
	const { t } = useTranslation(["forms"]);
	const translate = (text: string | undefined) => {
		if (!text?.includes(":")) return text;
		// actions return `forms:errors.*` keys only server code names: a key built from a template makes
		// the compiled client ship every one of them (`vite-i18n-plugin.ts`)
		if (text.startsWith(FORM_ERRORS_PREFIX)) {
			return t(
				`forms:errors.${text.slice(FORM_ERRORS_PREFIX.length)}` as never,
			);
		}

		return t(text as never);
	};

	return {
		translatedLabel: () => translate(texts.label?.()),
		translatedError: () => translate(texts.error?.()),
		translatedBottomText: () => translate(texts.bottomText?.()),
	};
}

export function FormFieldMessages(props: {
	name?: string;
	error?: string;
	bottomText?: string;
}) {
	const { translatedError, translatedBottomText } = useTranslatedTexts({
		error: () => props.error,
		bottomText: () => props.bottomText,
	});

	return (
		<>
			{translatedError() ? (
				<FormMessage
					type="error"
					spaced={false}
					id={props.name ? errorMessageId(props.name) : undefined}
				>
					{translatedError()}
				</FormMessage>
			) : null}
			{translatedBottomText() ? (
				<FormMessage
					type="info"
					spaced={false}
					id={props.name ? infoMessageId(props.name) : undefined}
				>
					{translatedBottomText()}
				</FormMessage>
			) : null}
		</>
	);
}

interface FormFieldWrapperProps {
	/** Id of the field's control; its label gets `labelId(id)`. */
	id: string;
	/** The field is several controls in a group named by the label via `labelId(id)`, so the label points at no single control. */
	isGroup?: boolean;
	name?: string;
	label?: string;
	/** Extra element rendered next to the label, e.g. an `<InfoPopover />` explaining the field's syntax. */
	labelPopover?: JSX.Element;
	required?: boolean;
	error?: string;
	bottomText?: string;
	valueLimits?: { current: number; max: number };
	children: JSX.Element;
}

export function FormFieldWrapper(props: FormFieldWrapperProps) {
	const { translatedLabel } = useTranslatedTexts({ label: () => props.label });
	const labelPopover = children(() => props.labelPopover);

	const labelElement = () =>
		translatedLabel() ? (
			<Label
				id={labelId(props.id)}
				for={props.isGroup ? undefined : props.id}
				required={props.required}
				valueLimits={props.valueLimits}
				spaced={false}
			>
				{translatedLabel()}
			</Label>
		) : null;

	return (
		<div class={styles.root}>
			<div class="stack xs">
				{translatedLabel() && labelPopover() ? (
					<div class="stack horizontal xs items-center">
						{labelElement()}
						{labelPopover()}
					</div>
				) : (
					labelElement()
				)}
				{props.children}
				<FormFieldMessages
					name={props.name}
					error={props.error}
					bottomText={props.bottomText}
				/>
			</div>
		</div>
	);
}

/** Wraps the controls of a field made of several (checkboxes, a picker, a list of items) in a group named by the field's label and described by its error and help texts. */
export function FormFieldGroup(props: {
	/** Id of the field's label, `labelId(id)` for a `FormFieldWrapper` with `isGroup`; undefined when there is no label. */
	labelledBy?: string;
	name?: string;
	error?: string;
	bottomText?: string;
	class?: string;
	children: JSX.Element;
}) {
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset would restyle the field and need the label as its legend
		<div
			role="group"
			aria-labelledby={props.labelledBy}
			aria-describedby={
				ariaAttributes({
					name: props.name,
					error: props.error,
					bottomText: props.bottomText,
				})["aria-describedby"]
			}
			class={props.class}
		>
			{props.children}
		</div>
	);
}

/** For the entity-search fields, which render their own label through the search component. */
export function SearchFormFieldWrapper(props: { children: JSX.Element }) {
	return (
		<div class={styles.searchRoot}>
			<div class="stack xs">{props.children}</div>
		</div>
	);
}
