// twin-of: FormField.tsx@7744ee0c0b99
import type { JSX } from "@solidjs/web";
import { createMemo, Loading, lazy, Match, Switch, untrack } from "solid-js";
import type * as v from "valibot";
import type {
	MainWeaponId,
	SpecialWeaponId,
	StageId,
	SubWeaponId,
} from "~/modules/in-game-lists/types";
import {
	dayMonthYearToLocalDate,
	localDateToDayMonthYear,
} from "~/utils/dates";
import type { AnySyncSchema, DayMonthYear } from "~/utils/schema";
import { formRegistry } from "./fields";
import { AddressSearchFormField } from "./fields/AddressSearchFormField";
import { ArrayFormField } from "./fields/ArrayFormField";
import { BadgesFormField } from "./fields/BadgesFormField";
import { DatetimeFormField } from "./fields/DatetimeFormField";
import { DualSelectFormField } from "./fields/DualSelectFormField";
import { FieldsetFormField } from "./fields/FieldsetFormField";
import { ImageFormField } from "./fields/ImageFormField";
import { InGameNameFormField } from "./fields/InGameNameFormField";
import { InputFormField } from "./fields/InputFormField";
import {
	CheckboxGroupFormField,
	RadioGroupFormField,
} from "./fields/InputGroupFormField";
import { MapPoolFormField } from "./fields/MapPoolFormField";
import { SelectFormField } from "./fields/SelectFormField";
import { StageSelectFormField } from "./fields/StageSelectFormField";
import { SubSpecialSelectFormField } from "./fields/SubSpecialSelectFormField";
import { SwitchFormField } from "./fields/SwitchFormField";
import { TeamSearchFormField } from "./fields/TeamSearchFormField";
import { TextareaFormField } from "./fields/TextareaFormField";
import { TimeRangeFormField } from "./fields/TimeRangeFormField";
import { TournamentSearchFormField } from "./fields/TournamentSearchFormField";
import { UserSearchFormField } from "./fields/UserSearchFormField";
import {
	WeaponPoolFormField,
	type WeaponPoolItem,
} from "./fields/WeaponPoolFormField";
import { WeaponSelectFormField } from "./fields/WeaponSelectFormField";
import type { ImageFieldValue } from "./image-field";
import { useOptionalFormFieldContext } from "./SendouForm";
import type {
	AddressFieldValue,
	AddressSearchFieldOptions,
	ArrayItemRenderContext,
	BadgeOption,
	CustomFieldRenderProps,
	FieldWithOptionalOptions,
	FieldWithOptions,
	FormFieldItemsWithImage,
	FormField as FormFieldType,
	MapPoolFieldOptions,
	SelectOption,
	TeamSearchFieldOptions,
	TournamentSearchFieldOptions,
	TrophyOption,
	UserSearchFieldOptions,
} from "./types";
import {
	fieldsetDefaults,
	getNestedSchema,
	getNestedValue,
	validateField,
} from "./utils";

// keeps the trophies field's WebGL renderer out of every form-rendering page's eager bundle
const TrophiesFormField = lazy(() =>
	import("./fields/TrophiesFormField").then((module) => ({
		default: module.TrophiesFormField,
	})),
);

export type { CustomFieldRenderProps };

const EMPTY_ITEM_VALUES: Record<string, unknown> = {};

/** Non-generic render props of a custom field, see {@link CustomFieldRenderProps}. */
type FormFieldChildrenProps = {
	name: string;
	error: string | undefined;
	value: unknown;
	onChange: (value: unknown) => void;
	disabled?: boolean;
};

type FieldRenderChild =
	| ((props: FormFieldChildrenProps) => JSX.Element)
	| ((props: ArrayItemRenderContext) => JSX.Element);

interface FormFieldProps {
	name: string;
	label?: string;
	/** Extra element rendered next to the label, e.g. an `<InfoPopover />` explaining the field's syntax. Only `text-field` and `switch` support it. */
	labelPopover?: JSX.Element;
	disabled?: boolean;
	/** Focuses the field on mount. Only `text-field` and `text-area` support it. */
	autoFocus?: boolean;
	/** Marks the field required when only a cross-field refine enforces it, e.g. for one variant of the form. Only fields with a `required` setting support it. */
	required?: boolean;
	maxCount?: number;
	field?: AnySyncSchema;
	children?: FieldRenderChild;
	options?: unknown;
	/** For `array` fields: hide the remove button for items where this returns false. */
	canRemoveItem?: (itemValue: unknown, index: number) => boolean;
	/** Runs after the value is stored, for side effects on other fields; to change what is stored use the schema's options. */
	onValueChange?: (newValue: unknown) => void;
}

