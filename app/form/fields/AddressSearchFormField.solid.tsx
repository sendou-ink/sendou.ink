// twin-of: AddressSearchFormField.tsx@92c4584e298d
import type { JSX } from "@solidjs/web";
import { createSignal, Show, untrack } from "solid-js";
import {
	AddressSearch,
	type AddressSearchResult,
} from "~/components/elements/AddressSearch";
import { SendouButton } from "~/components/elements/Button";
import { useCountryOptions } from "~/hooks/useCountryOptions";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { parseCoordinates } from "~/utils/coordinates";
import type {
	AddressFieldValue,
	AddressSearchFieldOptions,
	FormFieldProps,
} from "../types";
import { ariaAttributes } from "../utils";
import {
	FormFieldMessages,
	SearchFormFieldWrapper,
	useTranslatedTexts,
} from "./FormFieldWrapper";
import { InputFormField } from "./InputFormField";
import { SelectFormField } from "./SelectFormField";

type AddressSearchFormFieldProps = FormFieldProps<"address-search"> &
	AddressSearchFieldOptions & {
		value: AddressFieldValue | null;
		onChange: (value: AddressFieldValue | null) => void;
		disabled?: boolean;
	};

const INITIAL_ADDRESS_ID = -1;
const ADDRESS_MAX_LENGTH = 300;
const CITY_MAX_LENGTH = 100;

interface ManualAddress {
	address: string;
	city: string;
	countryCode: string | null;
	coordinates: string;
}

export function AddressSearchFormField(props: AddressSearchFormFieldProps) {
	const { t } = useTranslation(["common"]);
	const { translatedLabel } = useTranslatedTexts({ label: () => props.label });
	const [isManual, setIsManual] = createSignal(false);
	// the stored value lacks a result's extras, the search only needs it to render the selection;
	// a one-time snapshot like React's state initializer, a picked address must not replace it
	const [initialAddress, setInitialAddress] = createSignal(
		untrack(() => valueToSearchResult(props.value)),
	);

	const switchToSearch = () => {
		setInitialAddress(valueToSearchResult(props.value));
		setIsManual(false);
	};

	const aria = () =>
		ariaAttributes({
			name: props.name,
			error: props.error,
			bottomText: props.bottomText,
		});

	const entryModeFooter = () => (
		<>
			<FormFieldMessages
				name={props.name}
				error={props.error}
				bottomText={props.bottomText}
			/>
			<SendouButton
				variant="minimal"
				size="miniscule"
				class="self-start"
				onClick={() => {
					if (isManual()) {
						switchToSearch();
					} else {
						setIsManual(true);
					}
				}}
				isDisabled={props.disabled}
				testId="address-entry-mode-button"
			>
				{isManual()
					? t("common:forms.addressSearch.searchInstead")
					: t("common:forms.addressSearch.enterManually")}
			</SendouButton>
		</>
	);

	return (
		<Show
			when={isManual()}
			fallback={
				<SearchFormFieldWrapper>
					<AddressSearch
						initialAddress={initialAddress()}
						tournamentId={props.tournamentId}
						onChange={(address) => {
							props.onChange(address ? searchResultToValue(address) : null);
							props.onAddressSelected?.(address);
						}}
						onBlur={() => props.onBlur?.()}
						label={translatedLabel()}
						isRequired={props.required}
						isDisabled={props.disabled}
						aria-invalid={aria()["aria-invalid"]}
						aria-describedby={aria()["aria-describedby"]}
						aria-errormessage={aria()["aria-errormessage"]}
					/>
					{entryModeFooter()}
				</SearchFormFieldWrapper>
			}
		>
			<ManualAddressFields
				name={props.name}
				error={props.error}
				bottomText={props.bottomText}
				label={translatedLabel()}
				required={props.required}
				disabled={props.disabled}
				value={props.value}
				onChange={props.onChange}
				onBlur={() => props.onBlur?.()}
				footer={entryModeFooter()}
			/>
		</Show>
	);
}

