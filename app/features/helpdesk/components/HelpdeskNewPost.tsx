import type { JSX } from "@solidjs/web";
import {
	createSignal,
	For,
	Loading,
	lazy,
	Match,
	Show,
	Switch,
} from "solid-js";
import { BackLink } from "~/components/BackLink";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { UserSearch } from "~/components/elements/UserSearch";
import { FormMessage } from "~/components/FormMessage";
import { Heart } from "~/components/icons/lucide";
import { PageHeader } from "~/components/PageHeader";
import { FormField } from "~/form/FormField";
import type { FormMutation } from "~/form/mutation.server";
import { SendouForm } from "~/form/SendouForm";
import type {
	CustomFieldRenderProps,
	FormObjectSchema,
	SelectOption,
} from "~/form/types";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { usePersistedMapState } from "~/modules/persisted-state/hooks";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import type * as mutations from "../api/helpdesk-mutations";
import * as HelpdeskCategory from "../core/HelpdeskCategory";
import type * as HelpdeskPost from "../core/HelpdeskPost";
import {
	ADMIN_ANSWERED_CATEGORIES,
	HELPDESK_POST,
	type HelpdeskCategory as HelpdeskCategoryName,
	type ReadBeforeAskingNote,
} from "../helpdesk-constants";
import { readBeforeAskingPersisted } from "../helpdesk-persisted";
import { withTournamentId } from "../helpdesk-schemas";
import { helpdeskNewSearchParams } from "../helpdesk-search-params";
import {
	HelpdeskCategoryIcon,
	type HelpdeskPickerEntry,
} from "./HelpdeskCategoryIcon";
import { HelpdeskImagesFormField } from "./HelpdeskImagesFormField";
import { HelpdeskListLink } from "./HelpdeskListLink";
import styles from "./HelpdeskNewPost.module.css";

type NewPageValues = Parameters<typeof helpdeskNewSearchParams.href>[1];
type Note = ReadBeforeAskingNote & { from: string; readKey: string };

const ReportUserDialog = lazy(
	() => import("~/features/user-report/components/ReportUserDialog"),
	{ export: "ReportUserDialog" },
);

/**
 * Filing a new post on a helpdesk, step by step: what it asks its users to read first (when it has a
 * note), the category, then the category's form, submitted with the helpdesk's mutation. "Report a user"
 * among the entries opens the user report dialog instead of a form.
 */
export function HelpdeskNewPost(props: {
	mutation: typeof mutations.createPost | typeof mutations.createTournamentPost;
	tournamentId?: number;
	/** `from` names who wrote the note, `readKey` remembers in this browser that the user read it. */
	note: Note | null;
	blockReason: HelpdeskPost.NewPostBlockReason | null;
	/** What the category picker offers, in order. */
	entries: HelpdeskPickerEntry[];
	/** Where users do what the category is for themselves: its entry leads there instead of to its form. */
	selfServicePages?: Partial<Record<HelpdeskCategoryName, string>>;
	/** The helpdesk's new post page with the step in its search params. */
	newPage: (values?: NewPageValues) => string;
	listPage: string;
	/** Options of the forms' dynamic fields, by field name. */
	fieldOptions?: Record<string, SelectOption[]>;
	/** Told above every category's form, e.g. who else sees the request. */
	formNote?: string;
	showsSupporterPriority?: boolean;
}) {
	const { t } = useTranslation(["helpdesk"]);
	const [params] = useSearchParamsTyped(helpdeskNewSearchParams);
	const readNotes = usePersistedMapState(readBeforeAskingPersisted);
	const category = () => {
		const categoryParam = params().category;
		return categoryParam &&
			props.entries.includes(categoryParam) &&
			!props.selfServicePages?.[categoryParam]
			? categoryParam
			: null;
	};
	// read once per helpdesk, whichever step a link points to
	const noteToRead = () =>
		props.note !== null && !readNotes()[props.note.readKey] ? props.note : null;
	const isReportUserStep = () =>
		params().step === "REPORT_USER" && props.entries.includes("REPORT_USER");

	const backTo = () =>
		props.blockReason !== null || noteToRead()
			? props.listPage
			: category() !== null || params().step === "REPORT_USER"
				? props.newPage()
				: props.listPage;

	return (
		<div class="stack lg">
			<PageHeader
				title={t("helpdesk:title")}
				back={<BackLink to={backTo()} data-testid="helpdesk-back-link" />}
			/>
			<Switch
				fallback={
					<CategoryPicker
						entries={props.entries}
						selfServicePages={props.selfServicePages ?? {}}
						newPage={props.newPage}
					/>
				}
			>
				<Match when={props.blockReason}>
					{(reason) => <Blocked reason={reason()} listPage={props.listPage} />}
				</Match>
				<Match when={noteToRead()}>
					{(note) => <ReadBeforeAsking note={note()} />}
				</Match>
				<Match when={category()} keyed>
					{(shownCategory) => (
						<CategoryForm
							category={shownCategory}
							mutation={props.mutation}
							tournamentId={props.tournamentId}
							fieldOptions={props.fieldOptions ?? {}}
							formNote={props.formNote}
							showsSupporterPriority={Boolean(props.showsSupporterPriority)}
						/>
					)}
				</Match>
				<Match when={isReportUserStep()}>
					<ReportUserStep />
				</Match>
			</Switch>
		</div>
	);
}

