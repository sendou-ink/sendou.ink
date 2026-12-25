import type { JSX } from "@solidjs/web";
import {
	type Component,
	createMemo,
	dynamicComponent,
	Loading,
	lazy,
	untrack,
} from "solid-js";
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
const TrophiesFormField = lazy(() => import("./fields/TrophiesFormField"), {
	export: "TrophiesFormField",
});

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
	const serverError = createMemo(() => context?.serverErrors()[props.name]);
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
		if (context.hasSubmitted()) {
			if (!isArrayAppend(previousValues, props.name, newValue)) {
				context.revalidateAll(context.state.latest.values);
			}
		} else if (clientError()) {
			// not left for the blur: the submit button would move up from under the click as the error goes
			runValidation(newValue);
		}
		context.onFieldChange(props.name, newValue);
		props.onValueChange?.(newValue);
	};

	// what every field gets next to its schema settings, read lazily
	const commonProps: CommonFieldProps = {
		get name() {
			return props.name;
		},
		get error() {
			return displayedError();
		},
		onBlur: handleBlur,
	};

	const Control = dynamicComponent(() => {
		const { type } = formField();
		assertRenderChild(props.children, type, props.name);
		return controlOf(type);
	});

	return (
		<Control
			settings={formField()}
			fieldProps={props}
			common={commonProps}
			value={value()}
			onChange={handleChange}
			isDisabled={isDisabled()}
			isReadOnly={context?.readOnly() ?? false}
		/>
	);
}

type FieldType = FormFieldType["type"];

type CommonFieldProps = {
	name: string;
	error: string | undefined;
	onBlur: (latestValue?: unknown) => void;
};

interface FieldControlProps<T extends FieldType> {
	/** The schema settings of the field. */
	settings: Extract<FormFieldType, { type: T }>;
	/** The props `FormField` was given. */
	fieldProps: FormFieldProps;
	common: CommonFieldProps;
	value: unknown;
	onChange: (newValue: unknown) => void;
	isDisabled: boolean;
	isReadOnly: boolean;
}

