import { Heart } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { BackLink } from "~/components/BackLink";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { UserSearch } from "~/components/elements/UserSearch";
import { FormMessage } from "~/components/FormMessage";
import { PageHeader } from "~/components/PageHeader";
import { FormField } from "~/form/FormField";
import { SendouForm } from "~/form/SendouForm";
import type {
	CustomFieldRenderProps,
	FormObjectSchema,
	SelectOption,
} from "~/form/types";
import { usePersistedMapState } from "~/modules/persisted-state/hooks";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import * as HelpdeskCategory from "../core/HelpdeskCategory";
import type * as HelpdeskPost from "../core/HelpdeskPost";
import {
	ADMIN_ANSWERED_CATEGORIES,
	HELPDESK_POST,
	type HelpdeskCategory as HelpdeskCategoryName,
	type ReadBeforeAskingNote,
} from "../helpdesk-constants";
import { readBeforeAskingPersisted } from "../helpdesk-persisted";
import { helpdeskNewSearchParams } from "../helpdesk-search-params";
import {
	HelpdeskCategoryIcon,
	type HelpdeskPickerEntry,
} from "./HelpdeskCategoryIcon";
import { HelpdeskImagesFormField } from "./HelpdeskImagesFormField";
import { HelpdeskListLink } from "./HelpdeskListLink";
import styles from "./HelpdeskNewPost.module.css";

type NewPageValues = Parameters<typeof helpdeskNewSearchParams.href>[1];

const ReportUserDialog = React.lazy(() =>
	import("~/features/user-report/components/ReportUserDialog").then(
		(module) => ({ default: module.ReportUserDialog }),
	),
);

/**
 * Filing a new post on a helpdesk, step by step: what it asks its users to read first (when it has a
 * note), the category, then the category's form, whose submit goes to the page's action. "Report a user"
 * among the entries opens the user report dialog instead of a form.
 */
export function HelpdeskNewPost({
	note,
	blockReason,
	entries,
	newPage,
	listPage,
	fieldOptions = {},
	formNote,
	showsSupporterPriority = false,
}: {
	/** `from` names who wrote the note, `readKey` remembers in this browser that the user read it. */
	note: (ReadBeforeAskingNote & { from: string; readKey: string }) | null;
	blockReason: HelpdeskPost.NewPostBlockReason | null;
	/** What the category picker offers, in order. */
	entries: HelpdeskPickerEntry[];
	/** The helpdesk's new post page with the step in its search params. */
	newPage: (values?: NewPageValues) => string;
	/** The helpdesk's page listing the user's posts. */
	listPage: string;
	/** Options of the forms' dynamic fields, by field name. */
	fieldOptions?: Record<string, SelectOption[]>;
	/** Told above every category's form, e.g. who else sees the request. */
	formNote?: string;
	/** Whether the form tells that supporters' requests are handled first. */
	showsSupporterPriority?: boolean;
}) {
	const { t } = useTranslation(["helpdesk"]);
	const [{ step, category: categoryParam }] = useSearchParamsTyped(
		helpdeskNewSearchParams,
	);
	const readNotes = usePersistedMapState(readBeforeAskingPersisted);
	const category =
		categoryParam && entries.includes(categoryParam) ? categoryParam : null;
	// read once per helpdesk, whichever step a link points to
	const mustReadNote = note !== null && !readNotes[note.readKey];

	const backTo =
		blockReason !== null || mustReadNote
			? listPage
			: category !== null || step === "REPORT_USER"
				? newPage()
				: listPage;

	return (
		<div className="stack lg">
			<PageHeader
				title={t("helpdesk:title")}
				back={<BackLink to={backTo} data-testid="helpdesk-back-link" />}
			/>
			{blockReason ? (
				<Blocked reason={blockReason} listPage={listPage} />
			) : mustReadNote ? (
				<ReadBeforeAsking note={note} />
			) : category ? (
				<CategoryForm
					category={category}
					fieldOptions={fieldOptions}
					formNote={formNote}
					showsSupporterPriority={showsSupporterPriority}
				/>
			) : step === "REPORT_USER" && entries.includes("REPORT_USER") ? (
				<ReportUserStep />
			) : (
				<CategoryPicker entries={entries} newPage={newPage} />
			)}
		</div>
	);
}

function Blocked({
	reason,
	listPage,
}: {
	reason: HelpdeskPost.NewPostBlockReason;
	listPage: string;
}) {
	const { t } = useTranslation(["helpdesk"]);

	return (
		<div className="stack md items-start">
			<FormMessage type="info" spaced={false}>
				{t(`helpdesk:blocked.${reason}`, {
					count: HELPDESK_POST.MAX_OPEN_POSTS_PER_SCOPE,
				})}
			</FormMessage>
			<LinkButton to={listPage} variant="outlined" size="small">
				{t("helpdesk:blocked.toList")}
			</LinkButton>
		</div>
	);
}