function Blocked(props: {
	reason: HelpdeskPost.NewPostBlockReason;
	listPage: string;
}) {
	const { t } = useTranslation(["helpdesk"]);

	return (
		<div class="stack md items-start">
			<FormMessage type="info" spaced={false}>
				{t(`helpdesk:blocked.${props.reason}`, {
					count: HELPDESK_POST.MAX_OPEN_POSTS_PER_SCOPE,
				})}
			</FormMessage>
			<LinkButton to={props.listPage} variant="outlined" size="small">
				{t("helpdesk:blocked.toList")}
			</LinkButton>
		</div>
	);
}

/** The note to read first; ticking it and continuing remembers it was read, showing the step the link pointed to. */
function ReadBeforeAsking(props: { note: Note }) {
	const { t } = useTranslation(["helpdesk"]);
	const [hasRead, setHasRead] = createSignal(false);

	return (
		<section class="stack md">
			<StepHeading
				title={t("helpdesk:readBefore.title")}
				subtitle={props.note.from}
			/>
			<div class={styles.note}>{props.note.text}</div>
			<label class={styles.confirm}>
				<input
					type="checkbox"
					checked={hasRead()}
					onChange={(event) => setHasRead(event.currentTarget.checked)}
					data-testid="helpdesk-read-checkbox"
				/>
				{t("helpdesk:readBefore.confirm")}
			</label>
			<SendouButton
				isDisabled={!hasRead()}
				class={styles.continue}
				onClick={() =>
					PersistedState.writeMapEntry(
						readBeforeAskingPersisted,
						props.note.readKey,
						true,
					)
				}
				testId="helpdesk-continue-button"
			>
				{t("helpdesk:readBefore.continue")}
			</SendouButton>
		</section>
	);
}

function CategoryPicker(props: {
	entries: HelpdeskPickerEntry[];
	selfServicePages: Partial<Record<HelpdeskCategoryName, string>>;
	newPage: (values?: NewPageValues) => string;
}) {
	const { t } = useTranslation(["helpdesk"]);
	const selfServicePageOf = (entry: HelpdeskPickerEntry) =>
		entry === "REPORT_USER" ? undefined : props.selfServicePages[entry];

	return (
		<section class="stack md">
			<StepHeading title={t("helpdesk:categoryPicker.title")} />
			<ul class={styles.categories}>
				<For each={props.entries}>
					{(entry) => (
						<li>
							<HelpdeskListLink
								to={
									entry === "REPORT_USER"
										? props.newPage({ step: "REPORT_USER" })
										: (selfServicePageOf(entry) ??
											props.newPage({ category: entry }))
								}
								icon={<HelpdeskCategoryIcon category={entry} />}
								title={t(`helpdesk:categories.${entry}.name`)}
								subtitle={
									selfServicePageOf(entry)
										? t("helpdesk:categoryPicker.selfService")
										: t(`helpdesk:categories.${entry}.description`)
								}
							/>
						</li>
					)}
				</For>
			</ul>
		</section>
	);
}

/** Picks the user to report, then hands over to the user report dialog, which files a user report instead of a post. */
function ReportUserStep() {
	const { t } = useTranslation(["helpdesk"]);
	const [user, setUser] = createSignal<{
		id: number;
		username: string;
	} | null>(null);
	// a new search after the dialog closes, so the picked user isn't kept
	const [searchKey, setSearchKey] = createSignal(1);

	const closeDialog = () => {
		setUser(null);
		setSearchKey((key) => key + 1);
	};

	return (
		<section class="stack md">
			<StepHeading
				title={t("helpdesk:categories.REPORT_USER.name")}
				icon={<HelpdeskCategoryIcon category="REPORT_USER" />}
			/>
			<Show when={searchKey()} keyed>
				{(_searchKey) => (
					<UserSearch
						label={t("helpdesk:reportUser.userToReport")}
						onChange={(picked) =>
							picked ? setUser({ id: picked.id, username: picked.name }) : null
						}
					/>
				)}
			</Show>
			<Show when={user()}>
				{(picked) => (
					<Loading>
						<ReportUserDialog
							userId={picked().id}
							username={picked().username}
							onClose={closeDialog}
						/>
					</Loading>
				)}
			</Show>
		</section>
	);
}

