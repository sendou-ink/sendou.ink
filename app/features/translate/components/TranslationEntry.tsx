import * as R from "remeda";
import { createMemo, createSignal, For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { toastQueue } from "~/components/elements/Toast";
import { useUnsavedChangesChecker } from "~/form/UnsavedChangesGuard";
import { sourceFileUrl } from "~/utils/urls";
import type { TranslationEntry as Entry } from "../core/TranslationEntries.server";
import * as TranslationSyntax from "../core/TranslationSyntax";
import * as TranslationUnits from "../core/TranslationUnits";
import { updateDrafts, useTranslationDrafts } from "../translate-drafts";
import styles from "./TranslationEntry.module.css";

type Form = Entry["forms"][number];

const PLURAL_EXAMPLE_CANDIDATES = [
	...Array.from({ length: 201 }, (_, i) => i),
	1_000,
	10_000,
	100_000,
	1_000_000,
	// some categories only cover fractions e.g. Polish "other"
	0.5,
	1.5,
];
const PLURAL_EXAMPLES_COUNT = 4;
const PAIRED_TAG_REGEX = /^(<[a-zA-Z0-9]+>)(<\/[a-zA-Z0-9]+>)$/;

export function TranslationEntry(props: { entry: Entry; language: string }) {
	const drafts = useTranslationDrafts(() => props.language);

	const formDrafts = createMemo(() =>
		props.entry.forms.map((form) => {
			const draft = drafts()[props.entry.namespace]?.[form.key];

			return draft &&
				TranslationUnits.isDraftPending({
					form,
					draft,
					currentTranslation: form.translation,
				})
				? draft.value
				: null;
		}),
	);
	const hasDraft = () => formDrafts().some((draft) => draft !== null);
	const isMissing = () => props.entry.forms.some((form) => !form.translation);

	return (
		<section
			class={styles.entry}
			// its texts are about the translations, a preview must not replace them
			translate="no"
			data-testid={`translation-entry-${props.entry.namespace}:${props.entry.id}`}
		>
			<header class={styles.header}>
				<code class={styles.key}>
					{props.entry.namespace}:{props.entry.id}
				</code>
				{hasDraft() ? (
					<span class={[styles.badge, styles.badgeDraft]}>Draft</span>
				) : isMissing() ? (
					<span class={[styles.badge, styles.badgeMissing]}>Missing</span>
				) : null}
			</header>
			<Editor
				entry={props.entry}
				language={props.language}
				formDrafts={formDrafts()}
			/>
			<Usage usage={props.entry.usage} />
		</section>
	);
}

function Editor(props: {
	entry: Entry;
	language: string;
	formDrafts: Array<string | null>;
}) {
	const textareas: Array<HTMLTextAreaElement | undefined> = [];

	const savedValues = () =>
		props.entry.forms.map((form, i) => props.formDrafts[i] ?? form.translation);
	// drafts come from the browser's storage only after hydration, so unsaved edits are kept apart from them
	const [edits, setEdits] = createSignal<Array<string | null>>([]);
	const values = createMemo(() =>
		savedValues().map((saved, i) => edits()[i] ?? saved),
	);

	const isDirty = () => values().some((value, i) => value !== savedValues()[i]);
	const issues = createMemo(() =>
		props.entry.forms.map((form, i) =>
			values()[i] === ""
				? []
				: TranslationSyntax.validate({
						source: form.source,
						translation: values()[i],
						isPlural: props.entry.isPlural,
					}),
		),
	);
	const canSave = () =>
		isDirty() && issues().every((formIssues) => formIssues.length === 0);
	const hasDraft = () => props.formDrafts.some((draft) => draft !== null);

	useUnsavedChangesChecker(() => isDirty());

	const setValue = (index: number, value: string) =>
		setEdits((current) =>
			props.entry.forms.map((_, i) =>
				i === index ? value : (current[i] ?? null),
			),
		);

	const writeDrafts = (newValues: string[]) => {
		const isSaved = updateDrafts({
			language: props.language,
			namespace: props.entry.namespace,
			drafts: Object.fromEntries(
				props.entry.forms.map((form, i) => [
					form.key,
					newValues[i].trim() && newValues[i] !== form.translation
						? { value: newValues[i], source: form.source }
						: null,
				]),
			),
		});

		if (!isSaved) {
			toastQueue.add({
				message: "Your browser didn't allow saving the draft",
				variant: "error",
			});
			return;
		}

		setEdits([]);
	};

	const save = () => {
		if (!canSave()) return;
		writeDrafts(values());
	};

	const discard = () =>
		writeDrafts(props.entry.forms.map((form) => form.translation));

	const insertPlaceholder = (index: number, placeholder: string) => {
		const textarea = textareas[index];
		const value = values()[index];
		const start = textarea?.selectionStart ?? value.length;
		const end = textarea?.selectionEnd ?? value.length;

		const pairedTag = PAIRED_TAG_REGEX.exec(placeholder);
		const inserted = pairedTag
			? `${pairedTag[1]}${value.slice(start, end)}${pairedTag[2]}`
			: placeholder;
		const caret = start + inserted.length;

		setValue(index, value.slice(0, start) + inserted + value.slice(end));
		requestAnimationFrame(() => {
			textarea?.focus();
			textarea?.setSelectionRange(caret, caret);
		});
	};

	return (
		<div class="stack md">
			<For each={props.entry.forms} keyed={(form) => form.key}>
				{(form, i) => (
					<div class="stack sm">
						<FormTexts
							form={form()}
							language={props.language}
							isPlural={props.entry.isPlural}
							hasDraft={props.formDrafts[i()] !== null}
						/>
						<textarea
							id={`translation-${props.entry.namespace}:${form().key}`}
							ref={(el) => {
								textareas[i()] = el;
							}}
							class={styles.textarea}
							value={values()[i()]}
							onInput={(e) => setValue(i(), e.currentTarget.value)}
							onKeyDown={(e) => {
								if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
									e.preventDefault();
									save();
								}
							}}
							aria-label={`${props.entry.namespace}:${form().key}`}
							aria-invalid={issues()[i()].length > 0 ? "true" : "false"}
							rows={Math.min(
								6,
								Math.max(2, Math.ceil(form().source.length / 60)),
							)}
							lang={props.language}
							data-testid="translation-textarea"
						/>
						<Placeholders
							placeholders={TranslationSyntax.placeholders(form().source)}
							onInsert={(placeholder) => insertPlaceholder(i(), placeholder)}
						/>
						{issues()[i()].length > 0 ? (
							<ul class={styles.issues} data-testid="translation-issues">
								<For each={issues()[i()]}>
									{(issue) => <li>{issueMessage(issue)}</li>}
								</For>
							</ul>
						) : null}
					</div>
				)}
			</For>
			<div class="stack horizontal sm">
				<SendouButton
					size="small"
					onClick={save}
					isDisabled={!canSave()}
					testId="save-draft-button"
				>
					Save draft
				</SendouButton>
				{hasDraft() ? (
					<SendouButton
						size="small"
						variant="minimal-destructive"
						onClick={discard}
						testId="discard-draft-button"
					>
						Discard draft
					</SendouButton>
				) : null}
			</div>
		</div>
	);
}