function ManualAddressFields(props: {
	name: string;
	/** Error of the address as a whole, rendered in `footer`. */
	error?: string;
	bottomText?: string;
	label?: string;
	required?: boolean;
	disabled?: boolean;
	value: AddressFieldValue | null;
	onChange: (value: AddressFieldValue | null) => void;
	onBlur: () => void;
	/** Rendered right under the last field, e.g. the field's messages. */
	footer: JSX.Element;
}) {
	const { t } = useTranslation(["common"]);
	const countryOptions = useCountryOptions();
	// a one-time snapshot like React's state initializer, the typed fields are the source of truth
	const [manualAddress, setManualAddress] = createSignal<ManualAddress>(
		untrack(() => valueToManualAddress(props.value)),
	);

	const update = (changes: Partial<ManualAddress>) => {
		const updated = { ...manualAddress(), ...changes };
		setManualAddress(updated);
		props.onChange(manualAddressToValue(updated));
	};

	const addressInfo = () => t("common:forms.addressSearch.manual.addressInfo");
	const addressAria = () =>
		withFieldMessages(
			ariaAttributes({
				name: `${props.name}.address`,
				bottomText: addressInfo(),
				required: props.required ?? false,
			}),
			ariaAttributes({
				name: props.name,
				error: props.error,
				bottomText: props.bottomText,
			}),
		);

	const hasInvalidCoordinates = () =>
		manualAddress().coordinates.trim() !== "" &&
		!parseCoordinates(manualAddress().coordinates);

	return (
		<div class="stack md-plus">
			<InputFormField
				name={`${props.name}.address`}
				label={props.label}
				bottomText={addressInfo()}
				required={props.required ?? false}
				maxLength={ADDRESS_MAX_LENGTH}
				aria={addressAria()}
				disabled={props.disabled}
				value={manualAddress().address}
				onChange={(address) => update({ address })}
				onBlur={props.onBlur}
			/>
			<InputFormField
				name={`${props.name}.city`}
				label={t("common:forms.addressSearch.manual.city")}
				required={false}
				maxLength={CITY_MAX_LENGTH}
				disabled={props.disabled}
				value={manualAddress().city}
				onChange={(city) => update({ city })}
				onBlur={props.onBlur}
			/>
			<SelectFormField
				name={`${props.name}.countryCode`}
				label={t("common:forms.addressSearch.manual.country")}
				items={countryOptions()}
				clearable={false}
				searchable
				disabled={props.disabled}
				value={manualAddress().countryCode}
				onChange={(countryCode) => update({ countryCode })}
				onBlur={props.onBlur}
			/>
			<div class="stack xs">
				<InputFormField
					name={`${props.name}.coordinates`}
					label={t("common:forms.addressSearch.manual.coordinates")}
					bottomText={t("common:forms.addressSearch.manual.coordinatesInfo")}
					error={
						hasInvalidCoordinates()
							? t("common:forms.addressSearch.manual.coordinatesInvalid")
							: undefined
					}
					placeholder="30.2636, -97.7397"
					required={props.required ?? false}
					maxLength={100}
					disabled={props.disabled}
					value={manualAddress().coordinates}
					onChange={(coordinates) => update({ coordinates })}
					onBlur={props.onBlur}
				/>
				{props.footer}
			</div>
		</div>
	);
}

/** Points an input of a composite field at the field's own error and help text too. */
function withFieldMessages(
	inputAria: ReturnType<typeof ariaAttributes>,
	fieldAria: ReturnType<typeof ariaAttributes>,
): ReturnType<typeof ariaAttributes> {
	const describedBy = [
		fieldAria["aria-describedby"],
		inputAria["aria-describedby"],
	]
		.filter((ids) => ids !== undefined)
		.join(" ");

	return {
		...inputAria,
		"aria-invalid": inputAria["aria-invalid"] ?? fieldAria["aria-invalid"],
		"aria-errormessage":
			inputAria["aria-errormessage"] ?? fieldAria["aria-errormessage"],
		"aria-describedby": describedBy !== "" ? describedBy : undefined,
	};
}

function valueToSearchResult(
	value: AddressFieldValue | null,
): AddressSearchResult | undefined {
	if (!value) return;

	return {
		...value,
		id: INITIAL_ADDRESS_ID,
		name: value.address,
		placeName: null,
		timezone: null,
	};
}

function searchResultToValue(address: AddressSearchResult): AddressFieldValue {
	return {
		address: address.address,
		city: address.city,
		countryCode: address.countryCode,
		latitude: address.latitude,
		longitude: address.longitude,
	};
}

function valueToManualAddress(value: AddressFieldValue | null): ManualAddress {
	return {
		address: value?.address ?? "",
		city: value?.city ?? "",
		countryCode: value?.countryCode ?? null,
		coordinates: value ? `${value.latitude}, ${value.longitude}` : "",
	};
}

function manualAddressToValue(
	manualAddress: ManualAddress,
): AddressFieldValue | null {
	const address = manualAddress.address.trim();
	const coordinates = parseCoordinates(manualAddress.coordinates);
	if (!address || !manualAddress.countryCode || !coordinates) return null;

	return {
		address,
		city: manualAddress.city.trim() || null,
		countryCode: manualAddress.countryCode,
		...coordinates,
	};
}