type TypedFormFieldProps<
	TSchema extends v.ObjectEntries,
	TName extends keyof TSchema & string,
> = {
	name: TName;
	label?: string;
	/** Extra element rendered next to the label, e.g. an `<InfoPopover />`. Only `text-field` and `switch` support it. */
	labelPopover?: JSX.Element;
	disabled?: boolean;
	/** Focuses the field on mount. Only `text-field` and `text-area` support it. */
	autoFocus?: boolean;
	required?: boolean;
	maxCount?: number;
	canRemoveItem?: (itemValue: unknown, index: number) => boolean;
	onValueChange?: (newValue: unknown) => void;
	children?: FieldRenderChild;
} & (TSchema[TName] extends FieldWithOptions<infer TOptions>
	? { options: TOptions }
	: TSchema[TName] extends FieldWithOptionalOptions<infer TOptions>
		? { options?: TOptions }
		: { options?: never });

type NestedPath = `${string}.${string}` | `${string}[${string}`;

/** FormField props with a free-form name, for nested paths like `${itemName}.field` */
type FlexibleFormFieldProps = {
	name: NestedPath;
	label?: string;
	disabled?: boolean;
	/** Focuses the field on mount. Only `text-field` and `text-area` support it. */
	autoFocus?: boolean;
	maxCount?: number;
	canRemoveItem?: (itemValue: unknown, index: number) => boolean;
	onValueChange?: (newValue: unknown) => void;
	children?: FieldRenderChild;
	options?: unknown;
};

/** The `FormField` handed to a `SendouForm` render function, typed by the form's schema. */
export type TypedFormFieldComponent<TSchema extends v.ObjectEntries> = {
	<TName extends keyof TSchema & string>(
		props: TypedFormFieldProps<TSchema, TName>,
	): JSX.Element;
	(props: FlexibleFormFieldProps): JSX.Element;
};

/** Field types that render `children`. Any other type would silently discard it. */
const FIELD_TYPES_WITH_RENDER_PROP = ["custom", "array"];

/**
 * Renders the control of the schema field `name`. Reads only its own slice of the form's values and
 * errors, so an edit updates the fields it changed and nothing else.
 */