function Placeholders(props: {
	placeholders: string[];
	onInsert: (placeholder: string) => void;
}) {
	return (
		<Show when={props.placeholders.length > 0}>
			<div class={styles.placeholders}>
				<span class="text-xs text-lighter">
					Keep as they are, click to insert:
				</span>
				<For each={props.placeholders}>
					{(placeholder) => (
						<button
							type="button"
							class={styles.placeholderChip}
							onClick={() => props.onInsert(placeholder)}
						>
							{placeholder}
						</button>
					)}
				</For>
			</div>
		</Show>
	);
}

function FormTexts(props: {
	form: Form;
	language: string;
	isPlural: boolean;
	hasDraft: boolean;
}) {
	const showCurrentTranslation = () =>
		props.form.translation !== "" && props.hasDraft;

	return (
		<div class={styles.texts}>
			{props.isPlural && props.form.pluralCategory ? (
				<div class={styles.pluralCategory}>
					{R.capitalize(props.form.pluralCategory)}
					<span class="text-lighter">
						{" "}
						e.g.{" "}
						{pluralExamples(props.language, props.form.pluralCategory).join(
							", ",
						)}
					</span>
				</div>
			) : null}
			<div class={styles.textRow}>
				<span class={styles.textLabel}>English</span>
				<HighlightedText text={props.form.source} />
			</div>
			{showCurrentTranslation() ? (
				<div class={styles.textRow}>
					<span class={styles.textLabel}>Current translation</span>
					<HighlightedText text={props.form.translation} />
				</div>
			) : null}
		</div>
	);
}

