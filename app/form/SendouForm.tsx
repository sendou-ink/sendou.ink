import { useLocation } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { isPlainObject } from "remeda";
import {
	type Accessor,
	createContext,
	createEffect,
	createMemo,
	createSignal,
	For,
	flush,
	latest,
	onSettled,
	children as resolveChildren,
	Show,
	untrack,
	useContext,
} from "solid-js";
import * as v from "valibot";
import {
	SendouButton,
	type SendouButtonProps,
} from "~/components/elements/Button";
import { FormMessage } from "~/components/FormMessage";
import { ArrowLeft, ArrowRight, Check } from "~/components/icons/lucide";
import { SubmitButton } from "~/components/SubmitButton";
import { holdRevalidationsDuring } from "~/features/chat/revalidation-scope";
import { type Fetcher, type FetcherState, useFetcher } from "~/glue/fetcher";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParam } from "~/modules/search-params/hooks";
import * as SearchParams from "~/modules/search-params/search-params";
import { WALL_CLOCK_TIME_ZONE } from "~/utils/dates";
import {
	FormField as FormFieldComponent,
	type TypedFormFieldComponent,
} from "./FormField";
import { getFormFieldMetadata } from "./fields";
import { formSearchParams } from "./form-search-params";
import type {
	FormMutation,
	FormMutationAnswer,
	MutationInput,
} from "./mutation.server";
import styles from "./SendouForm.module.css";
import type {
	FormObjectSchema,
	FormStepDefinition,
	FormTimeZone,
} from "./types";
import {
	type UnsavedChangesChecker,
	useUnsavedChangesChecker,
} from "./UnsavedChangesGuard";
import {
	buildFieldPath,
	errorMessageId,
	getNestedValue,
	instantsToWallClocks,
	issuePathKeys,
	RENDERS_FIELD_ERRORS_KEY,
	seedArrayItemDefaults,
	setNestedValue,
	validateField,
	wallClocksToInstants,
} from "./utils";

/** Not part of the form's identity: an error toast's redirect must not reset what the user typed. */
const SEARCH_PARAMS_KEEPING_FORM = [...formSearchParams.keys, "__error"];

type RequiredDefaultKeys<T extends v.ObjectEntries> = {
	[K in keyof T & string]: T[K] extends { _requiresDefault: true } ? K : never;
}[keyof T & string];

type HasRequiredDefaults<T extends v.ObjectEntries> =
	RequiredDefaultKeys<T> extends never ? false : true;

type FieldErrors = Partial<Record<string, string>>;

/**
 * What `useFormFieldContext` returns. Values that change are accessors; `values` and `clientErrors`
 * always return the latest state, also right after a write in the same event handler.
 */
export interface FormContextValue<T extends v.ObjectEntries = v.ObjectEntries> {
	schema: FormObjectSchema<T>;
	defaultValues?: Partial<v.InferInput<v.ObjectSchema<T, undefined>>> | null;
	serverErrors: Accessor<FieldErrors>;
	clientErrors: Accessor<FieldErrors>;
	hasSubmitted: Accessor<boolean>;
	setClientError: (name: string, error: string | undefined) => void;
	clearServerError: (name: string) => void;
	/** Runs the `autoSubmit` and `client` modes' reaction to a changed field, a no-op in `submit` mode. */
	onFieldChange: (name: string, newValue: unknown) => void;
	readOnly: Accessor<boolean>;
	values: Accessor<Record<string, unknown>>;
	setValue: (name: string, value: unknown) => void;
	setValueFromPrev: (name: string, updater: (prev: unknown) => unknown) => void;
	revalidateAll: (updatedValues: Record<string, unknown>) => void;
	submitToServer: (values: Record<string, unknown>) => void;
	fetcherState: Accessor<FetcherState>;
}

/**
 * Values and client errors are plain immutable objects behind one signal each: a write replaces the
 * object, and every field reads its own slice through a memo, so only fields whose slice changed update.
 * The plain copy (`latest`) is what handlers read, as signal reads lag writes until the next flush.
 */
interface FormState {
	values: Accessor<Record<string, unknown>>;
	clientErrors: Accessor<FieldErrors>;
	latest: {
		values: Record<string, unknown>;
		clientErrors: FieldErrors;
		/** Has the user edited any field since mount / the last successful submit? */
		dirty: boolean;
	};
	setValues: (values: Record<string, unknown>) => void;
	setClientErrors: (errors: FieldErrors) => void;
}

type FieldRevealer = (fieldName: string) => void;

interface FormFieldContextValue
	extends Omit<FormContextValue, "values" | "clientErrors"> {
	state: FormState;
	timeZone: Accessor<FormTimeZone | undefined>;
	steps: Accessor<ReadonlyArray<FormStepDefinition> | undefined>;
	currentStepIdx: Accessor<number>;
	goToStep: (stepIdx: number) => void;
	registerFieldRevealer: (revealer: FieldRevealer) => () => void;
}

const FormContext = createContext<FormFieldContextValue | null>(null);

const SUBMIT_ROW_CLASS_NAME =
	"mt-4 stack horizontal md mx-auto justify-center items-center";

export interface FormRenderProps<T extends v.ObjectEntries> {
	FormField: TypedFormFieldComponent<T>;
}

type FormMode = "submit" | "autoSubmit" | "client";