/** What renders each field type. */
const FIELD_CONTROLS: {
	[T in FieldType]: Component<FieldControlProps<T>>;
} = {
	"text-field": (props) => (
		<InputFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			disabled={props.isDisabled}
			autoFocus={props.fieldProps.autoFocus}
			labelPopover={props.fieldProps.labelPopover}
			value={props.value as string}
		/>
	),
	"in-game-name": (props) => (
		<InGameNameFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			disabled={props.isDisabled}
			value={props.value as string}
		/>
	),
	switch: (props) => (
		<SwitchFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			isDisabled={props.isDisabled}
			labelPopover={props.fieldProps.labelPopover}
			checked={props.value as boolean}
		/>
	),
	"text-area": (props) => (
		<TextareaFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			disabled={props.isDisabled}
			autoFocus={props.fieldProps.autoFocus}
			value={props.value as string}
		/>
	),
	select: (props) => (
		<SelectFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			disabled={props.isDisabled}
			value={props.value as string | null}
		/>
	),
	"select-dynamic": (props) => (
		<SelectFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			disabled={props.isDisabled}
			items={requiredOptions<SelectOption[]>(
				props.fieldProps,
				"Dynamic select",
			).map((opt) => ({
				value: opt.value,
				label: opt.label,
				description: opt.description,
			}))}
			value={props.value as string | null}
		/>
	),
	"dual-select": (props) => (
		<DualSelectFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			disabled={props.isDisabled}
			value={props.value as [string | null, string | null]}
		/>
	),
	"radio-group": (props) => (
		<RadioGroupFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			disabled={props.isDisabled}
			value={props.value as string}
		/>
	),
	"radio-group-dynamic": (props) => (
		<RadioGroupFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			disabled={props.isDisabled}
			items={requiredOptions<FormFieldItemsWithImage<string>>(
				props.fieldProps,
				"Dynamic radio group",
			)}
			value={props.value as string}
		/>
	),
	"checkbox-group": (props) => (
		<CheckboxGroupFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			disabled={props.isDisabled}
			value={props.value as string[]}
		/>
	),
	"checkbox-group-dynamic": (props) => (
		<CheckboxGroupFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			disabled={props.isDisabled}
			items={requiredOptions<FormFieldItemsWithImage<string>>(
				props.fieldProps,
				"Dynamic checkbox group",
			)}
			value={props.value as string[]}
		/>
	),
	datetime: (props) => (
		<DatetimeFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			disabled={props.isDisabled}
			value={props.value as Date | undefined}
		/>
	),
	date: (props) => (
		<DatetimeFormField
			{...props.settings}
			{...props.common}
			onChange={(date: Date | undefined) =>
				props.onChange(date ? localDateToDayMonthYear(date) : undefined)
			}
			disabled={props.isDisabled}
			granularity="day"
			value={
				props.value
					? dayMonthYearToLocalDate(props.value as DayMonthYear)
					: undefined
			}
		/>
	),
	"time-range": (props) => (
		<TimeRangeFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			disabled={props.isDisabled}
			value={props.value as { start: string; end: string } | null}
		/>
	),
	"weapon-pool": (props) => (
		<WeaponPoolFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			disabled={props.isDisabled}
			value={props.value as WeaponPoolItem[]}
		/>
	),
	image: (props) => (
		<ImageFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			disabled={props.isDisabled}
			readOnly={props.isReadOnly}
			value={props.value as ImageFieldValue}
		/>
	),
	custom: (props) => (
		<CustomField
			render={
				props.fieldProps.children as (
					props: FormFieldChildrenProps,
				) => JSX.Element
			}
			name={props.fieldProps.name}
			error={props.common.error}
			value={props.value}
			onChange={props.onChange}
			disabled={props.isDisabled}
		/>
	),
	hidden: () => null,
	array: (props) => (
		<ArrayField
			arrayProps={props.fieldProps}
			settings={props.settings}
			value={props.value as unknown[]}
			error={props.common.error}
			isDisabled={props.isDisabled}
			onBlur={props.common.onBlur}
			onChange={props.onChange}
		/>
	),
	fieldset: (props) => (
		<FieldsetFormField
			{...props.settings}
			{...props.common}
			disabled={props.fieldProps.disabled}
		/>
	),
	"user-search": (props) => (
		<UserSearchFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			disabled={props.isDisabled}
			value={props.value as number | null}
			onUserSelected={
				(props.fieldProps.options as UserSearchFieldOptions | undefined)
					?.onUserSelected
			}
		/>
	),
	"tournament-search": (props) => (
		<TournamentSearchFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			disabled={props.isDisabled}
			value={props.value as number | null}
			pastOnly={
				(props.fieldProps.options as TournamentSearchFieldOptions | undefined)
					?.pastOnly
			}
			onTournamentSelected={
				(props.fieldProps.options as TournamentSearchFieldOptions | undefined)
					?.onTournamentSelected
			}
		/>
	),
	"team-search": (props) => (
		<TeamSearchFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			disabled={props.isDisabled}
			onTeamSelected={
				(props.fieldProps.options as TeamSearchFieldOptions | undefined)
					?.onTeamSelected
			}
			initialTeam={
				(props.fieldProps.options as TeamSearchFieldOptions | undefined)
					?.initialTeam
			}
		/>
	),
	"address-search": (props) => (
		<AddressSearchFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			disabled={props.isDisabled}
			value={props.value as AddressFieldValue | null}
			onAddressSelected={
				(props.fieldProps.options as AddressSearchFieldOptions | undefined)
					?.onAddressSelected
			}
			tournamentId={
				(props.fieldProps.options as AddressSearchFieldOptions | undefined)
					?.tournamentId
			}
		/>
	),
	badges: (props) => (
		<BadgesFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			{...(props.fieldProps.maxCount !== undefined
				? { maxCount: props.fieldProps.maxCount }
				: {})}
			disabled={props.isDisabled}
			value={props.value as number[]}
			options={requiredOptions<BadgeOption[]>(props.fieldProps, "Badges")}
		/>
	),
	trophies: (props) => (
		<Loading>
			<TrophiesFormField
				{...props.settings}
				{...props.common}
				onChange={props.onChange}
				{...(props.fieldProps.maxCount !== undefined
					? { maxCount: props.fieldProps.maxCount }
					: {})}
				value={props.value as number[]}
				options={requiredOptions<TrophyOption[]>(props.fieldProps, "Trophies")}
			/>
		</Loading>
	),
	"stage-select": (props) => (
		<StageSelectFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			disabled={props.isDisabled}
			value={props.value as StageId | null}
		/>
	),
	"map-pool": (props) => (
		<MapPoolFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			{...((props.fieldProps.options as MapPoolFieldOptions | undefined) ?? {})}
			disabled={props.isDisabled}
			value={props.value as string}
		/>
	),
	"weapon-select": (props) => (
		<WeaponSelectFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			disabled={props.isDisabled}
			value={props.value as MainWeaponId | null}
		/>
	),
	"sub-weapon-select": (props) => (
		<SubSpecialSelectFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			weaponType="SUB"
			disabled={props.isDisabled}
			value={props.value as SubWeaponId | null}
		/>
	),
	"special-weapon-select": (props) => (
		<SubSpecialSelectFormField
			{...props.settings}
			{...props.common}
			onChange={props.onChange}
			weaponType="SPECIAL"
			disabled={props.isDisabled}
			value={props.value as SpecialWeaponId | null}
		/>
	),
};

function controlOf<T extends FieldType>(
	type: T,
): Component<FieldControlProps<T>> {
	return FIELD_CONTROLS[type];
}

function requiredOptions<T>(fieldProps: FormFieldProps, fieldType: string) {
	if (!fieldProps.options) {
		throw new Error(
			`${fieldType} form field requires options prop (field "${fieldProps.name}")`,
		);
	}
	return fieldProps.options as T;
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
}

/**
 * Runs the item render function once; its context's `index`, `itemName`, `values` and `canRemove` are getters,
 * so the item updates in place. Callbacks read the array when called, never acting on stale values.
 */
function ArrayItemCustomRender(props: ArrayItemCustomRenderProps) {
	const context = useOptionalFormFieldContext();

	const setItemField = (fieldName: string, fieldValue: unknown) => {
		context?.setValueFromPrev(props.arrayName, (prev) => {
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
		if (!context) return;

		const currentArray = (getNestedValue(
			context.state.latest.values,
			props.arrayName,
		) ?? []) as unknown[];
		props.onArrayChange(currentArray.filter((_, i) => i !== props.index));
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
