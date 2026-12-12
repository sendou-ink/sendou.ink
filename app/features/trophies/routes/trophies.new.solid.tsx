// twin-of: trophies.new.tsx@16a98adef1c0
import type { JSX } from "@solidjs/web";
import type { RenderStats } from "picocad2-web";
import {
	createEffect,
	createMemo,
	createSignal,
	createUniqueId,
	For,
	Show,
} from "solid-js";
import { Alert } from "~/components/Alert";
import { Divider } from "~/components/Divider";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { OrganizationSearch } from "~/components/elements/OrganizationSearch";
import { SendouSelect, SendouSelectItem } from "~/components/elements/Select";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { UserSearch } from "~/components/elements/UserSearch";
import { FormMessage } from "~/components/FormMessage";
import {
	Check,
	Clipboard,
	Dot,
	Trash2,
	TriangleAlert,
	X,
} from "~/components/icons/lucide";
import { Label } from "~/components/Label";
import { Main } from "~/components/Main";
import { tournamentOrganizationPage } from "~/features/tournament-organization/tournament-organization-urls";
import type { CustomFieldRenderProps } from "~/form/FormField";
import { SendouForm } from "~/form/SendouForm";
import { useLoaderData } from "~/glue/matches";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useDebounce } from "~/hooks/useDebounce";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	navIconUrl,
	PICOCAD2_WEB_VIEWER_URL,
	SENDOU_INK_DISCORD_URL,
	TROPHIES_PAGE,
	userPage,
} from "~/utils/urls";
import {
	Trophy,
	TrophyContextProvider,
	useTrophiesUnsupported,
} from "../components/Trophy";
import { TrophyBackfill } from "../components/TrophyBackfill";
import {
	analyzeTrophyModel,
	mergePeakRenderStats,
	type TrophyModelAnalysis,
} from "../core/model-analysis";
import type {
	loader,
	NewTrophyLoaderData,
} from "../loaders/trophies.new.server";
import {
	TROPHY_APPROVALS_REQUIRED,
	TROPHY_DECLINE_REASON_MAX_LENGTH,
	TROPHY_MODEL_RECOMMENDED_MAX_DRAW_CALLS,
	TROPHY_MODEL_RECOMMENDED_MAX_EFFECTS,
	TROPHY_MODEL_RECOMMENDED_MAX_POLYS,
	TROPHY_PENDING_PER_USER_LIMIT,
} from "../trophies-constants";
import {
	createTrophyFormSchema,
	trophyActionSchema,
	updateTrophyFormSchema,
} from "../trophies-schemas";
import {
	compressTrophyModel,
	decompressTrophyModel,
	useProgressiveRender,
	useTrophyTermsAgreement,
} from "../trophies-utils";
import styles from "./trophies.new.module.css";

type TranslateFn = (key: string, options?: Record<string, unknown>) => string;

export const handle: SendouRouteHandle = {
	i18n: "trophies",
	breadcrumb: () => ({
		imgPath: navIconUrl("trophies"),
		href: TROPHIES_PAGE,
		type: "IMAGE",
	}),
};

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "New trophy",
		ogTitle: "Submit a new trophy",
		location: args.location,
		description: "Submit a new trophy for review.",
	});
};