type BaseFormProps<T extends v.ObjectEntries> = {
	children: JSX.Element | ((props: FormRenderProps<T>) => JSX.Element);
	schema: FormObjectSchema<T>;
	title?: JSX.Element;
	submitButtonText?: JSX.Element;
	action?: string;
	/**
	 * The mutation a submit calls with the values, in place of the route's action: one defined with
	 * `defineFormMutation` (`~/form/mutation.server`), whose field errors the form shows.
	 */
	mutation?: FormMutation<MutationInput<v.ObjectSchema<T, undefined>>>;
	submitButtonTestId?: string;
	/** Styling of the submit button, for forms embedded somewhere the default button is too heavy. */
	submitButtonVariant?: SendouButtonProps["variant"];
	submitButtonSize?: SendouButtonProps["size"];
	revalidateRoot?: boolean;
	/** Replaces the default layout classes entirely, so `fullWidth` has no effect when set. */
	class?: string;
	/** Opts out of the default centered max-width layout to fill the parent. */
	fullWidth?: boolean;
	/** Every field disabled and the submit button hidden. */
	readOnly?: boolean;
	secondarySubmit?: JSX.Element;
	/** Hides the submit button while the values match, for branches with nothing to submit. */
	hideSubmitButtonWhen?: (
		values: Partial<v.InferInput<v.ObjectSchema<T, undefined>>>,
	) => boolean;
	/** Called once after a submit the server accepted: no field errors, no error toast and the call didn't fail. */
	onSuccess?: () => void;
	/**
	 * Splits the form into steps shown one at a time, each rendered by a `<FormStep>` of the same name.
	 * Moving forward validates the fields of the steps passed. The current step is kept in the `step` search param.
	 */
	steps?: ReadonlyArray<FormStepDefinition<keyof T & string>>;
	/** Shows the submit button on every step, not only the last, e.g. when editing something already valid. */
	submitOnEveryStep?: boolean;
	/**
	 * Zone every `datetime` field is entered in, e.g. a LAN's venue. The fields keep the typed wall-clock times when
	 * it changes, they become instants in it on submit. Nullish: the browser's zone. Given at all (`null` too), the
	 * form's `datetime` values are wall-clock times read in `WALL_CLOCK_TIME_ZONE`, see `useFormWallClockZone`.
	 */
	timeZone?: FormTimeZone;
};

/**
 * `"submit"` (default): submit button sends values to the server, or to `onApply` when provided.
 * `"autoSubmit"`: no button; every valid change is sent to the server.
 * `"client"`: no button or `<form>`; every change goes to `onApply`, errors show on blur until the owner's save is attempted.
 */
type FormModeProps<T extends v.ObjectEntries> =
	| {
			mode?: "submit";
			/** When set, a valid submit is handed to this callback instead of being sent to the server. */
			onApply?: (values: v.InferOutput<v.ObjectSchema<T, undefined>>) => void;
			saveAttempted?: never;
	  }
	| { mode: "autoSubmit"; onApply?: never; saveAttempted?: never }
	| {
			mode: "client";
			onApply: (values: v.InferOutput<v.ObjectSchema<T, undefined>>) => void;
			/** Read on mount only: when true every field's error shows from the start. */
			saveAttempted?: boolean;
	  };

type FormDefaultValues<T extends v.ObjectEntries> = Partial<
	v.InferInput<v.ObjectSchema<T, undefined>>
>;

type SendouFormProps<T extends v.ObjectEntries> = BaseFormProps<T> &
	FormModeProps<T> &
	(HasRequiredDefaults<T> extends true
		? {
				defaultValues: FormDefaultValues<T> &
					Record<RequiredDefaultKeys<T>, unknown>;
			}
		: { defaultValues?: FormDefaultValues<T> | null });

type AnyFormProps = Omit<BaseFormProps<v.ObjectEntries>, "mutation"> & {
	mutation?: FormMutation<Record<string, unknown>>;
	mode?: FormMode;
	onApply?: (values: Record<string, unknown>) => void;
	saveAttempted?: boolean;
	defaultValues?: Record<string, unknown> | null;
};

export function SendouForm<T extends v.ObjectEntries>(
	props: SendouFormProps<T>,
) {
	// remount on URL change resets form state (edit → new transitions)
	const location = useLocation();
	const formKey = createMemo(
		() =>
			`${location.pathname}?${SearchParams.omitFromSearch(SEARCH_PARAMS_KEEPING_FORM, location.search)}`,
	);

	return (
		<Show when={formKey()} keyed>
			{(_formKey) => (
				<SendouFormInner {...(props as unknown as AnyFormProps)} />
			)}
		</Show>
	);
}