export function FormField(props: FormFieldProps) {
	const context = useOptionalFormFieldContext();
	const isDisabled = () => props.disabled ?? context?.readOnly() ?? false;

	const formField = createMemo(() =>
		resolveFormField(
			resolveFieldSchema(props.field, context?.schema, props.name),
			props.name,
			props.label,
			props.required,
		),
	);
	const type = () => formField().type;

	const isNestedPath = () =>
		props.name.includes(".") || props.name.includes("[");
	const valueIn = (values: Record<string, unknown>) =>
		isNestedPath() ? getNestedValue(values, props.name) : values[props.name];

	const storedValue = createMemo(() =>
		context ? valueIn(context.state.values()) : undefined,
	);
	const value = () => storedValue() ?? formField().initialValue;
	const latestValue = () =>
		(context ? valueIn(context.state.latest.values) : undefined) ??
		formField().initialValue;

	const clientError = createMemo(
		() => context?.state.clientErrors()[props.name],
	);
	const serverError = createMemo(
		() =>
			context?.serverErrors()[props.name as keyof typeof context.serverErrors],
	);
	const displayedError = () => serverError() ?? clientError();

	const runValidation = (val: unknown) => {
		if (!context) return;
		const validationError = validateField(context.schema, props.name, val);
		context.setClientError(props.name, validationError);
	};

	// after the first submit array appends don't revalidate (a fresh empty item shouldn't error at once),
	// so blur is where such an item's error surfaces
	const handleBlur = (blurredValue?: unknown) => {
		if (!context) return;
		if (context.hasSubmitted()) {
			context.revalidateAll(context.state.latest.values);
			return;
		}
		runValidation(blurredValue ?? latestValue());
	};

	const handleChange = (newValue: unknown) => {
		if (!context) return;
		const previousValues = context.state.latest.values;
		context.setValue(props.name, newValue);
		context.clearServerError(props.name);
		if (
			context.hasSubmitted() &&
			!isArrayAppend(previousValues, props.name, newValue)
		) {
			context.revalidateAll(context.state.latest.values);
		}
		context.onFieldChange(props.name, newValue);
		props.onValueChange?.(newValue);
	};

	// what every field gets next to its schema settings, read lazily
	const commonProps = {
		get name() {
			return props.name;
		},
		get error() {
			return displayedError();
		},
		onBlur: handleBlur,
	};

	/** The schema settings of the field, typed as the field type of the `Match` they are spread in. */
	const settingsOf = <K extends FormFieldType["type"]>(_fieldType: K) =>
		formField() as Extract<FormFieldType, { type: K }>;
	const optionsProp = <T,>(fieldType: string): T => {
		const options = props.options;
		if (!options) {
			throw new Error(
				`${fieldType} form field requires options prop (field "${props.name}")`,
			);
		}
		return options as T;
	};

	return (
		<Switch
			fallback={
				<div>
					Unsupported form field type: {(formField() as FormFieldType).type}
				</div>
			}
		>
			<Match when={assertRenderChild(props.children, type(), props.name)}>
				{null}
			</Match>
			<Match when={type() === "text-field"}>
				<InputFormField
					{...settingsOf("text-field")}
					{...commonProps}
					onChange={handleChange}
					disabled={isDisabled()}
					autoFocus={props.autoFocus}
					labelPopover={props.labelPopover}
					value={value() as string}
				/>
			</Match>
			<Match when={type() === "in-game-name"}>
				<InGameNameFormField
					{...settingsOf("in-game-name")}
					{...commonProps}
					onChange={handleChange}
					disabled={isDisabled()}
					value={value() as string}
				/>
			</Match>
			<Match when={type() === "switch"}>
				<SwitchFormField
					{...settingsOf("switch")}
					{...commonProps}
					onChange={handleChange}
					isDisabled={isDisabled()}
					labelPopover={props.labelPopover}
					checked={value() as boolean}
				/>
			</Match>
			<Match when={type() === "text-area"}>
				<TextareaFormField
					{...settingsOf("text-area")}
					{...commonProps}
					onChange={handleChange}
					disabled={isDisabled()}
					autoFocus={props.autoFocus}
					value={value() as string}
				/>
			</Match>
			<Match when={type() === "select"}>
				<SelectFormField
					{...settingsOf("select")}
					{...commonProps}
					onChange={handleChange}
					disabled={isDisabled()}
					value={value() as string | null}
				/>
			</Match>
			<Match when={type() === "select-dynamic"}>
				<SelectFormField
					{...settingsOf("select-dynamic")}
					{...commonProps}
					onChange={handleChange}
					disabled={isDisabled()}
					items={optionsProp<SelectOption[]>("Dynamic select").map((opt) => ({
						value: opt.value,
						label: opt.label,
						description: opt.description,
					}))}
					value={value() as string | null}
				/>
			</Match>
			<Match when={type() === "dual-select"}>
				<DualSelectFormField
					{...settingsOf("dual-select")}
					{...commonProps}
					onChange={handleChange}
					disabled={isDisabled()}
					value={value() as [string | null, string | null]}
				/>
			</Match>
			<Match when={type() === "radio-group"}>
				<RadioGroupFormField
					{...settingsOf("radio-group")}
					{...commonProps}
					onChange={handleChange}
					disabled={isDisabled()}
					value={value() as string}
				/>
			</Match>
			<Match when={type() === "radio-group-dynamic"}>
				<RadioGroupFormField
					{...settingsOf("radio-group-dynamic")}
					{...commonProps}
					onChange={handleChange}
					disabled={isDisabled()}
					items={optionsProp<FormFieldItemsWithImage<string>>(
						"Dynamic radio group",
					)}
					value={value() as string}
				/>
			</Match>
			<Match when={type() === "checkbox-group"}>
				<CheckboxGroupFormField
					{...settingsOf("checkbox-group")}
					{...commonProps}
					onChange={handleChange}
					disabled={isDisabled()}
					value={value() as string[]}
				/>
			</Match>
			<Match when={type() === "checkbox-group-dynamic"}>
				<CheckboxGroupFormField
					{...settingsOf("checkbox-group-dynamic")}
					{...commonProps}
					onChange={handleChange}
					disabled={isDisabled()}
					items={optionsProp<FormFieldItemsWithImage<string>>(
						"Dynamic checkbox group",
					)}
					value={value() as string[]}
				/>
			</Match>
			<Match when={type() === "datetime"}>
				<DatetimeFormField
					{...settingsOf("datetime")}
					{...commonProps}
					onChange={handleChange}
					disabled={isDisabled()}
					value={value() as Date | undefined}
				/>
			</Match>
			<Match when={type() === "date"}>
				<DatetimeFormField
					{...settingsOf("date")}
					{...commonProps}
					onChange={(date: Date | undefined) =>
						handleChange(date ? localDateToDayMonthYear(date) : undefined)
					}
					disabled={isDisabled()}
					granularity="day"
					value={
						value()
							? dayMonthYearToLocalDate(value() as DayMonthYear)
							: undefined
					}
				/>
			</Match>
			<Match when={type() === "time-range"}>
				<TimeRangeFormField
					{...settingsOf("time-range")}
					{...commonProps}
					onChange={handleChange}
					disabled={isDisabled()}
					value={value() as { start: string; end: string } | null}
				/>
			</Match>
			<Match when={type() === "weapon-pool"}>
				<WeaponPoolFormField
					{...settingsOf("weapon-pool")}
					{...commonProps}
					onChange={handleChange}
					disabled={isDisabled()}
					value={value() as WeaponPoolItem[]}
				/>
			</Match>
			<Match when={type() === "image"}>
				<ImageFormField
					{...settingsOf("image")}
					{...commonProps}
					onChange={handleChange}
					disabled={isDisabled()}
					value={value() as ImageFieldValue}
				/>
			</Match>
			<Match when={type() === "custom"}>
				<CustomField
					render={
						props.children as (props: FormFieldChildrenProps) => JSX.Element
					}
					name={props.name}
					error={displayedError()}
					value={value()}
					onChange={handleChange}
					disabled={isDisabled()}
				/>
			</Match>
			<Match when={type() === "hidden"}>{null}</Match>
			<Match when={type() === "array"}>
				<ArrayField
					arrayProps={props}
					settings={settingsOf("array")}
					value={value() as unknown[]}
					error={displayedError()}
					isDisabled={isDisabled()}
					onBlur={handleBlur}
					onChange={handleChange}
				/>
			</Match>
			<Match when={type() === "fieldset"}>
				<FieldsetFormField
					{...settingsOf("fieldset")}
					{...commonProps}
					disabled={props.disabled}
				/>
			</Match>
			<Match when={type() === "user-search"}>
				<UserSearchFormField
					{...settingsOf("user-search")}
					{...commonProps}
					onChange={handleChange}
					disabled={isDisabled()}
					value={value() as number | null}
					onUserSelected={
						(props.options as UserSearchFieldOptions | undefined)
							?.onUserSelected
					}
				/>
			</Match>
			<Match when={type() === "tournament-search"}>
				<TournamentSearchFormField
					{...settingsOf("tournament-search")}
					{...commonProps}
					onChange={handleChange}
					disabled={isDisabled()}
					value={value() as number | null}
					pastOnly={
						(props.options as TournamentSearchFieldOptions | undefined)
							?.pastOnly
					}
					onTournamentSelected={
						(props.options as TournamentSearchFieldOptions | undefined)
							?.onTournamentSelected
					}
				/>
			</Match>
			<Match when={type() === "team-search"}>
				<TeamSearchFormField
					{...settingsOf("team-search")}
					{...commonProps}
					onChange={handleChange}
					disabled={isDisabled()}
					onTeamSelected={
						(props.options as TeamSearchFieldOptions | undefined)
							?.onTeamSelected
					}
					initialTeam={
						(props.options as TeamSearchFieldOptions | undefined)?.initialTeam
					}
				/>
			</Match>
			<Match when={type() === "address-search"}>
				<AddressSearchFormField
					{...settingsOf("address-search")}
					{...commonProps}
					onChange={handleChange}
					disabled={isDisabled()}
					value={value() as AddressFieldValue | null}
					onAddressSelected={
						(props.options as AddressSearchFieldOptions | undefined)
							?.onAddressSelected
					}
					tournamentId={
						(props.options as AddressSearchFieldOptions | undefined)
							?.tournamentId
					}
				/>
			</Match>
			<Match when={type() === "badges"}>
				<BadgesFormField
					{...settingsOf("badges")}
					{...commonProps}
					onChange={handleChange}
					{...(props.maxCount !== undefined
						? { maxCount: props.maxCount }
						: {})}
					disabled={isDisabled()}
					value={value() as number[]}
					options={optionsProp<BadgeOption[]>("Badges")}
				/>
			</Match>
			<Match when={type() === "trophies"}>
				<Loading>
					<TrophiesFormField
						{...settingsOf("trophies")}
						{...commonProps}
						onChange={handleChange}
						{...(props.maxCount !== undefined
							? { maxCount: props.maxCount }
							: {})}
						value={value() as number[]}
						options={optionsProp<TrophyOption[]>("Trophies")}
					/>
				</Loading>
			</Match>
			<Match when={type() === "stage-select"}>
				<StageSelectFormField
					{...settingsOf("stage-select")}
					{...commonProps}
					onChange={handleChange}
					disabled={isDisabled()}
					value={value() as StageId | null}
				/>
			</Match>
			<Match when={type() === "map-pool"}>
				<MapPoolFormField
					{...settingsOf("map-pool")}
					{...commonProps}
					onChange={handleChange}
					{...((props.options as MapPoolFieldOptions | undefined) ?? {})}
					disabled={isDisabled()}
					value={value() as string}
				/>
			</Match>
			<Match when={type() === "weapon-select"}>
				<WeaponSelectFormField
					{...settingsOf("weapon-select")}
					{...commonProps}
					onChange={handleChange}
					disabled={isDisabled()}
					value={value() as MainWeaponId | null}
				/>
			</Match>
			<Match
				when={
					type() === "sub-weapon-select" || type() === "special-weapon-select"
				}
			>
				<SubSpecialSelectFormField
					{...(formField() as Extract<
						FormFieldType,
						{ type: "sub-weapon-select" | "special-weapon-select" }
					>)}
					{...commonProps}
					onChange={handleChange}
					weaponType={type() === "sub-weapon-select" ? "SUB" : "SPECIAL"}
					disabled={isDisabled()}
					value={value() as SubWeaponId | SpecialWeaponId | null}
				/>
			</Match>
		</Switch>
	);
}