export default function NewTrophyPage() {
	const { t } = useTranslation(["trophies"]);
	const data = useLoaderData<typeof loader>();
	// a plain getter: SendouTab first reads it in onSettled, where a compiled memo can't be created
	const isManageDisabled = () =>
		data.editableTrophies.length === 0 && data.backfillTrophies.length === 0;

	return (
		<Main halfWidth>
			<SendouTabs keepPanelsMounted>
				<SendouTabList>
					<SendouTab id="upload">{t("trophies:new.tabs.upload")}</SendouTab>
					<SendouTab id="manage" isDisabled={isManageDisabled()}>
						{t("trophies:new.tabs.manage")}
					</SendouTab>
					<SendouTab id="pending" number={data.pendingTrophies.length}>
						{t("trophies:new.tabs.pending")}
					</SendouTab>
					<SendouTab id="reviewed">{t("trophies:new.tabs.reviewed")}</SendouTab>
				</SendouTabList>
				<SendouTabPanel id="upload">
					{data.ownUnreviewedCount >= TROPHY_PENDING_PER_USER_LIMIT ? (
						<Alert variation="WARNING">
							{t("trophies:new.form.limitReached", {
								limit: TROPHY_PENDING_PER_USER_LIMIT,
							})}
						</Alert>
					) : (
						<TrophyTermsGate>
							{/* a new submission count remounts the form */}
							<For each={[data.ownUnreviewedCount]}>
								{() => <NewTrophyForm />}
							</For>
						</TrophyTermsGate>
					)}
				</SendouTabPanel>
				<SendouTabPanel id="manage">
					<div class="stack lg">
						{data.editableTrophies.length > 0 ? (
							<div class="stack md">
								<Divider smallText>{t("trophies:new.manage.update")}</Divider>
								{data.ownUnreviewedCount >= TROPHY_PENDING_PER_USER_LIMIT ? (
									<Alert variation="WARNING">
										{t("trophies:new.form.limitReached", {
											limit: TROPHY_PENDING_PER_USER_LIMIT,
										})}
									</Alert>
								) : (
									<For each={[data.ownUnreviewedCount]}>
										{() => <UpdateTrophySection />}
									</For>
								)}
							</div>
						) : null}
						{data.backfillTrophies.length > 0 ? (
							<div class="stack md">
								<Divider smallText>{t("trophies:new.manage.backfill")}</Divider>
								<TrophyBackfill
									trophies={data.backfillTrophies}
									series={data.backfillSeries}
								/>
							</div>
						) : null}
					</div>
				</SendouTabPanel>
				<SendouTabPanel id="pending">
					<TrophyList items={data.pendingTrophies} listKind="pending" />
				</SendouTabPanel>
				<SendouTabPanel id="reviewed">
					<TrophyList items={data.reviewedTrophies} listKind="reviewed" />
				</SendouTabPanel>
			</SendouTabs>
		</Main>
	);
}

function TrophyTermsGate(props: { children: JSX.Element }) {
	const { t } = useTranslation(["trophies"]);
	const { hasAgreedToTerms, agreeToTerms } = useTrophyTermsAgreement();

	return (
		<Show when={!hasAgreedToTerms()} fallback={props.children}>
			<div class={styles.terms}>
				<h2 class={styles.termsTitle}>{t("trophies:new.terms.title")}</h2>
				<p>{t("trophies:new.terms.intro")}</p>
				<div>
					<p class={styles.termsGroupTitle}>
						{t("trophies:new.terms.oneOff.title")}
					</p>
					<ul class={styles.termsList}>
						<li>{t("trophies:new.terms.trustedOrg")}</li>
						<li>{t("trophies:new.terms.oneOff.pastTournaments")}</li>
						<li>{t("trophies:new.terms.oneOff.projectedTeams")}</li>
						<li>{t("trophies:new.terms.oneOff.signedUpTeams")}</li>
					</ul>
				</div>
				<div>
					<p class={styles.termsGroupTitle}>
						{t("trophies:new.terms.series.title")}
					</p>
					<ul class={styles.termsList}>
						<li>{t("trophies:new.terms.trustedOrg")}</li>
						<li>{t("trophies:new.terms.series.consistentTeams")}</li>
					</ul>
				</div>
				<div>
					<p class={styles.termsDisclaimer}>
						{t("trophies:new.terms.disclaimer")}
					</p>
					<p>
						<Trans
							t={t as unknown as TranslateFn}
							i18nKey="trophies:new.terms.preApproval"
							components={{
								1: (text) => (
									<a
										href={SENDOU_INK_DISCORD_URL}
										target="_blank"
										rel="noopener noreferrer"
									>
										{text}
									</a>
								),
							}}
						/>
					</p>
				</div>
				<SendouButton class={styles.termsAgreeButton} onClick={agreeToTerms}>
					{t("trophies:new.terms.agree")}
				</SendouButton>
			</div>
		</Show>
	);
}