function SendouFormInner(props: AnyFormProps) {
	const { t } = useTranslation(["forms"]);
	const fetcher = useFetcher<FormMutationAnswer>();
	const [mutationResult, setMutationResult] =
		createSignal<FormMutationAnswer>();
	const formMutation = useMutation(
		// wrapped, as a bare `undefined` answer (a `reload()`) would look like the `undefined` of a failed call
		async (values: Record<string, unknown>) => ({
			answer: (await props.mutation!(values)) as FormMutationAnswer,
		}),
		{ onResult: ({ answer }) => setMutationResult(() => answer) },
	);
	const submissionState = (): FetcherState => {
		if (!props.mutation) return fetcher.state();

		return formMutation.pending() ? "submitting" : "idle";
	};
	const submissionResult = () =>
		props.mutation ? mutationResult() : fetcher.data();
	const submit = async (values: Record<string, unknown>) => {
		if (props.mutation) {
			// as the action's JSON submit: `undefined` fields dropped, dates as strings
			const result = await formMutation(JSON.parse(JSON.stringify(values)));
			if (
				result &&
				!result.answer?.fieldErrors &&
				!result.answer?.isErrorToast
			) {
				onSubmitted();
			}
			return;
		}

		await fetcher.submit(
			{
				...values,
				[RENDERS_FIELD_ERRORS_KEY]: true,
				...(props.revalidateRoot ? { revalidateRoot: true } : {}),
			},
			{
				method: "post",
				action: props.action,
				encType: "application/json",
			},
		);
	};
	const mode = () => props.mode ?? "submit";
	const readOnly = () => props.readOnly ?? false;
	const steps = () =>
		props.steps as ReadonlyArray<FormStepDefinition> | undefined;
	const schema = () => props.schema as FormObjectSchema;

	// a one-time snapshot, like React's state initializers: later default values (a revalidation) must not reset typed input
	const initial = untrack(() => {
		const initialValues = instantsToWallClocks(
			schema(),
			buildInitialValues(schema(), props.defaultValues),
			props.timeZone,
		);
		const saveAttempted = props.saveAttempted ?? false;

		return {
			values: initialValues,
			clientErrors: saveAttempted
				? computeTopLevelFieldErrors(schema(), initialValues)
				: {},
			saveAttempted,
		};
	});
	const state = createFormState(initial.values, initial.clientErrors);

	const [hasSubmitted, setHasSubmitted] = createSignal(initial.saveAttempted);
	// follows the action's latest field errors, an edit clears its own
	const [visibleServerErrors, setVisibleServerErrors] =
		createSignal<FieldErrors>(() => submissionResult()?.fieldErrors ?? {});
	const [fallbackError, setFallbackError] = createSignal<string | null>(null);
	const [stepInUrl, setStepInUrl] = useSearchParam(formSearchParams, "step");
	// follows the URL, so browser back/forward moves between steps
	const [currentStepIdx, setCurrentStepIdx] = createSignal(() =>
		stepIdxByName(steps(), stepInUrl()),
	);
	const isOnLastStep = () => {
		const formSteps = steps();
		return formSteps ? currentStepIdx() === formSteps.length - 1 : false;
	};
	const hasReachedLastStep = createMemo<boolean>(
		(reached) => Boolean(reached) || isOnLastStep(),
	);
	let formElement: HTMLFormElement | undefined;
	let isSubmitInFlight = false;

	const pushStepToUrl = (stepIdx: number) =>
		setStepInUrl(stepIdx === 0 ? null : (steps()?.[stepIdx]?.name ?? null), {
			// a navigation, not a replace, so browser back goes to the previous step
			loader: true,
			replace: false,
		});

	const actions = createFormActions({
		state,
		props,
		mode,
		schema,
		steps,
		currentStepIdx,
		hasSubmitted,
		submit,
		t: (key) => t(key as never),
		getForm: () => formElement,
		setHasSubmitted,
		setVisibleServerErrors,
		setFallbackError,
		setCurrentStepIdx,
		pushStepToUrl,
		setSubmitInFlight: (inFlight) => {
			isSubmitInFlight = inFlight;
		},
	});

	const onSubmitted = () => {
		state.latest.dirty = false;
		props.onSuccess?.();
	};
	useOnActionSuccess(fetcher, onSubmitted);

	createEffect(
		() => submissionResult(),
		(data) => {
			const errorEntries = Object.entries(data?.fieldErrors ?? {});
			if (errorEntries.length === 0) {
				setFallbackError(null);
				return;
			}

			onSettled(() => actions.focusServerErrors(errorEntries));
		},
	);

	useUnsavedChangesChecker(
		(navigation) =>
			mode() === "submit" &&
			!readOnly() &&
			state.latest.dirty &&
			!isSubmitInFlight &&
			submissionState() === "idle" &&
			!(navigation && isStepChangeOnly(navigation)),
	);

	const contextValue: FormFieldContextValue = {
		get schema() {
			return schema();
		},
		get defaultValues() {
			return props.defaultValues as FormFieldContextValue["defaultValues"];
		},
		serverErrors: visibleServerErrors,
		hasSubmitted,
		setClientError: actions.setClientError,
		clearServerError: actions.clearServerError,
		onFieldChange: actions.onFieldChange,
		readOnly,
		setValue: actions.setValue,
		setValueFromPrev: actions.setValueFromPrev,
		revalidateAll: actions.revalidateAll,
		submitToServer: actions.submitToServer,
		fetcherState: submissionState,
		state,
		timeZone: () => props.timeZone,
		steps,
		currentStepIdx,
		goToStep: actions.goToStep,
		registerFieldRevealer: actions.registerFieldRevealer,
	};

	const submitButton = () => (
		<SubmitButton
			testId={props.submitButtonTestId}
			state={submissionState()}
			data-form-submit=""
			variant={props.submitButtonVariant}
			size={props.submitButtonSize}
		>
			{props.submitButtonText ?? t("submit")}
		</SubmitButton>
	);

	const formContent = () => (
		<>
			{/* read once without a children() memo: its owner nodes shift the hydration keys of the form */}
			{(() => {
				const title = props.title;
				return title ? <h2 class={styles.title}>{title}</h2> : null;
			})()}
			{steps() ? <FormStepper /> : null}
			<FormChildren>{props.children}</FormChildren>
			{steps() ? (
				<FormStepFooter
					submitButton={readOnly() ? null : submitButton()}
					secondarySubmit={props.secondarySubmit}
					isSubmitShownOnEveryStep={
						(props.submitOnEveryStep ?? false) || hasReachedLastStep()
					}
				/>
			) : mode() !== "submit" || readOnly() ? null : (
				<SubmitRow
					hideWhen={
						props.hideSubmitButtonWhen as
							| ((values: unknown) => boolean)
							| undefined
					}
				>
					{submitButton()}
					{props.secondarySubmit}
				</SubmitRow>
			)}
			{fallbackError() ? (
				<div class="mt-4 mx-auto" data-testid="fallback-form-error">
					<FormMessage type="error">{fallbackError()}</FormMessage>
				</div>
			) : null}
		</>
	);

	const resolvedClass = () =>
		props.class ?? [
			styles.form,
			{ [styles.fullWidth]: props.fullWidth ?? false },
		];

	return (
		<FormContext value={contextValue}>
			{mode() === "client" ? (
				<div class={resolvedClass()}>{formContent()}</div>
			) : (
				<form
					ref={formElement}
					method="post"
					action={props.action}
					class={resolvedClass()}
					novalidate
					onSubmit={actions.handleSubmit}
				>
					{formContent()}
				</form>
			)}
		</FormContext>
	);
}

