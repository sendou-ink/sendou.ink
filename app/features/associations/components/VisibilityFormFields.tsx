import { createUniqueId, For } from "solid-js";
import type * as v from "valibot";
import { FormMessage } from "~/components/FormMessage";
import { Label } from "~/components/Label";
import { DatetimeFormField } from "~/form/fields/DatetimeFormField";
import { FormFieldWrapper } from "~/form/fields/FormFieldWrapper";
import { useFormFieldContext, useFormValue } from "~/form/SendouForm";
import { ariaAttributes } from "~/form/utils";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { localTimeZone } from "~/utils/dates";
import type { notFoundVisibilityField } from "../associations-schemas";
import styles from "./VisibilityFormFields.module.css";

/** Associations of the user the content can be limited to, as returned by `AssociationRepository.findVisibilityOptionsByUserId`. */
export interface VisibilityAssociations {
	virtual: string[];
	actual: Array<{ id: number; name: string }>;
}

const DEFAULT_NOT_FOUND_VISIBILITY = {
	at: null,
	forAssociation: "PUBLIC",
} as const;

/**
 * Picks who sees the content at first, for a form schema using `baseVisibilityField` (or
 * `baseVisibilityWithLinkOnlyField` with `isLinkOnlyAvailable`). Uses the "scrims" namespace.
 */
export function BaseVisibilityFormField(props: {
	associations: VisibilityAssociations;
	isLinkOnlyAvailable?: boolean;
	bottomText?: string;
	name: string;
	value: unknown;
	onChange: (value: unknown) => void;
	error: string | undefined;
}) {
	const { t } = useTranslation(["scrims"]);
	const { setValue } = useFormFieldContext();
	const id = createUniqueId();

	const noAssociations = () =>
		props.associations.virtual.length === 0 &&
		props.associations.actual.length === 0;

	return (
		<FormFieldWrapper
			id={id}
			name={props.name}
			label={t("scrims:forms.visibility.title")}
			error={props.error}
			bottomText={props.bottomText}
		>
			{noAssociations() && !props.isLinkOnlyAvailable ? (
				<FormMessage type="info">
					{t("scrims:forms.visibility.noneAvailable")}
				</FormMessage>
			) : (
				<AssociationSelect
					associations={props.associations}
					isLinkOnlyAvailable={props.isLinkOnlyAvailable}
					id={id}
					value={String(props.value)}
					ariaDescribedBy={
						ariaAttributes({
							name: props.name,
							error: props.error,
							bottomText: props.bottomText,
						})["aria-describedby"]
					}
					onChange={(e) => {
						const value = e.currentTarget.value;
						props.onChange(value);
						if (value === "PUBLIC" || value === "LINK_ONLY") {
							setValue("notFoundVisibility", DEFAULT_NOT_FOUND_VISIBILITY);
						}
					}}
				/>
			)}
		</FormFieldWrapper>
	);
}

/**
 * Picks who sees the content in addition from a later time on, for a form schema using `notFoundVisibilityField`.
 * Hidden while the base visibility is public.
 */
export function NotFoundVisibilityFormField(props: {
	associations: VisibilityAssociations;
}) {
	const { t } = useTranslation(["scrims", "forms"]);
	const { setValue, clientErrors, serverErrors } = useFormFieldContext();
	const baseVisibility = useFormValue("baseVisibility") as () => string;
	const notFoundVisibility = useFormValue(
		"notFoundVisibility",
	) as () => v.InferOutput<typeof notFoundVisibilityField>;

	const error = () =>
		serverErrors().notFoundVisibility ?? clientErrors().notFoundVisibility;

	const noAssociations = () =>
		props.associations.virtual.length === 0 &&
		props.associations.actual.length === 0;

	const isHidden = () =>
		noAssociations() ||
		baseVisibility() === "PUBLIC" ||
		baseVisibility() === "LINK_ONLY";

	const handleDateChange = (dateTime: Temporal.PlainDateTime | undefined) => {
		setValue("notFoundVisibility", {
			...notFoundVisibility(),
			at: dateTime?.toZonedDateTime(localTimeZone()).toInstant() ?? null,
		});
	};

	const handleAssociationChange = (
		e: Event & { currentTarget: HTMLSelectElement },
	) => {
		setValue("notFoundVisibility", {
			...notFoundVisibility(),
			forAssociation: e.currentTarget.value,
		});
	};

	const dateValue = () =>
		notFoundVisibility()
			.at?.toZonedDateTimeISO(localTimeZone())
			.toPlainDateTime();

	return (
		<>
			{isHidden() ? null : (
				<div>
					<div class="stack horizontal sm">
						<div class={styles.datePickerFullWidth}>
							<DatetimeFormField
								name="notFoundVisibility"
								label="scrims:forms.notFoundVisibility.title"
								required={false}
								error={error()}
								value={dateValue()}
								onChange={handleDateChange}
								bottomText={
									notFoundVisibility().at
										? undefined
										: "scrims:forms.notFoundVisibility.explanation"
								}
							/>
						</div>
						{notFoundVisibility().at ? (
							<div class="w-full">
								<Label for="not-found-visibility">
									{t("scrims:forms.visibility.title")}
								</Label>
								<AssociationSelect
									associations={props.associations}
									id="not-found-visibility"
									value={String(notFoundVisibility().forAssociation)}
									onChange={handleAssociationChange}
								/>
							</div>
						) : null}
					</div>
				</div>
			)}
		</>
	);
}

function AssociationSelect(props: {
	associations: VisibilityAssociations;
	isLinkOnlyAvailable?: boolean;
	id: string;
	value: string;
	ariaDescribedBy?: string;
	onChange: (e: Event & { currentTarget: HTMLSelectElement }) => void;
}) {
	const { t } = useTranslation(["scrims"]);

	return (
		<select
			id={props.id}
			class="w-full"
			aria-describedby={props.ariaDescribedBy}
			onChange={(e) => props.onChange(e)}
		>
			<option value="PUBLIC" selected={props.value === "PUBLIC"}>
				{t("scrims:forms.visibility.public")}
			</option>
			{props.isLinkOnlyAvailable ? (
				<option value="LINK_ONLY" selected={props.value === "LINK_ONLY"}>
					{t("scrims:forms.visibility.linkOnly")}
				</option>
			) : null}
			<For each={props.associations.virtual}>
				{(association) => (
					<option value={association} selected={props.value === association}>
						{association === "FRIENDS"
							? t("scrims:forms.visibility.friends")
							: association}
					</option>
				)}
			</For>
			<For
				each={props.associations.actual}
				keyed={(association) => association.id}
			>
				{(association) => (
					<option
						value={association().id}
						selected={props.value === String(association().id)}
					>
						{association().name}
					</option>
				)}
			</For>
		</select>
	);
}