function NewTrophyForm() {
	const { t } = useTranslation(["trophies", "forms"]);
	const data = useLoaderData<typeof loader>();

	return (
		<SendouForm
			schema={createTrophyFormSchema}
			defaultValues={{ creatorId: data.currentUserId }}
		>
			{({ FormField }) => (
				<>
					<FormField name="name" />
					<FormField name="organizationId">
						{(fieldProps: CustomFieldRenderProps) => (
							<OrganizationField
								error={fieldProps.error}
								value={fieldProps.value as number | null}
								onChange={fieldProps.onChange}
							/>
						)}
					</FormField>
					<FormField name="creatorId">
						{(fieldProps: CustomFieldRenderProps) => (
							<UserField
								label={t("forms:labels.trophyCreator")}
								error={fieldProps.error}
								value={fieldProps.value as number | null}
								onChange={fieldProps.onChange}
							/>
						)}
					</FormField>
					<FormField name="model">
						{(fieldProps: CustomFieldRenderProps) => (
							<ModelField
								name={fieldProps.name}
								error={fieldProps.error}
								value={fieldProps.value as string}
								onChange={fieldProps.onChange}
							/>
						)}
					</FormField>
					<FormField name="description" />
				</>
			)}
		</SendouForm>
	);
}

function UpdateTrophySection() {
	const { t } = useTranslation(["trophies"]);
	const data = useLoaderData<typeof loader>();
	const [selectedId, setSelectedId] = createSignal<number | null>(null);

	const selectedTrophy = () =>
		data.editableTrophies.find((candidate) => candidate.id === selectedId());

	return (
		<div class={styles.updateContainer}>
			<SendouSelect
				label={t("trophies:new.update.selectLabel")}
				items={data.editableTrophies}
				search={{ placeholder: t("trophies:new.update.searchPlaceholder") }}
				selectedKey={selectedId()}
				onSelectionChange={(key) => setSelectedId(key as number)}
			>
				{(trophy) => (
					<SendouSelectItem id={trophy.id} textValue={trophy.name}>
						{trophy.name}
					</SendouSelectItem>
				)}
			</SendouSelect>
			<For
				each={selectedTrophy() ? [selectedTrophy()!] : []}
				keyed={(trophy) => trophy.id}
			>
				{(trophy) => <UpdateTrophyForm trophy={trophy()} />}
			</For>
		</div>
	);
}

function UpdateTrophyForm(props: {
	trophy: NewTrophyLoaderData["editableTrophies"][number];
}) {
	const { t } = useTranslation(["forms"]);

	return (
		<SendouForm
			schema={updateTrophyFormSchema}
			defaultValues={{
				targetTrophyId: props.trophy.id,
				name: props.trophy.name,
				model: decompressTrophyModel(props.trophy.model) ?? "",
				organizationId: props.trophy.organizationId,
				managerId: props.trophy.managerId,
				creatorId: props.trophy.creatorId,
				description: "",
			}}
		>
			{({ FormField }) => (
				<>
					<FormField name="name" />
					<FormField name="organizationId">
						{(fieldProps: CustomFieldRenderProps) => (
							<OrganizationField
								error={fieldProps.error}
								value={fieldProps.value as number | null}
								onChange={fieldProps.onChange}
							/>
						)}
					</FormField>
					<FormField name="managerId">
						{(fieldProps: CustomFieldRenderProps) => (
							<UserField
								label={t("forms:labels.trophyManager")}
								error={fieldProps.error}
								value={fieldProps.value as number | null}
								onChange={fieldProps.onChange}
							/>
						)}
					</FormField>
					<FormField name="creatorId">
						{(fieldProps: CustomFieldRenderProps) => (
							<UserField
								label={t("forms:labels.trophyCreator")}
								error={fieldProps.error}
								value={fieldProps.value as number | null}
								onChange={fieldProps.onChange}
							/>
						)}
					</FormField>
					<FormField name="model">
						{(fieldProps: CustomFieldRenderProps) => (
							<ModelField
								name={fieldProps.name}
								error={fieldProps.error}
								value={fieldProps.value as string}
								onChange={fieldProps.onChange}
							/>
						)}
					</FormField>
					<FormField name="description" />
				</>
			)}
		</SendouForm>
	);
}

function UserField(props: {
	label: string;
	error?: string;
	value: number | null;
	onChange: (value: number | null) => void;
}) {
	return (
		<div>
			<Label required>{props.label}</Label>
			<UserSearch
				initialUserId={props.value ?? undefined}
				onChange={(user) => props.onChange(user?.id ?? null)}
			/>
			{props.error ? (
				<FormMessage type="error">{props.error}</FormMessage>
			) : null}
		</div>
	);
}