/**
 * Calls `onSuccess` once a submit to the route's action settled without field errors or an error toast.
 * XXX: goes away with the action mode, a mutation's answer tells `submit` directly
 */
function useOnActionSuccess(
	fetcher: Fetcher<FormMutationAnswer>,
	onSuccess: () => void,
) {
	const location = useLocation();
	// an error toast's redirect can land and be cleaned off the URL again before the submission settles
	let sawErrorToastWhileSubmitting = false;

	createEffect(
		() => ({
			state: fetcher.state(),
			data: fetcher.data(),
			isErrorToastRedirect:
				SearchParams.pickRelevantSearch(
					["__error"],
					latest(() => location.search),
				) !== "",
		}),
		(current, previous) => {
			const hasSettled =
				previous !== undefined &&
				previous.state !== "idle" &&
				current.state === "idle";
			const failedWithToast =
				current.isErrorToastRedirect || sawErrorToastWhileSubmitting;
			sawErrorToastWhileSubmitting =
				current.state !== "idle" && failedWithToast;

			if (hasSettled && !current.data?.fieldErrors && !failedWithToast) {
				onSuccess();
			}
		},
	);
}

/** Runs a render function child once with the form's `FormField`; a plain child renders as is. */
function FormChildren(props: {
	children: AnyFormProps["children"];
}): JSX.Element {
	const content = resolveChildren(() => {
		const child = props.children;
		return typeof child === "function"
			? child({
					FormField:
						FormFieldComponent as TypedFormFieldComponent<v.ObjectEntries>,
				})
			: child;
	});

	return <>{content()}</>;
}

function SubmitRow(props: {
	hideWhen: ((values: unknown) => boolean) | undefined;
	children: JSX.Element;
}) {
	const context = useContext(FormContext);
	const isHidden = () => {
		const hideWhen = props.hideWhen;
		if (!hideWhen || !context) return false;

		return hideWhen(context.state.values());
	};

	return (
		<Show when={!isHidden()}>
			<div class={SUBMIT_ROW_CLASS_NAME}>{props.children}</div>
		</Show>
	);
}

/** One step of a multi-step form (see the `steps` prop of `SendouForm`). Kept mounted while hidden so its fields keep their local state. */
export function FormStep(props: { name: string; children: JSX.Element }) {
	const context = useContext(FormContext);
	const isCurrent = () =>
		context?.steps()?.[context.currentStepIdx()]?.name === props.name;

	return (
		<div class={styles.step} hidden={!isCurrent()} data-form-step={props.name}>
			{props.children}
		</div>
	);
}

/**
 * Steps of the surrounding multi-step `SendouForm`: `steps` and `currentStep` are accessors,
 * `goToStep` validates the steps passed when moving forward.
 */
export function useFormSteps() {
	const context = useContext(FormContext);
	if (!context) {
		throw new Error("useFormSteps must be used within a SendouForm with steps");
	}

	const steps = () => {
		const formSteps = context.steps();
		if (!formSteps) {
			throw new Error(
				"useFormSteps must be used within a SendouForm with steps",
			);
		}

		return formSteps;
	};

	return {
		steps,
		currentStep: () => steps()[context.currentStepIdx()],
		goToStep: (stepName: string) =>
			context.goToStep(steps().findIndex((step) => step.name === stepName)),
	};
}

/**
 * Lets a custom field show the part of itself rendering a nested field (e.g. by selecting an item) before
 * the form focuses that field's error. Called with the field name, e.g. `brackets[2].name`.
 */
export function useFieldRevealer(reveal: (fieldName: string) => void) {
	const context = useContext(FormContext);

	onSettled(() => context?.registerFieldRevealer(reveal));
}