function HighlightedText(props: { text: string }) {
	return (
		<span class={styles.text}>
			<For each={TranslationSyntax.segments(props.text)}>
				{(segment) =>
					segment.isPlaceholder ? (
						<mark class={styles.placeholder}>{segment.text}</mark>
					) : (
						segment.text
					)
				}
			</For>
		</span>
	);
}

function Usage(props: { usage: Entry["usage"] }) {
	return (
		<Show when={props.usage}>
			{(usage) => (
				<div class={styles.usage}>
					{usage().isSiteWide || usage().routes.length > 0 ? (
						<div class={styles.usageRow}>
							<span class={styles.textLabel}>Used on</span>
							{usage().isSiteWide ? (
								<span class={styles.usageItem}>Shown on every page</span>
							) : null}
							<For each={usage().routes}>
								{(route) =>
									route.includes(":") ? (
										<code class={styles.usageItem}>{route}</code>
									) : (
										<a href={route} class={styles.usageItem}>
											<code>{route}</code>
										</a>
									)
								}
							</For>
							{usage().hiddenRoutesCount > 0 ? (
								<span class="text-lighter">
									+{usage().hiddenRoutesCount} more
								</span>
							) : null}
						</div>
					) : null}
					<div class={styles.usageRow}>
						<span class={styles.textLabel}>Source</span>
						<For each={usage().files}>
							{(file) => (
								<a
									href={sourceFileUrl(file)}
									target="_blank"
									rel="noreferrer"
									class={styles.usageItem}
								>
									<code>{file.split("/").at(-1)}</code>
								</a>
							)}
						</For>
						{usage().hiddenFilesCount > 0 ? (
							<span class="text-lighter">+{usage().hiddenFilesCount} more</span>
						) : null}
					</div>
				</div>
			)}
		</Show>
	);
}

function pluralExamples(language: string, category: string) {
	const rules = new Intl.PluralRules(language);

	return PLURAL_EXAMPLE_CANDIDATES.filter(
		(n) => rules.select(n) === category,
	).slice(0, PLURAL_EXAMPLES_COUNT);
}

function issueMessage(issue: TranslationSyntax.SyntaxIssue) {
	switch (issue.type) {
		case "EMPTY":
			return "Translation can't be empty";
		case "MISSING_PLACEHOLDER":
			return `${issue.placeholder} is missing`;
		case "UNKNOWN_PLACEHOLDER":
			return `${issue.placeholder} is not in the English text`;
		case "BROKEN_TAGS":
			return "Tags must be closed in the reverse order they were opened";
		case "TAG_MUST_BE_EMPTY":
			return `Leave ${issue.placeholder} empty`;
		case "UNSUPPORTED_MARKUP":
			return "Tags can't have attributes or other HTML syntax";
	}
}