function ModelField(props: {
	name: string;
	error?: string;
	value: string;
	onChange: (value: string) => void;
}) {
	const { t } = useTranslation(["forms", "trophies"]);
	// the value the preview was last built from, `null` until the first debounce settles
	const [settledValue, setSettledValue] = createSignal<string | null>(null);
	const preview = createMemo(() =>
		buildModelPreview(settledValue() ?? props.value),
	);
	const [peak, setPeak] = createSignal<{
		model: string;
		stats: RenderStats;
	} | null>(null);

	useDebounce(
		() => setSettledValue(props.value ?? ""),
		500,
		() => props.value,
	);

	const reportRenderStats = (stats: RenderStats) => {
		const model = preview().compressedModel;
		setPeak((prev) => {
			const previousStats = prev?.model === model ? prev.stats : null;
			const merged = mergePeakRenderStats(previousStats, stats);
			return merged === previousStats ? prev : { model, stats: merged };
		});
	};

	const peakStats = () => {
		const current = peak();
		return current?.model === preview().compressedModel ? current.stats : null;
	};

	return (
		<div>
			<Label for={props.name} required>
				{t("forms:labels.trophyModel")}
			</Label>
			<textarea
				id={props.name}
				class={styles.modelTextarea}
				value={props.value ?? ""}
				onInput={(e) => props.onChange(e.currentTarget.value)}
				spellcheck={false}
			/>
			<FormMessage type="info">
				{t("forms:bottomTexts.trophyModel")}
				<a
					href={PICOCAD2_WEB_VIEWER_URL}
					target="_blank"
					rel="noopener noreferrer"
				>
					{" "}
					PicoCAD2 Web Viewer
				</a>
			</FormMessage>
			{props.error ? (
				<FormMessage type="error">{props.error}</FormMessage>
			) : null}
			<Show when={preview().compressedModel}>
				{(compressedModel) => (
					<TrophyContextProvider>
						<TrophyThemePreviews
							model={compressedModel()}
							onRenderStats={reportRenderStats}
						/>
					</TrophyContextProvider>
				)}
			</Show>
			<ModelSpecs analysis={preview().analysis} peakStats={peakStats()} />
		</div>
	);
}

function TrophyThemePreviews(props: {
	model: string;
	onRenderStats: (stats: RenderStats) => void;
}) {
	const { t } = useTranslation(["trophies"]);
	const isUnsupported = useTrophiesUnsupported();

	return (
		<Show
			when={!isUnsupported()}
			fallback={
				<Alert variation="WARNING">
					{t("trophies:new.form.preview.unsupported")}
				</Alert>
			}
		>
			<div class={styles.previewThemes}>
				{(["light", "dark"] as const).map((theme) => (
					<div class={styles.previewTheme} data-theme={theme}>
						<span class={styles.previewThemeLabel}>
							{t(`trophies:new.form.preview.${theme}`)}
						</span>
						<Trophy model={props.model} preview tier={1} colorScheme={theme} />
						<Trophy
							model={props.model}
							onRenderStats={props.onRenderStats}
							colorScheme={theme}
							showAnimationProgress
						/>
					</div>
				))}
			</div>
		</Show>
	);
}

function buildModelPreview(model: string) {
	if (!model) return { compressedModel: "", analysis: null };

	return {
		compressedModel: compressTrophyModel(model),
		analysis: analyzeTrophyModel(model),
	};
}