function FormStepper() {
	const { t } = useTranslation(["forms"]);
	const context = useContext(FormContext);

	const erroredStepIdxs = createMemo(() => {
		if (!context) return new Set<number>();
		const fieldNames = [
			...Object.keys(context.state.clientErrors()),
			...Object.keys(context.serverErrors()),
		];
		return new Set(
			fieldNames.map((fieldName) => stepIdxOfField(context.steps(), fieldName)),
		);
	});

	return (
		<Show when={context?.steps()}>
			{(steps) => (
				<ol class={styles.stepper}>
					<For each={steps()}>
						{(step, stepIdx) => {
							const isCurrent = () => stepIdx() === context?.currentStepIdx();
							const hasErrors = () => erroredStepIdxs().has(stepIdx());
							const isDone = () =>
								stepIdx() < (context?.currentStepIdx() ?? 0) && !hasErrors();

							return (
								<li
									class={[
										styles.stepperItem,
										{ [styles.stepperItemCurrent]: isCurrent() },
									]}
								>
									<button
										type="button"
										class={[
											styles.stepperButton,
											{
												[styles.stepperButtonCurrent]: isCurrent(),
												[styles.stepperButtonError]: hasErrors(),
											},
										]}
										aria-current={isCurrent() ? "step" : undefined}
										onClick={() => context?.goToStep(stepIdx())}
										data-testid={`form-step-button-${step.name}`}
									>
										<span class={styles.stepperNumber} aria-hidden="true">
											{hasErrors() ? (
												"!"
											) : isDone() ? (
												<Check size={14} />
											) : (
												stepIdx() + 1
											)}
										</span>
										<span class={styles.stepperLabel}>
											{t(step.label as never)}
										</span>
									</button>
								</li>
							);
						}}
					</For>
				</ol>
			)}
		</Show>
	);
}

function FormStepFooter(props: {
	submitButton: JSX.Element;
	secondarySubmit: JSX.Element;
	isSubmitShownOnEveryStep: boolean;
}) {
	const { t } = useTranslation(["forms", "common"]);
	const context = useContext(FormContext);
	const steps = () => context?.steps() ?? [];
	const currentStepIdx = () => context?.currentStepIdx() ?? 0;
	const isLastStep = () => currentStepIdx() === steps().length - 1;

	return (
		<Show when={context?.steps()}>
			<div class={styles.stepFooter}>
				{currentStepIdx() > 0 ? (
					<SendouButton
						variant="outlined"
						icon={<ArrowLeft />}
						onClick={() => context?.goToStep(currentStepIdx() - 1)}
					>
						{t("common:actions.back")}
					</SendouButton>
				) : null}
				<span class={styles.stepFooterProgress}>
					{t("forms:steps.progress", {
						current: currentStepIdx() + 1,
						total: steps().length,
						step: t(steps()[currentStepIdx()]?.label as never),
					})}
				</span>
				{isLastStep() ? null : (
					// a submit button so pressing enter in a field moves on, see `handleSubmit`
					<SendouButton
						type="submit"
						variant={props.isSubmitShownOnEveryStep ? "outlined" : undefined}
						icon={<ArrowRight />}
						testId="form-next-step-button"
					>
						{t("common:actions.next")}
					</SendouButton>
				)}
				{isLastStep() || props.isSubmitShownOnEveryStep ? (
					<>
						{props.submitButton}
						{props.secondarySubmit}
					</>
				) : null}
			</div>
		</Show>
	);
}

function createFormState(
	initialValues: Record<string, unknown>,
	initialClientErrors: FieldErrors,
): FormState {
	const [values, setValuesSignal] = createSignal(initialValues);
	const [clientErrors, setClientErrorsSignal] =
		createSignal(initialClientErrors);

	const state: FormState = {
		values: () => {
			values();
			return state.latest.values;
		},
		clientErrors: () => {
			clientErrors();
			return state.latest.clientErrors;
		},
		latest: {
			values: initialValues,
			clientErrors: initialClientErrors,
			dirty: false,
		},
		setValues(next) {
			state.latest.values = next;
			setValuesSignal(() => next);
		},
		setClientErrors(next) {
			state.latest.clientErrors = next;
			setClientErrorsSignal(() => next);
		},
	};

	return state;
}

interface FormActionDeps {
	state: FormState;
	props: AnyFormProps;
	mode: Accessor<FormMode>;
	schema: Accessor<FormObjectSchema>;
	steps: Accessor<ReadonlyArray<FormStepDefinition> | undefined>;
	currentStepIdx: Accessor<number>;
	hasSubmitted: Accessor<boolean>;
	/** Sends the values to the form's mutation or the route's action. */
	submit: (values: Record<string, unknown>) => Promise<void>;
	t: (key: string) => string;
	getForm: () => HTMLElement | undefined;
	setHasSubmitted: (value: boolean) => void;
	setVisibleServerErrors: (updater: (prev: FieldErrors) => FieldErrors) => void;
	setFallbackError: (error: string | null) => void;
	setCurrentStepIdx: (stepIdx: number) => void;
	pushStepToUrl: (stepIdx: number) => void;
	/** Marks a submission in flight, so the unsaved changes guard lets its redirect through. */
	setSubmitInFlight: (inFlight: boolean) => void;
}