/** Throws (in a reactive read, so it surfaces as a render error) when a render function child would be discarded. */
function assertRenderChild(
	child: FieldRenderChild | undefined,
	fieldType: string,
	name: string,
) {
	if (
		typeof child === "function" &&
		!FIELD_TYPES_WITH_RENDER_PROP.includes(fieldType)
	) {
		throw new Error(
			`Field "${name}" is of type "${fieldType}" which renders itself, so its render function child would never run. Remove the child or change the field to customField().`,
		);
	}
	if (fieldType === "custom" && !child) {
		throw new Error("Custom form field requires children render function");
	}
	return false;
}

function ArrayField(props: {
	arrayProps: FormFieldProps;
	settings: Extract<FormFieldType, { type: "array" }>;
	value: unknown[];
	error: string | undefined;
	isDisabled: boolean;
	onBlur: (latestValue?: unknown) => void;
	onChange: (value: unknown) => void;
}) {
	const context = useOptionalFormFieldContext();
	const formField = () => props.settings;
	const innerFieldMeta = () =>
		formRegistry.get(formField().field) as FormFieldType | undefined;
	const isObjectArray = () => innerFieldMeta()?.type === "fieldset";
	const itemInitialValue = () => {
		const meta = innerFieldMeta();
		return isObjectArray() && meta
			? fieldsetDefaults(meta)
			: meta?.initialValue;
	};
	const hasCustomRender = () => typeof props.arrayProps.children === "function";

	return (
		<ArrayFormField
			{...props.settings}
			name={props.arrayProps.name}
			error={props.error}
			onBlur={props.onBlur}
			onChange={props.onChange as (v: unknown[]) => void}
			disabled={props.isDisabled}
			value={props.value}
			isObjectArray={isObjectArray()}
			itemInitialValue={itemInitialValue()}
			canRemoveItem={props.arrayProps.canRemoveItem}
			renderItem={(index, itemName) =>
				hasCustomRender() && isObjectArray() ? (
					<ArrayItemCustomRender
						arrayName={props.arrayProps.name}
						index={index()}
						itemName={itemName()}
						itemValues={
							(props.value as Record<string, unknown>[])[index()] ??
							EMPTY_ITEM_VALUES
						}
						canRemove={props.value.length > (formField().min ?? 0)}
						onArrayChange={props.onChange as (v: unknown[]) => void}
						renderChildren={
							props.arrayProps.children as (
								props: ArrayItemRenderContext,
							) => JSX.Element
						}
						getArray={() =>
							context
								? ((getNestedValue(
										context.state.latest.values,
										props.arrayProps.name,
									) ?? []) as unknown[])
								: []
						}
						setValueFromPrev={context?.setValueFromPrev}
					/>
				) : (
					<FormField
						name={itemName()}
						field={formField().field}
						disabled={props.arrayProps.disabled}
					/>
				)
			}
		/>
	);
}