function ModelSpecs(props: {
	analysis: TrophyModelAnalysis | null;
	peakStats: RenderStats | null;
}) {
	const { t } = useTranslation(["trophies"]);

	const enforcedStatus = (passes: boolean) =>
		props.analysis ? (passes ? "pass" : "fail") : null;
	const recommendedStatus = (withinLimit: boolean) =>
		props.analysis ? (withinLimit ? "pass" : "warn") : null;

	const drawCalls = () =>
		props.peakStats?.drawCalls ?? props.analysis?.drawCalls ?? 0;
	const polyCount = () =>
		props.peakStats?.polyCount ?? props.analysis?.polyCount ?? 0;

	return (
		<div class={styles.modelSpecs}>
			<div>
				<div class={styles.termsGroupTitle}>
					{t("trophies:new.specs.required")}
				</div>
				<ul class={styles.specList}>
					<SpecItem
						status={enforcedStatus(!!props.analysis?.cameraTargetCentered)}
					>
						{t("trophies:new.specs.cameraTarget")}
					</SpecItem>
					<SpecItem
						status={enforcedStatus(!!props.analysis?.backgroundIsAlpha)}
					>
						{t("trophies:new.specs.background")}
					</SpecItem>
					<SpecItem>{t("trophies:new.specs.centered")}</SpecItem>
					<SpecItem>{t("trophies:new.specs.zoom")}</SpecItem>
					<SpecItem>{t("trophies:new.specs.angles")}</SpecItem>
					<SpecItem>{t("trophies:new.specs.noStandaloneFlag")}</SpecItem>
					<SpecItem>{t("trophies:new.specs.noTrademarked")}</SpecItem>
				</ul>
			</div>
			<div>
				<div class={styles.termsGroupTitle}>
					{t("trophies:new.specs.recommended")}
				</div>
				<ul class={styles.specList}>
					<SpecItem
						status={recommendedStatus(
							drawCalls() <= TROPHY_MODEL_RECOMMENDED_MAX_DRAW_CALLS,
						)}
						detail={
							props.analysis
								? t("trophies:new.specs.currentValue", {
										value: drawCalls(),
									})
								: undefined
						}
					>
						{t("trophies:new.specs.drawCalls", {
							value: TROPHY_MODEL_RECOMMENDED_MAX_DRAW_CALLS,
						})}
					</SpecItem>
					<SpecItem
						status={recommendedStatus(
							polyCount() <= TROPHY_MODEL_RECOMMENDED_MAX_POLYS,
						)}
						detail={
							props.analysis
								? t("trophies:new.specs.currentValue", {
										value: polyCount(),
									})
								: undefined
						}
					>
						{t("trophies:new.specs.polys", {
							value: TROPHY_MODEL_RECOMMENDED_MAX_POLYS,
						})}
					</SpecItem>
					<SpecItem
						status={recommendedStatus(
							!!props.analysis &&
								props.analysis.effectsCount <=
									TROPHY_MODEL_RECOMMENDED_MAX_EFFECTS,
						)}
						detail={
							props.analysis
								? t("trophies:new.specs.currentValue", {
										value: props.analysis.effectsCount,
									})
								: undefined
						}
					>
						{t("trophies:new.specs.effects", {
							value: TROPHY_MODEL_RECOMMENDED_MAX_EFFECTS,
						})}
					</SpecItem>
				</ul>
			</div>
		</div>
	);
}

function SpecItem(props: {
	children: JSX.Element;
	status?: "pass" | "fail" | "warn" | null;
	detail?: string;
}) {
	return (
		<li class={styles.specItem}>
			{props.status === "pass" ? (
				<Check class={[styles.specIcon, styles.specIconPass].join(" ")} />
			) : props.status === "fail" ? (
				<X class={[styles.specIcon, styles.specIconFail].join(" ")} />
			) : props.status === "warn" ? (
				<TriangleAlert
					class={[styles.specIcon, styles.specIconWarn].join(" ")}
				/>
			) : (
				<Dot class={styles.specIcon} />
			)}
			<span>
				{props.children}
				{props.detail ? (
					<span class={styles.specDetail}> {props.detail}</span>
				) : null}
			</span>
		</li>
	);
}

function OrganizationField(props: {
	error?: string;
	value: number | null;
	onChange: (value: number | null) => void;
}) {
	const { t } = useTranslation(["forms"]);

	return (
		<div>
			<Label required>{t("forms:labels.trophyOrganization")}</Label>
			<OrganizationSearch
				initialOrganizationId={props.value ?? undefined}
				onChange={(org) => props.onChange(org?.id ?? null)}
			/>
			{props.error ? (
				<FormMessage type="error">{props.error}</FormMessage>
			) : null}
		</div>
	);
}

function TrophyList(props: {
	items: NewTrophyLoaderData["pendingTrophies"];
	listKind: "pending" | "reviewed";
}) {
	const { t } = useTranslation(["trophies"]);
	const data = useLoaderData<typeof loader>();
	const visibleCount = useProgressiveRender(
		() => props.items.length,
		() => props.listKind,
	);

	return (
		<Show
			when={props.items.length > 0}
			fallback={
				<Alert>
					{props.listKind === "pending"
						? t("trophies:new.pending.empty")
						: t("trophies:new.reviewed.empty")}
				</Alert>
			}
		>
			<TrophyContextProvider>
				<div class={styles.pendingList}>
					<For each={props.items} keyed={(item) => item.id}>
						{(item, i) => (
							<TrophyListRow
								pending={item()}
								currentUserId={data.currentUserId}
								canReview={data.canReview}
								deferred={i() >= visibleCount()}
							/>
						)}
					</For>
				</div>
			</TrophyContextProvider>
		</Show>
	);
}

