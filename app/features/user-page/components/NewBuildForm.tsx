import { createUniqueId } from "solid-js";
import { AbilitiesSelector } from "~/components/AbilitiesSelector";
import { GearSelect } from "~/components/GearSelect";
import type { CustomFieldRenderProps } from "~/form/FormField";
import {
	FormFieldGroup,
	FormFieldWrapper,
} from "~/form/fields/FormFieldWrapper";
import { SendouForm, useFormFieldContext } from "~/form/SendouForm";
import { ariaAttributes, labelId } from "~/form/utils";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { rankedModesShort } from "~/modules/in-game-lists/modes";
import type {
	BuildAbilitiesTupleWithUnknown,
	GearType,
} from "~/modules/in-game-lists/types";
import * as mutations from "../api/user-build-mutations";
import { newBuildSchema } from "../user-page-schemas";

interface NewBuildFormProps {
	defaultValues?: Parameters<typeof SendouForm>[0]["defaultValues"];
	gearIdToAbilities: Record<string, BuildAbilitiesTupleWithUnknown[number]>;
	isEditing?: boolean;
}

export function NewBuildForm(props: NewBuildFormProps) {
	const { t } = useTranslation(["builds"]);

	return (
		<SendouForm
			schema={newBuildSchema}
			mutation={mutations.saveBuild}
			defaultValues={
				props.defaultValues ?? {
					modes: [...rankedModesShort],
				}
			}
			title={t(
				props.isEditing ? "builds:forms.title.edit" : "builds:forms.title.new",
			)}
		>
			{({ FormField }) => (
				<>
					<FormField name="weapons" />
					<FormField name="head">
						{(fieldProps: CustomFieldRenderProps) => (
							<GearFormField
								type="HEAD"
								gearIdToAbilities={props.gearIdToAbilities}
								{...fieldProps}
							/>
						)}
					</FormField>
					<FormField name="clothes">
						{(fieldProps: CustomFieldRenderProps) => (
							<GearFormField
								type="CLOTHES"
								gearIdToAbilities={props.gearIdToAbilities}
								{...fieldProps}
							/>
						)}
					</FormField>
					<FormField name="shoes">
						{(fieldProps: CustomFieldRenderProps) => (
							<GearFormField
								type="SHOES"
								gearIdToAbilities={props.gearIdToAbilities}
								{...fieldProps}
							/>
						)}
					</FormField>
					<FormField name="abilities">
						{(fieldProps: CustomFieldRenderProps) => (
							<AbilitiesFormField {...fieldProps} />
						)}
					</FormField>
					<FormField name="title" />
					<FormField name="description" />
					<FormField name="modes" />
					<FormField name="isPrivate" />
				</>
			)}
		</SendouForm>
	);
}

function GearFormField(props: {
	type: GearType;
	name: string;
	value: unknown;
	onChange: (value: unknown) => void;
	error: string | undefined;
	gearIdToAbilities: Record<string, BuildAbilitiesTupleWithUnknown[number]>;
}) {
	const { t } = useTranslation(["builds"]);
	const { values, setValue } = useFormFieldContext();
	const id = createUniqueId();

	const handleChange = (gearId: number | null) => {
		props.onChange(gearId);

		if (!gearId) return;

		const abilitiesFromExistingGear =
			props.gearIdToAbilities[`${props.type}_${gearId}`];
		if (!abilitiesFromExistingGear) return;

		const abilities = values().abilities as BuildAbilitiesTupleWithUnknown;
		const gearIndex =
			props.type === "HEAD" ? 0 : props.type === "CLOTHES" ? 1 : 2;
		const currentAbilities = abilities[gearIndex];

		if (!currentAbilities.every((a) => a === "UNKNOWN")) return;

		const newAbilities = structuredClone(abilities);
		newAbilities[gearIndex] = abilitiesFromExistingGear;
		setValue("abilities", newAbilities);
	};

	return (
		<FormFieldWrapper
			id={id}
			name={props.name}
			label={t(`builds:forms.gear.${props.type}`)}
			error={props.error}
		>
			<GearSelect
				id={id}
				aria-labelledby={labelId(id)}
				{...ariaAttributes({ name: props.name, error: props.error })}
				type={props.type}
				value={props.value as number | null}
				clearable
				onChange={handleChange}
			/>
		</FormFieldWrapper>
	);
}

function AbilitiesFormField(props: {
	name: string;
	value: unknown;
	onChange: (value: unknown) => void;
	error: string | undefined;
}) {
	const { t } = useTranslation(["builds"]);
	const id = () => `${props.name}-abilities`;

	return (
		<FormFieldWrapper
			id={id()}
			name={props.name}
			label={t("builds:forms.abilities")}
			error={props.error}
			isGroup
		>
			<FormFieldGroup
				labelledBy={labelId(id())}
				name={props.name}
				error={props.error}
			>
				<AbilitiesSelector
					selectedAbilities={props.value as BuildAbilitiesTupleWithUnknown}
					onChange={props.onChange}
				/>
			</FormFieldGroup>
		</FormFieldWrapper>
	);
}