interface ArrayItemCustomRenderProps {
	arrayName: string;
	index: number;
	itemName: string;
	itemValues: Record<string, unknown>;
	canRemove: boolean;
	onArrayChange: (value: unknown[]) => void;
	renderChildren: (props: ArrayItemRenderContext) => JSX.Element;
	getArray: () => unknown[];
	setValueFromPrev:
		| ((name: string, updater: (prev: unknown) => unknown) => void)
		| undefined;
}

/**
 * Runs the item render function once; its context's `index`, `itemName`, `values` and `canRemove` are getters,
 * so the item updates in place. Callbacks read the array when called, never acting on stale values.
 */
function ArrayItemCustomRender(props: ArrayItemCustomRenderProps) {
	const setItemField = (fieldName: string, fieldValue: unknown) => {
		props.setValueFromPrev?.(props.arrayName, (prev) => {
			const currentArray = (prev ?? []) as Record<string, unknown>[];
			const newArray = [...currentArray];
			newArray[props.index] = {
				...currentArray[props.index],
				[fieldName]: fieldValue,
			};
			return newArray;
		});
	};

	const remove = () => {
		props.onArrayChange(props.getArray().filter((_, i) => i !== props.index));
	};

	return untrack(() =>
		props.renderChildren({
			get index() {
				return props.index;
			},
			get itemName() {
				return props.itemName;
			},
			get values() {
				return props.itemValues;
			},
			setItemField: setItemField as ArrayItemRenderContext["setItemField"],
			get canRemove() {
				return props.canRemove;
			},
			remove,
		}),
	);
}