function TrophyListRow(props: {
	pending: NewTrophyLoaderData["pendingTrophies"][number];
	currentUserId: number;
	canReview: boolean;
	deferred: boolean;
}) {
	const { t } = useTranslation(["trophies", "common"]);
	const { submit, state } = useActionSubmit(trophyActionSchema);

	const isOwner = () => props.pending.submitterUserId === props.currentUserId;
	const isDeclined = () => props.pending.declinedAt !== null;
	const isAccepted = () => props.pending.acceptedAt !== null;
	const isReviewed = () => isDeclined() || isAccepted();
	const alreadyApproved = () =>
		props.pending.approvals.some((a) => a.userId === props.currentUserId);

	const handleDelete = () => {
		submit("DELETE", { pendingTrophyId: props.pending.id });
	};

	const handleApprove = () => {
		submit("APPROVE", { pendingTrophyId: props.pending.id });
	};

	const [previewOpen, setPreviewOpen] = createSignal(false);

	const analysis = createMemo(() =>
		analyzeTrophyModel(decompressTrophyModel(props.pending.model) ?? ""),
	);

	const [peakStats, setPeakStats] = createSignal<RenderStats | null>(null);
	const reportRenderStats = (stats: RenderStats) =>
		setPeakStats((prev) => mergePeakRenderStats(prev, stats));

	const drawCalls = () => peakStats()?.drawCalls ?? analysis()?.drawCalls ?? 0;
	const polyCount = () => peakStats()?.polyCount ?? analysis()?.polyCount ?? 0;

	return (
		<div class={styles.pendingItem} data-testid="pending-trophy">
			<button
				type="button"
				class={styles.trophyPreviewButton}
				onClick={() => setPreviewOpen(true)}
			>
				<Trophy model={props.pending.model} preview deferred={props.deferred} />
			</button>
			<SendouDialog
				heading={props.pending.name}
				isOpen={previewOpen()}
				onClose={() => setPreviewOpen(false)}
				showCloseButton
			>
				<TrophyThemePreviews
					model={props.pending.model}
					onRenderStats={reportRenderStats}
				/>
				<Show when={analysis()}>
					{(currentAnalysis) => (
						<TrophyRenderStats
							analysis={currentAnalysis()}
							drawCalls={drawCalls()}
							polyCount={polyCount()}
							class="mt-4"
						/>
					)}
				</Show>
			</SendouDialog>
			<div class={styles.pendingMain}>
				<div class={styles.pendingHeader}>
					{props.pending.target ? (
						<span class={styles.editingBadge}>
							{t("trophies:new.update.editing")}
						</span>
					) : null}
					{props.pending.target &&
					props.pending.submitterUserId !== props.pending.target.managerId ? (
						<span class={styles.notManagerBadge}>
							{t("trophies:new.pending.notFromManager")} (
							{props.pending.submitterUsername})
						</span>
					) : null}
					<span class={styles.pendingName}>{props.pending.name}</span>
					<span class={styles.pendingMeta}>
						{props.pending.manager ? (
							<a href={userPage({ id: props.pending.manager.id })}>
								{props.pending.manager.username}
							</a>
						) : props.pending.submitterUserId ? (
							<a href={userPage({ id: props.pending.submitterUserId })}>
								{props.pending.submitterUsername}
							</a>
						) : (
							props.pending.submitterUsername
						)}
						<Show
							when={
								props.pending.creator &&
								props.pending.creator.id !==
									(props.pending.manager?.id ?? props.pending.submitterUserId)
									? props.pending.creator
									: undefined
							}
						>
							{(creator) => (
								<>
									{" • "}
									<Trans
										t={t as unknown as TranslateFn}
										i18nKey="trophies:details.createdBy"
										values={{ name: creator().username }}
										components={{
											1: (text) => (
												<a href={userPage({ id: creator().id })}>{text}</a>
											),
										}}
									/>
								</>
							)}
						</Show>
						{props.pending.organizationName ? (
							<>
								{" • "}
								{props.pending.organizationSlug ? (
									<a
										href={tournamentOrganizationPage({
											organizationSlug: props.pending.organizationSlug,
										})}
									>
										{props.pending.organizationName}
									</a>
								) : (
									props.pending.organizationName
								)}
							</>
						) : null}
					</span>
				</div>
				<Show when={analysis()}>
					{(currentAnalysis) => (
						<TrophyRenderStats
							analysis={currentAnalysis()}
							drawCalls={drawCalls()}
							polyCount={polyCount()}
						/>
					)}
				</Show>
				<Show when={props.pending.target}>
					{(target) => (
						<PendingTrophyDiff pending={props.pending} target={target()} />
					)}
				</Show>
				{props.pending.description ? (
					<div class={styles.pendingDescription}>
						{props.pending.description}
					</div>
				) : null}
				{props.pending.approvals.length > 0 && !isDeclined() ? (
					<div class={styles.accepted}>
						<p>
							{t("trophies:new.pending.approvalProgress", {
								current: props.pending.approvals.length,
								required: TROPHY_APPROVALS_REQUIRED,
							})}
						</p>
						<p>
							{props.canReview
								? `(${props.pending.approvals.map((a) => a.username).join(", ")})`
								: ""}
						</p>
					</div>
				) : null}
				{isDeclined() ? (
					<div class={styles.declined}>
						<p>
							{props.pending.declinedByUsername
								? t("trophies:new.pending.declinedBy", {
										name: props.pending.declinedByUsername,
									})
								: t("trophies:new.pending.declined")}
						</p>
						<div>{props.pending.declineReason}</div>
					</div>
				) : null}
				<div class={styles.pendingActions}>
					{props.canReview && !isReviewed() ? (
						<>
							<SendouButton
								size="small"
								onClick={handleApprove}
								isDisabled={state() !== "idle" || alreadyApproved()}
							>
								{alreadyApproved()
									? t("trophies:new.pending.approved")
									: t("trophies:new.pending.approve")}
							</SendouButton>
							<DeclineButton pendingTrophyId={props.pending.id} />
							<SendouButton
								variant="outlined"
								size="small"
								shape="square"
								icon={<Clipboard size={16} />}
								onClick={() =>
									navigator.clipboard.writeText(
										decompressTrophyModel(props.pending.model ?? "{}") ?? "",
									)
								}
							/>
						</>
					) : null}
					{isOwner() || props.canReview ? (
						<SendouButton
							variant="minimal-destructive"
							size="small"
							shape="square"
							onClick={handleDelete}
							isDisabled={state() !== "idle"}
							icon={<Trash2 size={16} />}
						/>
					) : null}
				</div>
			</div>
		</div>
	);
}

