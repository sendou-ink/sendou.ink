// twin-of: SubSpecialSelectFormField.tsx@1b542327a14e
import { createMemo, createSignal } from "solid-js";
import { SendouSelect, SendouSelectItem } from "~/components/elements/Select";
import { SpecialWeaponImage, SubWeaponImage } from "~/components/Image";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type {
	SpecialWeaponId,
	SubWeaponId,
} from "~/modules/in-game-lists/types";
import {
	specialWeaponIds,
	subWeaponIds,
} from "~/modules/in-game-lists/weapon-ids";
import type { FormFieldProps } from "../types";
import { ariaAttributes } from "../utils";
import { FormFieldMessages, useTranslatedTexts } from "./FormFieldWrapper";
import styles from "./SubSpecialSelectFormField.module.css";

type SubSpecialSelectFormFieldProps = FormFieldProps<
	"sub-weapon-select" | "special-weapon-select"
> & {
	weaponType: "SUB" | "SPECIAL";
	value: SubWeaponId | SpecialWeaponId | null;
	onChange: (value: SubWeaponId | SpecialWeaponId | null) => void;
	disabled?: boolean;
};

export function SubSpecialSelectFormField(
	props: SubSpecialSelectFormFieldProps,
) {
	const { t } = useTranslation(["weapons"]);
	const { translatedLabel } = useTranslatedTexts({ label: () => props.label });
	const [hasOpened, setHasOpened] = createSignal(false);
	const aria = () =>
		ariaAttributes({
			name: props.name,
			error: props.error,
			bottomText: props.bottomText,
		});

	const optionOf = (id: number) => ({
		id,
		name:
			props.weaponType === "SUB"
				? t(`weapons:SUB_${id as SubWeaponId}`)
				: t(`weapons:SPECIAL_${id as SpecialWeaponId}`),
	});

	// a closed select shows only the selected option, so the rest are created when it first opens
	const options = createMemo((): Array<{ id: number; name: string }> => {
		if (hasOpened()) {
			const ids: readonly number[] =
				props.weaponType === "SUB" ? subWeaponIds : specialWeaponIds;
			return ids.map(optionOf);
		}

		return props.value === null ? [] : [optionOf(props.value)];
	});

	return (
		<div class={styles.root}>
			<SendouSelect
				label={translatedLabel()}
				items={options()}
				selectedKey={props.value}
				onSelectionChange={(key) => {
					const newValue = key === null ? null : (Number(key) as SubWeaponId);
					props.onChange(newValue);
					props.onBlur?.(newValue);
				}}
				onOpenChange={(isOpen) => {
					if (isOpen) setHasOpened(true);
				}}
				isRequired={props.required}
				clearable={!props.required}
				isDisabled={props.disabled}
				aria-invalid={aria()["aria-invalid"]}
				aria-describedby={aria()["aria-describedby"]}
				aria-errormessage={aria()["aria-errormessage"]}
			>
				{(option) => (
					<SendouSelectItem id={option.id} textValue={option.name}>
						<span class={styles.option}>
							{props.weaponType === "SUB" ? (
								<SubWeaponImage
									subWeaponId={option.id as SubWeaponId}
									size={24}
									alt=""
								/>
							) : (
								<SpecialWeaponImage
									specialWeaponId={option.id as SpecialWeaponId}
									size={24}
									alt=""
								/>
							)}
							{option.name}
						</span>
					</SendouSelectItem>
				)}
			</SendouSelect>
			<FormFieldMessages
				name={props.name}
				error={props.error}
				bottomText={props.bottomText}
			/>
		</div>
	);
}