/** Created once per form instance; reads props and state when called, so handlers always act on the latest. */
function createFormActions({
	state,
	props,
	mode,
	schema,
	steps,
	currentStepIdx,
	hasSubmitted,
	submit,
	t,
	getForm,
	setHasSubmitted,
	setVisibleServerErrors,
	setFallbackError,
	setCurrentStepIdx,
	pushStepToUrl,
	setSubmitInFlight,
}: FormActionDeps) {
	// steps the user has tried to leave (or submitted), only their errors are shown so later steps don't greet the user with errors
	const validatedStepIdxs = new Set<number>();
	const fieldRevealers = new Set<FieldRevealer>();
	// `hasSubmitted()` lags its write until the next flush, handlers in the same event read this
	let hasSubmittedNow = untrack(hasSubmitted);
	const markSubmitted = () => {
		hasSubmittedNow = true;
		setHasSubmitted(true);
	};

	const registerFieldRevealer = (revealer: FieldRevealer) => {
		fieldRevealers.add(revealer);
		return () => {
			fieldRevealers.delete(revealer);
		};
	};

	registerFieldRevealer((fieldName) => {
		const stepIdx = stepIdxOfField(steps(), fieldName);
		if (stepIdx === -1) return;

		setCurrentStepIdx(stepIdx);
		pushStepToUrl(stepIdx);
	});

	const revealField = (fieldName: string) => {
		for (const reveal of fieldRevealers) {
			reveal(fieldName);
		}
		flush();
	};

	const errorsOfValidatedSteps = (errors: Record<string, string>) => {
		const formSteps = steps();
		if (!formSteps) return errors;

		const allStepsValidated = validatedStepIdxs.size === formSteps.length;
		const result: Record<string, string> = {};
		for (const [fieldName, error] of Object.entries(errors)) {
			const stepIdx = stepIdxOfField(formSteps, fieldName);
			const isShown =
				stepIdx === -1 ? allStepsValidated : validatedStepIdxs.has(stepIdx);
			if (isShown) result[fieldName] = error;
		}
		return result;
	};

	const changeStep = (stepIdx: number) => {
		setCurrentStepIdx(stepIdx);
		flush();
		pushStepToUrl(stepIdx);

		const form = getForm();
		if (form && form.getBoundingClientRect().top < 0) {
			form.scrollIntoView({ block: "start" });
		}
	};

	const goToStep = (targetIdx: number) => {
		const formSteps = steps();
		const fromIdx = untrack(currentStepIdx);
		if (!formSteps || targetIdx === fromIdx) return;
		if (targetIdx < 0 || targetIdx >= formSteps.length) return;

		if (targetIdx < fromIdx) {
			changeStep(targetIdx);
			return;
		}

		const errors = computeFieldErrors(schema(), state.latest.values);
		for (let stepIdx = fromIdx; stepIdx < targetIdx; stepIdx++) {
			validatedStepIdxs.add(stepIdx);

			const stepErrors = Object.fromEntries(
				Object.entries(errors).filter(
					([fieldName]) => stepIdxOfField(formSteps, fieldName) === stepIdx,
				),
			);
			if (Object.keys(stepErrors).length > 0) {
				markSubmitted();
				state.setClientErrors(errorsOfValidatedSteps(errors));
				flush();
				scrollToFirstError(stepErrors);
				return;
			}
		}

		state.setClientErrors(errorsOfValidatedSteps(errors));
		changeStep(targetIdx);
	};

	const scrollToFirstError = (errors: Record<string, string>) => {
		const errorFieldNames = Object.keys(errors);
		if (errorFieldNames.length === 0) return;

		revealField(firstErrorFieldName(steps(), schema(), errorFieldNames));

		const firstError = findFirstErrorElementInDomOrder(errorFieldNames);
		if (firstError) {
			focusAndScrollToError(firstError);
			setFallbackError(null);
		} else {
			const firstErrorField = errorFieldNames[0];
			const firstErrorMessage = errors[firstErrorField];
			setFallbackError(
				firstErrorMessage
					? `${t(firstErrorMessage)} (${firstErrorField})`
					: null,
			);
		}
	};

	const focusServerErrors = (errorEntries: Array<[string, string]>) => {
		const errorFieldNames = errorEntries.map(([fieldName]) => fieldName);
		revealField(firstErrorFieldName(steps(), schema(), errorFieldNames));

		for (const [fieldName, errorMessage] of errorEntries) {
			const errorElement = document.getElementById(errorMessageId(fieldName));
			if (!errorElement) {
				setFallbackError(`${t(errorMessage)} (${fieldName})`);
				return;
			}
		}

		setFallbackError(null);

		const firstError = findFirstErrorElementInDomOrder(errorFieldNames);
		if (firstError) focusAndScrollToError(firstError);
	};

	const validateAndPrepare = (): boolean => {
		markSubmitted();
		setVisibleServerErrors(() => ({}));

		for (const stepIdx of (steps() ?? []).keys()) {
			validatedStepIdxs.add(stepIdx);
		}

		const newErrors = computeFieldErrors(schema(), state.latest.values);

		if (Object.keys(newErrors).length > 0) {
			state.setClientErrors(newErrors);
			flush();
			scrollToFirstError(newErrors);
			return false;
		}

		return true;
	};

	const toInstants = (values: Record<string, unknown>) =>
		wallClocksToInstants(schema(), values, props.timeZone);

	const submitValues = (values: Record<string, unknown>) => {
		setSubmitInFlight(true);
		void holdRevalidationsDuring(() => submit(toInstants(values))).finally(() =>
			setSubmitInFlight(false),
		);
	};

	const setClientError = (name: string, error: string | undefined) => {
		const current = state.latest.clientErrors;
		if (error === undefined) {
			if (!(name in current)) return;
			const next = { ...current };
			delete next[name];
			state.setClientErrors(next);
			return;
		}
		if (current[name] === error) return;
		state.setClientErrors({ ...current, [name]: error });
	};

	// server errors are keyed by positional path (e.g. `members[2].userId`); an edit makes the verdict for
	// that field and its descendants stale, otherwise re-adding an array item at the same index would
	// resurrect the previous item's error
	const clearServerError = (name: string) => {
		setVisibleServerErrors((prev) => {
			const isStale = (key: string) =>
				key === name ||
				key.startsWith(`${name}.`) ||
				key.startsWith(`${name}[`);
			if (!Object.keys(prev).some(isStale)) return prev;

			const next: FieldErrors = {};
			for (const [key, value] of Object.entries(prev)) {
				if (!isStale(key)) next[key] = value;
			}
			return next;
		});
	};

	const setValue = (name: string, newValue: unknown) => {
		state.latest.dirty = true;
		const values = state.latest.values;
		if (name.includes(".") || name.includes("[")) {
			state.setValues(
				setNestedValue(
					seedArrayItemDefaults(schema(), values, name),
					name,
					newValue,
				),
			);
		} else {
			state.setValues({ ...values, [name]: newValue });
		}
	};

	const setValueFromPrev = (
		name: string,
		updater: (prev: unknown) => unknown,
	) => {
		state.latest.dirty = true;
		const values = state.latest.values;
		state.setValues({ ...values, [name]: updater(values[name]) });
	};

	const revalidateAll = (updatedValues: Record<string, unknown>) => {
		state.setClientErrors(
			errorsOfValidatedSteps(computeFieldErrors(schema(), updatedValues)),
		);
	};

	const submitToServer = (valuesToSubmit: Record<string, unknown>) => {
		if (!validateAndPrepare()) return;

		// before `onApply` since it may navigate synchronously (e.g. calendar filters) and the blocker
		// would still see the form as dirty
		state.latest.dirty = false;
		props.onApply?.(toInstants(state.latest.values));

		submitValues(valuesToSubmit);
	};

	const onFieldChange = (changedName: string, changedValue: unknown) => {
		const formMode = mode();
		if (formMode === "submit") return;

		const values = state.latest.values;
		const isNestedPath = changedName.includes(".") || changedName.includes("[");
		const updatedValues = isNestedPath
			? setNestedValue(values, changedName, changedValue)
			: { ...values, [changedName]: changedValue };

		const newErrors = computeTopLevelFieldErrors(schema(), updatedValues);
		state.setClientErrors(
			formMode === "client" && !hasSubmittedNow
				? errorsAlreadyShown(newErrors, state.latest.clientErrors)
				: newErrors,
		);
		const hasFieldErrors = Object.keys(newErrors).length > 0;

		if (formMode === "client") {
			props.onApply?.(toInstants(updatedValues));
		} else if (formMode === "autoSubmit" && !hasFieldErrors) {
			submitValues(updatedValues);
		}
	};

	const handleSubmit = (e: SubmitEvent) => {
		e.preventDefault();

		// pressing enter in a text input submits implicitly, before the last step that means moving on
		const formSteps = steps();
		const stepIdx = untrack(currentStepIdx);
		const submitter = e.submitter;
		const isSubmitButtonPressed =
			submitter instanceof HTMLElement &&
			submitter.dataset.formSubmit !== undefined;
		if (formSteps && stepIdx < formSteps.length - 1 && !isSubmitButtonPressed) {
			goToStep(stepIdx + 1);
			return;
		}

		if (!validateAndPrepare()) return;

		if (props.onApply) {
			// see the same note in submitToServer above
			state.latest.dirty = false;
			props.onApply(toInstants(state.latest.values));
		} else {
			submitValues(state.latest.values);
		}
	};

	return {
		setClientError,
		clearServerError,
		setValue,
		setValueFromPrev,
		revalidateAll,
		submitToServer,
		onFieldChange,
		handleSubmit,
		goToStep,
		registerFieldRevealer,
		focusServerErrors,
	};
}