function TrophyRenderStats(props: {
	analysis: TrophyModelAnalysis;
	drawCalls: number;
	polyCount: number;
	class?: string;
}) {
	const { t } = useTranslation(["trophies"]);

	return (
		<div class={[styles.pendingSpecs, props.class]}>
			<span
				class={
					props.drawCalls > TROPHY_MODEL_RECOMMENDED_MAX_DRAW_CALLS
						? styles.pendingSpecsWarn
						: ""
				}
			>
				{t("trophies:new.specs.stats.drawCalls", {
					value: props.drawCalls,
				})}
			</span>
			<span
				class={
					props.polyCount > TROPHY_MODEL_RECOMMENDED_MAX_POLYS
						? styles.pendingSpecsWarn
						: ""
				}
			>
				{t("trophies:new.specs.stats.polys", {
					value: props.polyCount,
				})}
			</span>
			<span
				class={
					props.analysis.effectsCount > TROPHY_MODEL_RECOMMENDED_MAX_EFFECTS
						? styles.pendingSpecsWarn
						: ""
				}
			>
				{t("trophies:new.specs.stats.effects", {
					value: props.analysis.effectsCount,
				})}
			</span>
			{!props.analysis.cameraTargetCentered ? (
				<span class={styles.pendingSpecsError}>
					{t("trophies:new.specs.stats.cameraTargetOff")}
				</span>
			) : null}
			{!props.analysis.backgroundIsAlpha ? (
				<span class={styles.pendingSpecsError}>
					{t("trophies:new.specs.stats.backgroundNotAlpha")}
				</span>
			) : null}
		</div>
	);
}

