import { ChevronLeft } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { type MetaFunction, useLoaderData, useNavigate } from "react-router";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { UserSearch } from "~/components/elements/UserSearch";
import { FormMessage } from "~/components/FormMessage";
import { Main } from "~/components/Main";
import { PageHeader } from "~/components/PageHeader";
import { FormField } from "~/form/FormField";
import { SendouForm } from "~/form/SendouForm";
import type { FormObjectSchema } from "~/form/types";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { HELPDESK_PAGE } from "~/utils/urls";
import { action } from "../actions/helpdesk.new.server";
import {
	HelpdeskCategoryIcon,
	type HelpdeskPickerEntry,
} from "../components/HelpdeskCategoryIcon";
import { HelpdeskListLink } from "../components/HelpdeskListLink";
import * as HelpdeskCategory from "../core/HelpdeskCategory";
import type * as HelpdeskPost from "../core/HelpdeskPost";
import {
	HELPDESK_POST,
	type HelpdeskCategory as HelpdeskCategoryName,
	type ReadBeforeAskingNote,
	SITE_HELPDESK_CATEGORIES,
} from "../helpdesk-constants";
import { helpdeskNewSearchParams } from "../helpdesk-search-params";
import { helpdeskNewPage } from "../helpdesk-urls";
import { loader } from "../loaders/helpdesk.new.server";
import styles from "./helpdesk.new.module.css";

export { action, loader };

export const meta: MetaFunction = (args) => {
	return metaTags({ title: "New helpdesk request", location: args.location });
};

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk", "user"],
};

export const shouldRevalidate = helpdeskNewSearchParams.shouldRevalidate;

const ReportUserDialog = React.lazy(() =>
	import("~/features/user-report/components/ReportUserDialog").then(
		(module) => ({ default: module.ReportUserDialog }),
	),
);

export default function HelpdeskNewPage() {
	const { t } = useTranslation(["helpdesk"]);
	const data = useLoaderData<typeof loader>();
	const [{ step, category }] = useSearchParamsTyped(helpdeskNewSearchParams);

	return (
		<Main halfWidth className="stack lg">
			<PageHeader title={t("helpdesk:title")} />
			{data.blockReason ? (
				<Blocked reason={data.blockReason} />
			) : category ? (
				<CategoryForm category={category} />
			) : step === "REPORT_USER" ? (
				<ReportUserStep />
			) : step === "READ" && data.note ? (
				<ReadBeforeAsking note={data.note} />
			) : (
				<CategoryPicker hasNote={data.note !== null} />
			)}
		</Main>
	);
}

function Blocked({ reason }: { reason: HelpdeskPost.NewPostBlockReason }) {
	const { t } = useTranslation(["helpdesk"]);

	return (
		<div className="stack md items-start">
			<FormMessage type="info" spaced={false}>
				{t(`helpdesk:blocked.${reason}`, {
					count: HELPDESK_POST.MAX_OPEN_POSTS_PER_SCOPE,
				})}
			</FormMessage>
			<LinkButton to={HELPDESK_PAGE} variant="outlined" size="small">
				{t("helpdesk:blocked.toList")}
			</LinkButton>
		</div>
	);
}

function ReadBeforeAsking({ note }: { note: ReadBeforeAskingNote }) {
	const { t } = useTranslation(["helpdesk"]);
	const navigate = useNavigate();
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
				onClick={() => navigate(helpdeskNewPage({ step: "CATEGORY" }))}
				testId="helpdesk-continue-button"
			>
				{t("helpdesk:readBefore.continue")}
			</SendouButton>
		</section>
	);
}

function CategoryPicker({ hasNote }: { hasNote: boolean }) {
	const { t } = useTranslation(["helpdesk"]);

	const entries: HelpdeskPickerEntry[] = [
		SITE_HELPDESK_CATEGORIES[0],
		"REPORT_USER",
		...SITE_HELPDESK_CATEGORIES.slice(1),
	];

	return (
		<section className="stack md">
			<StepHeading
				title={t("helpdesk:categoryPicker.title")}
				backTo={hasNote ? helpdeskNewPage() : undefined}
			/>
			<ul className={styles.categories}>
				{entries.map((entry) => (
					<li key={entry}>
						<HelpdeskListLink
							to={
								entry === "REPORT_USER"
									? helpdeskNewPage({ step: "REPORT_USER" })
									: helpdeskNewPage({ category: entry })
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
				backTo={helpdeskNewPage({ step: "CATEGORY" })}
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

function CategoryForm({ category }: { category: HelpdeskCategoryName }) {
	const { t } = useTranslation(["helpdesk", "common"]);
	const schema: FormObjectSchema = HelpdeskCategory.schemaOf(category);
	const fieldNames = Object.keys(schema.entries).filter(
		(name) => name !== "category",
	);

	return (
		<section className="stack md">
			<StepHeading
				title={t(`helpdesk:categories.${category}.name`)}
				icon={<HelpdeskCategoryIcon category={category} />}
				backTo={helpdeskNewPage({ step: "CATEGORY" })}
			/>
			{category === "LINK_X_RANK" ? <XRankHowTo /> : null}
			<SendouForm
				key={category}
				schema={schema}
				submitButtonText={t("helpdesk:form.send")}
				submitButtonTestId="helpdesk-send-button"
			>
				{fieldNames.map((name) => (
					<FormField key={name} name={name} />
				))}
			</SendouForm>
		</section>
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
	backTo,
}: {
	title: string;
	subtitle?: string;
	icon?: React.ReactNode;
	backTo?: string;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<div className={styles.stepHeading}>
			{backTo ? (
				<LinkButton
					to={backTo}
					variant="minimal"
					size="small"
					shape="square"
					icon={<ChevronLeft />}
					aria-label={t("common:actions.back")}
				/>
			) : null}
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