/** The note to read first; ticking it and continuing remembers it was read, showing the step the link pointed to. */
function ReadBeforeAsking({
	note,
}: {
	note: ReadBeforeAskingNote & { from: string; readKey: string };
}) {
	const { t } = useTranslation(["helpdesk"]);
	const [hasRead, setHasRead] = React.useState(false);

	return (
		<section className="stack md">
			<StepHeading
				title={t("helpdesk:readBefore.title")}
				subtitle={note.from}
			/>
			<div className={styles.note}>{note.text}</div>
			<label className={styles.confirm}>
				<input
					type="checkbox"
					checked={hasRead}
					onChange={(event) => setHasRead(event.target.checked)}
					data-testid="helpdesk-read-checkbox"
				/>
				{t("helpdesk:readBefore.confirm")}
			</label>
			<SendouButton
				isDisabled={!hasRead}
				className={styles.continue}
				onClick={() =>
					PersistedState.writeMapEntry(
						readBeforeAskingPersisted,
						note.readKey,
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

function CategoryPicker({
	entries,
	newPage,
}: {
	entries: HelpdeskPickerEntry[];
	newPage: (values?: NewPageValues) => string;
}) {
	const { t } = useTranslation(["helpdesk"]);

	return (
		<section className="stack md">
			<StepHeading title={t("helpdesk:categoryPicker.title")} />
			<ul className={styles.categories}>
				{entries.map((entry) => (
					<li key={entry}>
						<HelpdeskListLink
							to={
								entry === "REPORT_USER"
									? newPage({ step: "REPORT_USER" })
									: newPage({ category: entry })
							}
							icon={<HelpdeskCategoryIcon category={entry} />}
							title={t(`helpdesk:categories.${entry}.name`)}
							subtitle={t(`helpdesk:categories.${entry}.description`)}
						/>
					</li>
				))}
			</ul>
		</section>
	);
}

/** Picks the user to report, then hands over to the user report dialog, which files a user report instead of a post. */
function ReportUserStep() {
	const { t } = useTranslation(["helpdesk"]);
	const [user, setUser] = React.useState<{
		id: number;
		username: string;
	} | null>(null);
	const [searchKey, setSearchKey] = React.useState(0);

	const closeDialog = () => {
		setUser(null);
		setSearchKey((key) => key + 1);
	};

	return (
		<section className="stack md">
			<StepHeading
				title={t("helpdesk:categories.REPORT_USER.name")}
				icon={<HelpdeskCategoryIcon category="REPORT_USER" />}
			/>
			<UserSearch
				key={searchKey}
				label={t("helpdesk:reportUser.userToReport")}
				onChange={(picked) =>
					picked ? setUser({ id: picked.id, username: picked.name }) : null
				}
			/>
			{user ? (
				<React.Suspense fallback={null}>
					<ReportUserDialog
						userId={user.id}
						username={user.username}
						onClose={closeDialog}
					/>
				</React.Suspense>
			) : null}
		</section>
	);
}

function CategoryForm({
	category,
	fieldOptions,
	formNote,
	showsSupporterPriority,
}: {
	category: HelpdeskCategoryName;
	fieldOptions: Record<string, SelectOption[]>;
	formNote?: string;
	showsSupporterPriority: boolean;
}) {
	const { t } = useTranslation(["helpdesk", "common"]);
	const schema: FormObjectSchema = HelpdeskCategory.schemaOf(category);
	const fieldNames = Object.keys(schema.entries).filter(
		(name) => name !== "category" && name !== "images",
	);

	return (
		<section className="stack md">
			<StepHeading
				title={t(`helpdesk:categories.${category}.name`)}
				icon={<HelpdeskCategoryIcon category={category} />}
			/>
			{category === "LINK_X_RANK" ? <XRankHowTo /> : null}
			{formNote ? (
				<FormMessage type="info" spaced={false}>
					{formNote}
				</FormMessage>
			) : null}
			<SendouForm
				key={category}
				schema={schema}
				// a dynamic select starts on its first option, as the browser shows it
				defaultValues={Object.fromEntries(
					fieldNames.flatMap((name) => {
						const firstOption = fieldOptions[name]?.at(0);
						return firstOption ? [[name, firstOption.value]] : [];
					}),
				)}
				submitButtonText={t("helpdesk:form.send")}
				submitButtonTestId="helpdesk-send-button"
				fullWidth
			>
				{fieldNames.map((name) => (
					<FormField key={name} name={name} options={fieldOptions[name]} />
				))}
				<FormField name="images">
					{(props: CustomFieldRenderProps) => (
						<HelpdeskImagesFormField
							{...(props as CustomFieldRenderProps<string[]>)}
						/>
					)}
				</FormField>
				{showsSupporterPriority &&
				!ADMIN_ANSWERED_CATEGORIES.includes(category) ? (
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
			className={styles.supporterPriority}
			data-testid="helpdesk-supporter-priority-note"
		>
			<Heart
				size={18}
				fill="currentColor"
				aria-hidden
				className={styles.supporterPriorityIcon}
			/>
			{t("helpdesk:supporterPriority")}
		</p>
	);
}

function XRankHowTo() {
	const { t } = useTranslation(["helpdesk", "common"]);

	return (
		<FormMessage type="info" spaced={false}>
			<div className="stack sm">
				<span>{t("helpdesk:form.xRankHowTo")}</span>
				<ul className={styles.howTo}>
					<li>{t("common:xsearch.link.about.endPower")}</li>
					<li>{t("common:xsearch.link.about.notPeak")}</li>
					<li>{t("common:xsearch.link.about.wait")}</li>
				</ul>
			</div>
		</FormMessage>
	);
}

function StepHeading({
	title,
	subtitle,
	icon,
}: {
	title: string;
	subtitle?: string;
	icon?: React.ReactNode;
}) {
	return (
		<div className={styles.stepHeading}>
			{icon}
			<div>
				<h2 className={styles.stepTitle}>{title}</h2>
				{subtitle ? (
					<div className={styles.stepSubtitle}>{subtitle}</div>
				) : null}
			</div>
		</div>
	);
}