function DeclineButton(props: { pendingTrophyId: number }) {
	const { t } = useTranslation(["trophies"]);
	const [isOpen, setIsOpen] = createSignal(false);
	const [reason, setReason] = createSignal("");
	const { submit, fetcher } = useActionSubmit(trophyActionSchema);
	const id = createUniqueId();

	const declined = createMemo(
		() => fetcher.state() === "idle" && fetcher.data() === null,
	);

	// the action answers null once the decline went through
	createEffect(declined, (isDeclined) => {
		if (!isDeclined) return;

		setIsOpen(false);
		setReason("");
	});

	return (
		<>
			<SendouButton
				variant="outlined-destructive"
				size="small"
				onClick={() => setIsOpen(true)}
			>
				{t("trophies:new.pending.decline")}
			</SendouButton>
			{isOpen() ? (
				<SendouDialog
					heading={t("trophies:new.pending.declineHeading")}
					isOpen={isOpen()}
					onClose={() => setIsOpen(false)}
					showCloseButton
				>
					<form
						method="post"
						class={styles.dialogForm}
						onSubmit={(e) => {
							e.preventDefault();
							submit("DECLINE", {
								pendingTrophyId: props.pendingTrophyId,
								reason: reason(),
							});
						}}
					>
						<div>
							<Label
								for={id}
								required
								valueLimits={{
									current: reason().length,
									max: TROPHY_DECLINE_REASON_MAX_LENGTH,
								}}
							>
								{t("trophies:new.pending.declineReason")}
							</Label>
							<textarea
								id={id}
								value={reason()}
								onInput={(e) => setReason(e.currentTarget.value)}
								maxlength={TROPHY_DECLINE_REASON_MAX_LENGTH}
								required
							/>
						</div>
						<SendouButton
							type="submit"
							variant="destructive"
							isDisabled={!reason().trim() || fetcher.state() !== "idle"}
						>
							{t("trophies:new.pending.decline")}
						</SendouButton>
					</form>
				</SendouDialog>
			) : null}
		</>
	);
}

function PendingTrophyDiff(props: {
	pending: NewTrophyLoaderData["pendingTrophies"][number];
	target: NonNullable<NewTrophyLoaderData["pendingTrophies"][number]["target"]>;
}) {
	const { t } = useTranslation(["trophies", "forms"]);

	const changedFields = createMemo(() => {
		const pending = props.pending;
		const target = props.target;
		const newManagerId = pending.managerId ?? pending.submitterUserId;
		const newManagerName =
			pending.manager?.username ?? pending.submitterUsername ?? "?";

		const fields: Array<{
			label: string;
			oldValue: string;
			newValue: string;
			changed: boolean;
		}> = [
			{
				label: t("forms:labels.trophyName"),
				oldValue: target.name,
				newValue: pending.name,
				changed: target.name !== pending.name,
			},
			{
				label: t("forms:labels.trophyOrganization"),
				oldValue: target.organizationName ?? "—",
				newValue: pending.organizationName ?? "—",
				changed: target.organizationId !== pending.organizationId,
			},
			{
				label: t("forms:labels.trophyManager"),
				oldValue: target.managerUsername ?? "—",
				newValue: newManagerName,
				changed: target.managerId !== newManagerId,
			},
			{
				label: t("forms:labels.trophyCreator"),
				oldValue: target.creatorUsername ?? "—",
				newValue: pending.creator?.username ?? target.creatorUsername ?? "—",
				changed:
					pending.creatorId !== null && target.creatorId !== pending.creatorId,
			},
			{
				label: t("forms:labels.trophyModel"),
				oldValue: "-----",
				newValue: "-----",
				changed: target.model !== pending.model,
			},
		];

		return fields.filter((field) => field.changed);
	});

	return (
		<Show when={changedFields().length > 0}>
			<div class={styles.diffGrid}>
				<div class={styles.diffHeader}>{t("trophies:new.update.before")}</div>
				<div class={styles.diffHeader}>{t("trophies:new.update.after")}</div>
				<For each={changedFields()} keyed={(field) => field.label}>
					{(field) => (
						<>
							<div class={styles.diffField}>
								<span class={styles.diffLabel}>{field().label}</span>
								<span class={[styles.diffValue, styles.diffOld]}>
									{field().oldValue}
								</span>
							</div>
							<div class={styles.diffField}>
								<span class={styles.diffLabel}>{field().label}</span>
								<span class={styles.diffValue}>{field().newValue}</span>
							</div>
						</>
					)}
				</For>
			</div>
		</Show>
	);
}
