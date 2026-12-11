// twin-of: MapPoolFormField.tsx@06b22d916c06
import { createMemo, createUniqueId } from "solid-js";
import { MapPoolPicker } from "~/components/MapPoolPicker";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { FormFieldProps, MapPoolFieldOptions } from "../types";
import { labelId } from "../utils";
import { FormFieldGroup, FormFieldWrapper } from "./FormFieldWrapper";

type MapPoolFormFieldProps = FormFieldProps<"map-pool"> &
	MapPoolFieldOptions & {
		value: string;
		onChange: (value: string) => void;
		disabled?: boolean;
	};

export function MapPoolFormField(props: MapPoolFormFieldProps) {
	const { t } = useTranslation(["forms"]);
	const id = createUniqueId();

	const mapPool = createMemo(() =>
		props.value ? new MapPool(props.value) : MapPool.EMPTY,
	);

	const handleChange = (newMapPool: MapPool) => {
		props.onChange(newMapPool.serialized);
		props.onBlur(newMapPool.serialized);
	};

	return (
		<FormFieldWrapper
			id={id}
			name={props.name}
			label={props.label}
			error={props.error}
			bottomText={props.bottomText}
			isGroup
		>
			<FormFieldGroup
				labelledBy={props.label ? labelId(id) : undefined}
				name={props.name}
				error={props.error}
				bottomText={props.bottomText}
			>
				<MapPoolPicker
					mapPool={mapPool()}
					onChange={handleChange}
					quickFill={props.quickFill}
					modes={props.modes}
					sendouQFilter={props.sendouQFilter}
					disabled={props.disabled}
					aria-label={props.label ? t(props.label as never) : undefined}
				/>
			</FormFieldGroup>
		</FormFieldWrapper>
	);
}