function stepIdxByName(
	steps: ReadonlyArray<FormStepDefinition> | undefined,
	stepName: string | null,
) {
	return Math.max(steps?.findIndex((step) => step.name === stepName) ?? 0, 0);
}

function isStepChangeOnly({
	currentLocation,
	nextLocation,
}: NonNullable<Parameters<UnsavedChangesChecker>[0]>) {
	return (
		currentLocation.pathname === nextLocation.pathname &&
		SearchParams.omitFromSearch(
			formSearchParams.keys,
			currentLocation.search,
		) ===
			SearchParams.omitFromSearch(formSearchParams.keys, nextLocation.search)
	);
}

/** Index of the step rendering the field (a top-level or nested name like `brackets[0].name`), -1 if none does. */
function stepIdxOfField(
	steps: ReadonlyArray<FormStepDefinition> | undefined,
	fieldName: string,
) {
	if (!steps) return -1;

	const topLevelKey = fieldName.split(/[.[]/)[0];
	return steps.findIndex((step) => step.fields.includes(topLevelKey));
}

/** The error to bring into view: of the earliest step, then by schema order. Field order on the page is only known once rendered. */
function firstErrorFieldName(
	steps: ReadonlyArray<FormStepDefinition> | undefined,
	schema: FormObjectSchema,
	errorFieldNames: string[],
) {
	const schemaKeys = Object.keys(schema.entries);
	const rank = (fieldName: string) => {
		const stepIdx = stepIdxOfField(steps, fieldName);
		return [
			stepIdx === -1 ? Number.POSITIVE_INFINITY : stepIdx,
			schemaKeys.indexOf(fieldName.split(/[.[]/)[0]),
		] as const;
	};

	return errorFieldNames.toSorted((a, b) => {
		const [stepA, keyA] = rank(a);
		const [stepB, keyB] = rank(b);
		return stepA - stepB || keyA - keyB;
	})[0];
}

/**
 * One full-schema parse; each issue is keyed both by its top-level field (single-control composites
 * like weapon-pool read errors by their own name) and its full nested path (array/fieldset children).
 */
function computeFieldErrors(
	schema: FormObjectSchema,
	values: Record<string, unknown>,
): Record<string, string> {
	const newErrors: Record<string, string> = {};

	const fullValidation = v.safeParse(schema, values);
	if (fullValidation.success) return newErrors;

	for (const issue of fullValidation.issues) {
		const issuePath = issuePathKeys(issue);
		const topLevelKey =
			typeof issuePath[0] === "string" ? issuePath[0] : undefined;
		if (topLevelKey && newErrors[topLevelKey] === undefined) {
			const topLevelError = validateField(
				schema,
				topLevelKey,
				values[topLevelKey],
			);
			if (topLevelError) newErrors[topLevelKey] = topLevelError;
		}

		const fieldName = buildFieldPath(issuePath);
		if (fieldName && newErrors[fieldName] === undefined) {
			const value = getNestedValue(values, fieldName);
			newErrors[fieldName] =
				validateField(schema, fieldName, value) ?? issue.message;
		}
	}

	return newErrors;
}

// a change only updates errors already shown, new ones surface on blur
function errorsAlreadyShown(
	errors: Record<string, string>,
	previousErrors: FieldErrors,
) {
	return Object.fromEntries(
		Object.entries(errors).filter(([name]) => name in previousErrors),
	);
}

function computeTopLevelFieldErrors(
	schema: FormObjectSchema,
	values: Record<string, unknown>,
): Record<string, string> {
	const errors: Record<string, string> = {};
	for (const key of Object.keys(schema.entries)) {
		const error = validateField(schema, key, values[key]);
		if (error) errors[key] = error;
	}
	return errors;
}

function buildInitialValues(
	schema: FormObjectSchema,
	defaultValues?: Record<string, unknown> | null,
): Record<string, unknown> {
	const result: Record<string, unknown> = {};

	for (const [key, fieldSchema] of Object.entries(schema.entries)) {
		const formField = getFormFieldMetadata(fieldSchema);

		const defaultValue = defaultValues?.[key];
		if (defaultValue !== undefined) {
			if (formField?.type === "array" && Array.isArray(defaultValue)) {
				// only fieldset items get a `_key`; spreading would collapse e.g. `Date` into `{}`
				result[key] = (defaultValue as unknown[]).map((item) =>
					isPlainObject(item)
						? {
								...item,
								_key: crypto.randomUUID(),
							}
						: item,
				);
			} else {
				result[key] = defaultValue;
			}
		} else if (formField) {
			result[key] = formField.initialValue;
		}
	}

	return result;
}

/**
 * The surrounding form's state and actions, see {@link FormContextValue}. Reading `values()` tracks
 * every value, prefer {@link useFormValue} in a tracking scope that needs one.
 */
export function useFormFieldContext(): FormContextValue {
	const context = useContext(FormContext);
	if (!context) {
		throw new Error("useFormFieldContext must be used within a FormProvider");
	}

	return {
		get schema() {
			return context.schema;
		},
		get defaultValues() {
			return context.defaultValues;
		},
		serverErrors: context.serverErrors,
		clientErrors: context.state.clientErrors,
		hasSubmitted: context.hasSubmitted,
		setClientError: context.setClientError,
		clearServerError: context.clearServerError,
		onFieldChange: context.onFieldChange,
		readOnly: context.readOnly,
		values: context.state.values,
		setValue: context.setValue,
		setValueFromPrev: context.setValueFromPrev,
		revalidateAll: context.revalidateAll,
		submitToServer: context.submitToServer,
		fetcherState: context.fetcherState,
	};
}

/**
 * Zone to read the form's `datetime` values in when showing them: `WALL_CLOCK_TIME_ZONE` when the form has a
 * `timeZone`, `undefined` (local time) otherwise.
 */
export function useFormWallClockZone(): Accessor<string | undefined> {
	const context = useContext(FormContext);

	return () =>
		context?.timeZone() === undefined ? undefined : WALL_CLOCK_TIME_ZONE;
}

/** The surrounding form's internals, `null` outside a form (a `FormField` given its `field` schema). */
export function useOptionalFormFieldContext() {
	return useContext(FormContext);
}

/** One value by path (e.g. `"matches[2].mode"`), updating only when it changes, unlike `useFormFieldContext().values`. */
export function useFormValue(name: string | (() => string)): Accessor<unknown> {
	const context = useContext(FormContext);
	const path = typeof name === "function" ? name : () => name;

	return createMemo(() =>
		context ? getNestedValue(context.state.values(), path()) : undefined,
	);
}

/** DOM order, not error-map order: schema order need not match rendered order. */
function findFirstErrorElementInDomOrder(errorFieldNames: string[]) {
	const errorElements = errorFieldNames.flatMap((name) => {
		const element = document.getElementById(errorMessageId(name));
		return element ? [{ name, element }] : [];
	});

	errorElements.sort((a, b) =>
		a.element.compareDocumentPosition(b.element) &
		Node.DOCUMENT_POSITION_FOLLOWING
			? -1
			: 1,
	);

	return errorElements.at(0);
}

/** Focuses the control referencing the error via `aria-errormessage`, else any focusable in the wrapper, else the message itself. */
function focusAndScrollToError({
	name,
	element,
}: {
	name: string;
	element: HTMLElement;
}) {
	const control = document.querySelector<HTMLElement>(
		`[aria-errormessage="${errorMessageId(name)}"]`,
	);
	const focusTarget =
		control ??
		element.parentElement?.querySelector<HTMLElement>(
			"input, select, textarea, button",
		) ??
		element;

	if (focusTarget === element) {
		element.setAttribute("tabindex", "-1");
	}
	focusTarget.focus({ preventScroll: true });
	element.scrollIntoView({ behavior: "smooth", block: "center" });
}