function isArrayAppend(
	values: Record<string, unknown>,
	name: string,
	newValue: unknown,
): boolean {
	if (!Array.isArray(newValue)) return false;
	const isNestedPath = name.includes(".") || name.includes("[");
	const prevValue = isNestedPath ? getNestedValue(values, name) : values[name];
	return Array.isArray(prevValue) && newValue.length > prevValue.length;
}

/** Runs the render function once with props whose fields are getters, so the custom field updates in place. */
function CustomField(
	props: FormFieldChildrenProps & {
		render: (props: FormFieldChildrenProps) => JSX.Element;
	},
) {
	return untrack(() =>
		props.render({
			get name() {
				return props.name;
			},
			get error() {
				return props.error;
			},
			get value() {
				return props.value;
			},
			onChange: (newValue) => props.onChange(newValue),
			get disabled() {
				return props.disabled;
			},
		}),
	);
}

function resolveFieldSchema(
	field: FormFieldProps["field"],
	schema: { entries: Record<string, AnySyncSchema> } | undefined,
	name: string,
) {
	if (field) return field;
	if (!schema) {
		throw new Error(
			"FormField requires either a 'field' prop or to be used within a FormProvider",
		);
	}

	const result = name.includes(".")
		? getNestedSchema(schema as never, name)
		: schema.entries[name];

	if (!result) {
		throw new Error(
			`Field schema not found for name: ${name}. Does the schema have a corresponding key?`,
		);
	}
	return result;
}

function resolveFormField(
	fieldSchema: AnySyncSchema,
	name: string,
	label: FormFieldProps["label"],
	required: FormFieldProps["required"],
) {
	const result = formRegistry.get(fieldSchema) as FormFieldType | undefined;

	if (!result) {
		throw new Error(`Form field metadata not found for name: ${name}`);
	}

	return {
		...result,
		...(label ? { label } : {}),
		...(typeof required === "boolean" && "required" in result
			? { required }
			: {}),
	} as FormFieldType;
}