function CategoryForm(props: {
	category: HelpdeskCategoryName;
	mutation: Parameters<typeof HelpdeskNewPost>[0]["mutation"];
	tournamentId?: number;
	fieldOptions: Record<string, SelectOption[]>;
	formNote?: string;
	showsSupporterPriority: boolean;
}) {
	const { t } = useTranslation(["helpdesk", "common"]);
	const categorySchema = (): FormObjectSchema =>
		HelpdeskCategory.schemaOf(props.category);
	const schema = (): FormObjectSchema =>
		props.tournamentId === undefined
			? categorySchema()
			: withTournamentId(categorySchema());
	const fieldNames = () =>
		Object.keys(categorySchema().entries).filter(
			(name) => name !== "category" && name !== "images",
		);
	// a dynamic select starts on its first option, as the browser shows it
	const defaultValues = () => ({
		...Object.fromEntries(
			fieldNames().flatMap((name) => {
				const firstOption = props.fieldOptions[name]?.at(0);
				return firstOption ? [[name, firstOption.value]] : [];
			}),
		),
		...(props.tournamentId === undefined
			? {}
			: { tournamentId: props.tournamentId }),
	});

	return (
		<section class="stack md">
			<StepHeading
				title={t(`helpdesk:categories.${props.category}.name`)}
				icon={<HelpdeskCategoryIcon category={props.category} />}
			/>
			{props.category === "LINK_X_RANK" ? <XRankHowTo /> : null}
			{props.formNote ? (
				<FormMessage type="info" spaced={false}>
					{props.formNote}
				</FormMessage>
			) : null}
			<SendouForm
				schema={schema()}
				// the schema is picked by the category at runtime, so the two can't be typed to each other
				mutation={
					props.mutation as unknown as FormMutation<Record<string, unknown>>
				}
				defaultValues={defaultValues()}
				submitButtonText={t("helpdesk:form.send")}
				submitButtonTestId="helpdesk-send-button"
				fullWidth
			>
				<For each={fieldNames()}>
					{(name) => (
						<FormField name={name} options={props.fieldOptions[name]} />
					)}
				</For>
				<FormField name="images">
					{(fieldProps: CustomFieldRenderProps) => (
						<HelpdeskImagesFormField
							{...(fieldProps as CustomFieldRenderProps<string[]>)}
						/>
					)}
				</FormField>
				{props.showsSupporterPriority &&
				!ADMIN_ANSWERED_CATEGORIES.includes(props.category) ? (
					<SupporterPriorityNote />
				) : null}
			</SendouForm>
		</section>
	);
}

function SupporterPriorityNote() {
	const { t } = useTranslation(["helpdesk"]);

	return (
		<p
			class={styles.supporterPriority}
			data-testid="helpdesk-supporter-priority-note"
		>
			<Heart
				size={18}
				fill="currentColor"
				aria-hidden="true"
				class={styles.supporterPriorityIcon}
			/>
			{t("helpdesk:supporterPriority")}
		</p>
	);
}

function XRankHowTo() {
	const { t } = useTranslation(["helpdesk", "common"]);

	return (
		<FormMessage type="info" spaced={false}>
			<div class="stack sm">
				<span>{t("helpdesk:form.xRankHowTo")}</span>
				<ul class={styles.howTo}>
					<li>{t("common:xsearch.link.about.endPower")}</li>
					<li>{t("common:xsearch.link.about.notPeak")}</li>
					<li>{t("common:xsearch.link.about.wait")}</li>
				</ul>
			</div>
		</FormMessage>
	);
}

function StepHeading(props: {
	title: string;
	subtitle?: string;
	icon?: JSX.Element;
}) {
	return (
		<div class={styles.stepHeading}>
			{props.icon}
			<div>
				<h2 class={styles.stepTitle}>{props.title}</h2>
				{props.subtitle ? (
					<div class={styles.stepSubtitle}>{props.subtitle}</div>
				) : null}
			</div>
		</div>
	);
}
