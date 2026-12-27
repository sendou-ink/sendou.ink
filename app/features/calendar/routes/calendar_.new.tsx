import { useIsRouting, useLocation, useNavigate } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { addMilliseconds, roundToNearestHours } from "date-fns";
import { isShallowEqual } from "remeda";
import {
	createEffect,
	createMemo,
	createUniqueId,
	For,
	Loading,
	latest,
	lazy,
	Match,
	Show,
	Switch,
} from "solid-js";
import { Alert } from "~/components/Alert";
import { SendouButton } from "~/components/elements/Button";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouSection } from "~/components/elements/Section";
import { FormMessage } from "~/components/FormMessage";
import { ModeImage } from "~/components/Image";
import {
	CircleCheck,
	SquareArrowOutUpRight,
	Trash,
} from "~/components/icons/lucide";
import { Label } from "~/components/Label";
import { LocaleTime } from "~/components/LocaleTime";
import { Main } from "~/components/Main";
import { useMapPoolQuickFill } from "~/components/MapPoolPicker";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import * as TeamPick from "~/features/tournament/core/TeamPick";
import type {
	TeamPickPool,
	TournamentMapPickingStyle,
} from "~/features/tournament/tournament-constants";
import { type CustomFieldRenderProps, FormField } from "~/form/FormField";
import { getFormFieldMetadata } from "~/form/fields";
import { existingImage } from "~/form/image-field";
import {
	FormStep,
	SendouForm,
	useFormFieldContext,
	useFormSteps,
	useFormValue,
	useFormWallClockZone,
} from "~/form/SendouForm";
import type { AddressSearchFieldOptions, SelectOption } from "~/form/types";
import { errorMessageId } from "~/form/utils";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useMetaTags } from "~/hooks/useMetaTags";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import { rankedModesShort } from "~/modules/in-game-lists/modes";
import type { ModeShort } from "~/modules/in-game-lists/types";
import { useHasRole } from "~/modules/permissions/hooks";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import {
	databaseTimestampToDate,
	localTimeZone,
	zonesReadSameClock,
} from "~/utils/dates";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { TIMEZONES } from "~/utils/timezones";
import {
	CALENDAR_NEW_PAGE,
	CREATING_TOURNAMENT_DOC_LINK,
	FAQ_PAGE,
} from "~/utils/urls";
import * as mutations from "../api/calendar-event-mutations";
import type { EventFormData } from "../api/calendar-event-queries";
import * as queries from "../api/calendar-event-queries";
import { EventFormContext, useEventForm } from "../calendar-hooks";
import styles from "../calendar-new.module.css";
import {
	calendarNewBaseSchema,
	calendarNewSchema,
	customTeamPickPool,
	type FilledVenueName,
	type TeamPickCountsFormValue,
	TOURNAMENT_FORM_STEPS,
	teamPickSettingsFromFormValues,
	tournamentTagsField,
	valuesMovedWithStartTime,
	venueNameAfterAddressPick,
	venueTimeZoneFromFormValues,
} from "../calendar-new-schemas";
import {
	type BracketFormValue,
	defaultBracketsFormValues,
	progressionToFormValues,
	shiftBracketStartTimes,
} from "../calendar-progression-form";
import { calendarNewSearchParams } from "../calendar-search-params";
import { BracketProgressionBuilder } from "../components/BracketProgressionBuilder";
import { VenueTimeNotice } from "../components/VenueTimeNotice";
import * as CalendarEvent from "../core/CalendarEvent";

export const route = defineFileRoute("/calendar/new", {
	preload: ({ location }) => {
		void queries.eventForm(
			calendarNewSearchParams.parse(new URLSearchParams(location.search)),
		);
	},
});

const Trophy = lazy(() => import("~/features/trophies/components/Trophy"), {
	export: "Trophy",
});

export const handle: SendouRouteHandle = {
	i18n: ["calendar", "game-misc", "tournament"],
};

const TIMEZONE_OPTIONS: SelectOption[] = TIMEZONES.map((timezone) => ({
	value: timezone,
	label: timezone,
}));

/** The switches the review step lists when on, in the order of the form. */
const REVIEWED_TOGGLES = [
	"requireInGameNames",
	"isInvitational",
	"enableSubs",
	"autonomousSubs",
	"helpdeskEnabled",
	"isRanked",
	"isLeague",
	"isTest",
	"isDraft",
] as const satisfies Array<keyof typeof calendarNewBaseSchema.entries>;

export default function CalendarNewEventPage() {
	const isCalendarEventAdder = useHasRole("CALENDAR_EVENT_ADDER");
	const searchParams = useLocationSearchParams(calendarNewSearchParams);
	const data = createMemo(() => queries.eventForm(searchParams()));

	useMetaTags(() => {
		const what = data().isAddingTournament ? "tournament" : "calendar event";

		return { title: data().eventToEdit ? `Editing ${what}` : `New ${what}` };
	});

	return (
		<EventFormContext value={data}>
			<CalendarNewEventPageContent
				isCalendarEventAdder={isCalendarEventAdder()}
			/>
		</EventFormContext>
	);
}

function CalendarNewEventPageContent(props: { isCalendarEventAdder: boolean }) {
	const { t } = useTranslation(["calendar", "common"]);
	const data = useEventForm();

	return (
		<Switch
			fallback={
				<Main
					halfWidth={!data().isAddingTournament}
					bigger={data().isAddingTournament}
				>
					<div class="stack md">
						<div class="stack horizontal md items-center">
							<h1 class="text-lg">{t(pageTitleKey(data()))}</h1>
							{data().isAddingTournament ? (
								<a
									href={CREATING_TOURNAMENT_DOC_LINK}
									class={styles.helpLink}
									target="_blank"
									rel="noopener noreferrer"
								>
									{t("calendar:newTournament.help")}
									<SquareArrowOutUpRight class={styles.helpLinkIcon} />
								</a>
							) : null}
						</div>
						<SendouForm
							schema={calendarNewSchema}
							mutation={mutations.saveEvent}
							defaultValues={defaultValuesOf(data())}
							submitButtonTestId="submit-button"
							submitButtonText={
								data().eventToEdit
									? t("common:actions.saveChanges")
									: data().isAddingTournament
										? t("calendar:newTournament.create")
										: undefined
							}
							fullWidth
							steps={
								data().isAddingTournament ? TOURNAMENT_FORM_STEPS : undefined
							}
							submitOnEveryStep={Boolean(data().eventToEdit)}
							timeZone={venueTimeZoneFromFormValues}
						>
							{data().isAddingTournament ? (
								<TournamentSteps />
							) : (
								<CalendarEventFields />
							)}
						</SendouForm>
					</div>
				</Main>
			}
		>
			<Match when={!data().eventToEdit && !props.isCalendarEventAdder}>
				<Main halfWidth class="stack items-center">
					<Alert variation="WARNING">
						You can't add a new event at this time (Discord account too young)
					</Alert>
				</Main>
			</Match>
			<Match
				when={
					!data().eventToEdit &&
					data().isAddingTournament &&
					data().organizations.length === 0
				}
			>
				<Main halfWidth class="stack items-center">
					<Alert variation="WARNING">
						No permissions to add tournaments. Tournaments can be added by
						Patreon supporters and established TO&apos;s. See{" "}
						<a href={FAQ_PAGE}>FAQ</a> for more info.
					</Alert>
				</Main>
			</Match>
		</Switch>
	);
}

function CopyTournamentPicker() {
	const { t } = useTranslation(["calendar"]);
	const data = useEventForm();
	const navigate = useNavigate();
	const isRouting = useIsRouting();
	const location = useLocation();
	const [eventId, setEventId] = createSeededSignal(() => {
		const eventToCopy = data().eventToCopy;

		return eventToCopy &&
			data().recentTournaments?.some(
				(event) => event.id === eventToCopy.eventId,
			)
			? String(eventToCopy.eventId)
			: "";
	});
	const id = createUniqueId();
	const { formatter } = useDateTimeFormat({
		month: "numeric",
		day: "numeric",
	});

	// the in-flight navigation's target
	const isCopying = () =>
		isRouting() &&
		calendarNewSearchParams.parse(
			new URLSearchParams(latest(() => location.search)),
		).copyEventId !== null;

	return (
		<Show when={(data().recentTournaments?.length ?? 0) > 0}>
			<SendouSection gap="lg" title={t("calendar:newTournament.copy")}>
				<div class="stack sm">
					<label for={id}>{t("calendar:newTournament.copyLabel")}</label>
					<div class="stack horizontal sm flex-wrap">
						<select
							id={id}
							value={eventId()}
							onChange={(event) => setEventId(event.currentTarget.value)}
						>
							<option value="" selected={eventId() === ""}>
								{t("calendar:newTournament.copyPlaceholder")}
							</option>
							<For each={data().recentTournaments ?? []}>
								{(event) => (
									<option
										value={event.id}
										selected={eventId() === String(event.id)}
									>
										{event.name} ({formatter().format(event.startsAt) ?? ""})
									</option>
								)}
							</For>
						</select>
						<SendouButton
							variant="outlined"
							isDisabled={!eventId()}
							isPending={isCopying()}
							testId="use-template-button"
							onClick={() =>
								navigate(
									calendarNewSearchParams.href(CALENDAR_NEW_PAGE, {
										copyEventId: Number(eventId()),
									}),
								)
							}
						>
							{t("calendar:newTournament.copyButton")}
						</SendouButton>
					</div>
					<Show
						when={data().eventToCopy}
						fallback={
							<FormMessage type="info">
								{t("calendar:newTournament.copyInfo")}
							</FormMessage>
						}
					>
						{(eventToCopy) => (
							<FormMessage type="info" class={styles.copiedMessage}>
								<CircleCheck class={styles.copiedIcon} aria-hidden="true" />
								<span>
									<Trans
										t={t as (key: string) => string}
										i18nKey="calendar:newTournament.copied"
										values={{ name: eventToCopy().name }}
										components={{ name: (text) => <b>{text}</b> }}
									/>
								</span>
							</FormMessage>
						)}
					</Show>
				</div>
			</SendouSection>
		</Show>
	);
}

function CalendarEventFields() {
	const data = useEventForm();
	const organizationOptions = useOrganizationOptions();
	const mapPoolQuickFill = useMapPoolQuickFill();

	return (
		<div class="stack md">
			<FormField name="name" />
			<DescriptionField isTournament={false} />
			{data().organizations.length > 0 ? (
				<FormField name="organizationId" options={organizationOptions()} />
			) : null}
			<VenueFields />
			<FormField name="date" />
			<FormField name="bracketUrl" required />
			<FormField name="discordInviteCode" />
			<FormField name="tags" />
			{data().badgeOptions.length > 0 ? (
				<FormField name="badges" options={data().badgeOptions} />
			) : null}
			<FormField name="pool" options={{ quickFill: mapPoolQuickFill() }} />
		</div>
	);
}

function TournamentSteps() {
	const { t } = useTranslation(["calendar", "forms"]);
	const data = useEventForm();
	const form = useFormFieldContext();
	const organizationOptions = useOrganizationOptions();
	const isInvitationalValue = useFormValue("isInvitational");
	const helpdeskEnabled = useFormValue("helpdeskEnabled");
	const startTime = useFormValue("startTime");

	const isEditing = () => Boolean(data().eventToEdit);
	const isInvitational = () => Boolean(isInvitationalValue());

	// the form holds the new start time already when the field reports it, so the one before is kept here
	let previousStartTime: unknown;
	createEffect(
		() => startTime(),
		(value) => {
			previousStartTime = value;
		},
	);

	const keepDistancesToStart = (newStartTime: unknown) => {
		const values = form.values();
		const moved = valuesMovedWithStartTime({
			previousStartTime,
			newStartTime,
			regClosesAt: values.regClosesAt,
			brackets: values.brackets as BracketFormValue[],
		});
		previousStartTime = newStartTime;
		if (!moved) return;

		form.setValue("regClosesAt", moved.regClosesAt);
		form.setValue("brackets", moved.brackets);
	};

	return (
		<>
			<FormStep name="basics">
				<div class={styles.stepColumn}>
					{isEditing() ? null : <CopyTournamentPicker />}
					<FormField name="name" autoFocus={Boolean(data().eventToCopy)} />
					<VenueFields />
					<FormField
						name="startTime"
						required
						onValueChange={keepDistancesToStart}
					/>
					{isInvitational() ? null : <FormField name="regClosesAt" />}
					{data().organizations.length > 0 ? (
						<FormField name="organizationId" options={organizationOptions()} />
					) : null}
					<DescriptionField isTournament />
					<FormField name="rules" />
					<FormField name="avatarImgId" />
					<FormField name="discordInviteCode" />
					<FormField name="tags" field={tournamentTagsField} />
				</div>
			</FormStep>

			<FormStep name="teams">
				<div class={styles.stepColumn}>
					<SendouSection
						gap="lg"
						title={t("calendar:newTournament.section.rosters")}
					>
						<div class="stack md">
							<MemberCountFields />
							<FormField name="requireInGameNames" />
						</div>
					</SendouSection>
					<SendouSection
						gap="lg"
						title={t("calendar:newTournament.section.registrationAndSubs")}
					>
						<div class="stack md">
							<FormField name="isInvitational" />
							{isInvitational() ? null : <FormField name="enableSubs" />}
							<FormField name="autonomousSubs" />
						</div>
					</SendouSection>
					<SendouSection
						gap="lg"
						title={t("calendar:newTournament.section.helpdesk")}
					>
						<div class="stack md">
							<FormField name="helpdeskEnabled" />
							{helpdeskEnabled() ? (
								<FormField name="helpdeskReadBeforeAsking" />
							) : null}
						</div>
					</SendouSection>
					<SendouSection
						gap="lg"
						title={t("calendar:newTournament.section.typeAndVisibility")}
					>
						<div class="stack md">
							<FormField name="isRanked" />
							<FormField name="isLeague" />
							{isEditing() ? null : <FormField name="isTest" />}
							<DraftField />
						</div>
					</SendouSection>
				</div>
			</FormStep>

			<FormStep name="maps">
				<div class={[styles.stepColumn, styles.stepColumnWide]}>
					<SendouSection gap="lg" title={t("forms:steps.tournament.maps")}>
						<div class="stack md">
							<TournamentMapsFields />
						</div>
					</SendouSection>
				</div>
			</FormStep>

			<FormStep name="format">
				<BracketProgressionBuilder isInvitational={isInvitational()} />
			</FormStep>

			<FormStep name="prizes">
				<div class={styles.stepColumn}>
					<SendouSection
						gap="lg"
						title={t("calendar:newTournament.section.prizes")}
					>
						<PrizeFields />
					</SendouSection>
					<TournamentReview />
				</div>
			</FormStep>
		</>
	);
}

function useOrganizationOptions() {
	const data = useEventForm();

	return () =>
		data()
			.organizations.filter(
				(org): org is Exclude<EventFormData["organizations"][number], string> =>
					typeof org !== "string",
			)
			.map((org) => ({ value: String(org.id), label: org.name }));
}

type ReviewItem = string | { startTime: Date };

type FieldName = keyof typeof calendarNewBaseSchema.entries;

/** What the earlier steps were filled with, each with a way back to its step. */
function TournamentReview() {
	const { t } = useTranslation(["calendar", "forms", "common"]);
	const data = useEventForm();
	const { steps, goToStep } = useFormSteps();
	const wallClockZone = useFormWallClockZone();
	const organizationOptions = useOrganizationOptions();
	const name = useFormValue("name");
	const startTime = useFormValue("startTime");
	const organizationId = useFormValue("organizationId");
	const isLan = useFormValue("isLan");
	const venueName = useFormValue("venueName");
	const minMembersPerTeam = useFormValue("minMembersPerTeam");
	const isInvitational = useFormValue("isInvitational");
	const toggles = REVIEWED_TOGGLES.map((fieldName) => ({
		fieldName,
		isEnabled: useFormValue(fieldName),
	}));
	const mapPickingStyle = useFormValue("mapPickingStyle");
	const pool = useFormValue("pool");
	const brackets = useFormValue("brackets");

	const fieldLabel = (fieldName: FieldName) => {
		const metadata = getFormFieldMetadata(
			calendarNewBaseSchema.entries[fieldName],
		);
		const label = metadata && "label" in metadata ? metadata.label : undefined;
		return label ? t(label as never) : fieldName;
	};

	// a memo per step reading only its own fields: the review is mounted while the other steps are typed in
	const summaries: Record<string, () => ReviewItem[]> = {
		basics: summaryMemo(() => {
			const startsAt = startTime();

			return [
				(name() as string) || t("calendar:newTournament.review.noName"),
				startsAt instanceof Date ? { startTime: startsAt } : null,
				organizationOptions().find(
					(option) => option.value === organizationId(),
				)?.label ?? null,
				isLan() ? (venueName() as string) || null : null,
			];
		}),
		teams: summaryMemo(() => {
			const playersCount = String(minMembersPerTeam());
			// the two the form doesn't show then
			const isLeftOut = (fieldName: FieldName) =>
				fieldName === "enableSubs"
					? Boolean(isInvitational())
					: fieldName === "isTest" && Boolean(data().eventToEdit);

			return [
				`${playersCount}v${playersCount}`,
				...toggles
					.filter(
						(toggle) =>
							!isLeftOut(toggle.fieldName) && Boolean(toggle.isEnabled()),
					)
					.map((toggle) => fieldLabel(toggle.fieldName)),
			];
		}),
		maps: summaryMemo(() => [
			t(`forms:options.mapPickingStyle.${mapPickingStyle() as "TO" | "AUTO"}`),
			mapPickingStyle() === "TO"
				? t("calendar:newTournament.review.mapCount", {
						count: pool() ? MapPool.toDbList(pool() as string).length : 0,
					})
				: null,
		]),
		format: summaryMemo(() =>
			(brackets() as BracketFormValue[]).map(
				(bracket) => bracket.name || t("calendar:builder.unnamed"),
			),
		),
	};

	return (
		<SendouSection gap="lg" title={t("calendar:newTournament.review")}>
			<dl class={styles.review}>
				<For each={steps()}>
					{(step) => (
						<Show when={summaries[step.name]?.()}>
							{(summary) => (
								<div class={styles.reviewRow}>
									<dt class={styles.reviewStep}>{t(`forms:${step.label}`)}</dt>
									<dd class={styles.reviewValues}>
										<For each={summary()} keyed={false}>
											{(item) => (
												<span class={styles.reviewValue}>
													{reviewItemContent(item(), wallClockZone())}
												</span>
											)}
										</For>
									</dd>
									<SendouButton
										size="small"
										variant="minimal"
										onClick={() => goToStep(step.name)}
									>
										{t("common:actions.edit")}
									</SendouButton>
								</div>
							)}
						</Show>
					)}
				</For>
			</dl>
		</SendouSection>
	);
}

function summaryMemo(items: () => Array<ReviewItem | null>) {
	return createMemo(
		() => items().filter((item): item is ReviewItem => Boolean(item)),
		{ equals: isShallowEqual },
	);
}

function reviewItemContent(
	item: ReviewItem,
	wallClockZone: string | undefined,
) {
	if (typeof item === "string") return item;

	return (
		<LocaleTime
			date={item.startTime}
			options={{
				day: "numeric",
				month: "short",
				hour: "numeric",
				minute: "numeric",
				timeZone: wallClockZone,
			}}
		/>
	);
}

function VenueFields() {
	const { t } = useTranslation(["forms"]);
	const data = useEventForm();
	const form = useFormFieldContext();
	const isLan = useFormValue("isLan");
	const venueTimezone = useFormValue("venueTimezone");
	const [filledVenueName, setFilledVenueName] =
		createSeededSignal<FilledVenueName>(() => ({
			name: data().eventToCopy?.venue?.name ?? "",
			isCopied: true,
		}));
	// a tournament can't switch between LAN and online after it's created
	const isLanLocked = () =>
		Boolean(data().eventToEdit) && data().isAddingTournament;
	const timeZone = () =>
		venueTimeZoneFromFormValues({
			isLan: isLan(),
			venueTimezone: venueTimezone(),
		});
	const savedTimeZone = () => {
		const eventToEdit = data().eventToEdit;

		return eventToEdit
			? (eventToEdit.venue?.timezone ?? localTimeZone())
			: null;
	};
	// the times keep their wall clock, so a new zone moves them
	const isTimeZoneChanged = () => {
		const saved = savedTimeZone();
		return Boolean(
			saved && !zonesReadSameClock(saved, timeZone() ?? localTimeZone()),
		);
	};

	const addressOptions: AddressSearchFieldOptions = {
		onAddressSelected: (address) => {
			if (!address) return;

			form.setValue("venueTimezone", address.timezone);

			const venueName = form.values().venueName;
			const { name, filledName } = venueNameAfterAddressPick({
				currentName: typeof venueName === "string" ? venueName : "",
				filledName: filledVenueName(),
				placeName: address.placeName,
			});
			form.setValue("venueName", name);
			setFilledVenueName(filledName);
		},
		get tournamentId() {
			return data().eventToEdit?.tournamentId ?? undefined;
		},
	};

	return (
		<>
			{isLanLocked() ? null : <FormField name="isLan" />}
			<Show when={isLan()}>
				<FormField name="venueAddress" options={addressOptions} required />
				<FormField name="venueName" required />
				<FormField name="venueTimezone" options={TIMEZONE_OPTIONS} required />
				<VenueTimeNotice timeZone={timeZone()} />
			</Show>
			<Show when={isTimeZoneChanged()}>
				<Alert variation="WARNING" tiny>
					{t(
						data().isAddingTournament
							? "forms:datetime.venueTimeZoneChanged"
							: "forms:datetime.venueTimeZoneChangedDates",
						{
							timeZone: timeZone() ?? localTimeZone(),
							previousTimeZone: savedTimeZone(),
						},
					)}
				</Alert>
			</Show>
		</>
	);
}

function DescriptionField(props: { isTournament: boolean }) {
	const { t } = useTranslation(["forms"]);

	return (
		<div class="stack xs">
			<FormField name="description" />
			{props.isTournament ? (
				<FormMessage type="info">
					{t("forms:bottomTexts.bioMarkdown")}
					<br />
					{t("forms:bottomTexts.trophyMacro")}
				</FormMessage>
			) : null}
		</div>
	);
}

type PrizeKind = "badges" | "trophy";

function PrizeFields() {
	const { t } = useTranslation(["calendar"]);
	const data = useEventForm();
	const form = useFormFieldContext();
	const organizationIdValue = useFormValue("organizationId");
	const trophyIdValue = useFormValue("trophyId");

	const organizationId = () =>
		organizationIdValue() ? Number(organizationIdValue()) : null;
	const trophyId = () => {
		const value = trophyIdValue();
		return typeof value === "number" ? value : null;
	};

	const [chosenPrizeKind, setChosenPrizeKind] = createSeededSignal<PrizeKind>(
		() => ((form.values().badges as number[]).length > 0 ? "badges" : "trophy"),
	);

	// clear the trophy when the selected organization makes it invalid
	const isTrophyInvalid = createMemo(() => {
		const selectedTrophyId = trophyId();
		if (!selectedTrophyId) return false;

		return !data().trophies.some(
			(trophy) =>
				trophy.id === selectedTrophyId &&
				trophy.organizationId === organizationId(),
		);
	});
	createEffect(
		() => isTrophyInvalid(),
		(isInvalid) => {
			if (isInvalid) form.setValue("trophyId", null);
		},
	);

	const availableTrophies = () => {
		const selectedOrganizationId = organizationId();
		return selectedOrganizationId
			? data().trophies.filter(
					(trophy) => trophy.organizationId === selectedOrganizationId,
				)
			: [];
	};

	const canAddBadges = () => data().badgeOptions.length > 0;
	const canAddTrophy = () => availableTrophies().length > 0;

	const prizeKind = (): PrizeKind =>
		canAddBadges() && canAddTrophy()
			? chosenPrizeKind()
			: canAddTrophy()
				? "trophy"
				: "badges";

	const handlePrizeKindChange = (newPrizeKind: PrizeKind) => {
		setChosenPrizeKind(newPrizeKind);
		if (newPrizeKind === "trophy") {
			form.setValue("badges", []);
		} else {
			form.setValue("trophyId", null);
		}
	};

	return (
		<Show
			when={canAddBadges() || canAddTrophy()}
			fallback={
				<FormMessage type="info">{t("newTournament.noPrizes")}</FormMessage>
			}
		>
			<div class="stack md">
				{canAddBadges() && canAddTrophy() ? (
					<SendouChipRadioGroup>
						<SendouChipRadio
							name="prize-kind"
							value="trophy"
							checked={prizeKind() === "trophy"}
							onChange={() => handlePrizeKindChange("trophy")}
						>
							{t("newTournament.prizeKind.trophy")}
						</SendouChipRadio>
						<SendouChipRadio
							name="prize-kind"
							value="badges"
							checked={prizeKind() === "badges"}
							onChange={() => handlePrizeKindChange("badges")}
						>
							{t("newTournament.prizeKind.badges")}
						</SendouChipRadio>
					</SendouChipRadioGroup>
				) : null}
				<Show
					when={prizeKind() === "badges"}
					fallback={<TrophyField trophies={availableTrophies()} />}
				>
					<FormField name="badges" options={data().badgeOptions} />
				</Show>
			</div>
		</Show>
	);
}

function TrophyField(props: { trophies: EventFormData["trophies"] }) {
	const { t } = useTranslation(["calendar"]);
	const trophyIdValue = useFormValue("trophyId");
	const id = createUniqueId();

	const trophyId = () => {
		const value = trophyIdValue();
		return typeof value === "number" ? value : null;
	};
	const selectedTrophy = () => {
		const selectedTrophyId = trophyId();
		return selectedTrophyId
			? props.trophies.find((trophy) => trophy.id === selectedTrophyId)
			: null;
	};

	return (
		<FormField name="trophyId">
			{(fieldProps: CustomFieldRenderProps) => (
				<div class="stack md">
					<div>
						<label for={id}>{t("calendar:forms.trophy")}</label>
						<select
							id={id}
							value={trophyId() ?? ""}
							onChange={(e) => {
								const value = e.currentTarget.value;
								fieldProps.onChange(value === "" ? null : Number(value));
							}}
						>
							<option value="" selected={trophyId() === null}>
								{t("calendar:forms.trophy.placeholder")}
							</option>
							<For each={props.trophies}>
								{(trophy) => (
									<option value={trophy.id} selected={trophyId() === trophy.id}>
										{trophy.name}
									</option>
								)}
							</For>
						</select>
					</div>
					<Show when={selectedTrophy()}>
						{(trophy) => (
							<div class="stack md items-center">
								<div class={styles.trophyPreview}>
									<Loading fallback={null}>
										<Trophy model={trophy().model} />
									</Loading>
								</div>
								<div class="stack horizontal md items-center">
									<span>{trophy().name}</span>
									<SendouButton
										class="ml-auto"
										onClick={() => fieldProps.onChange(null)}
										icon={<Trash />}
										variant="minimal-destructive"
										aria-label="Remove trophy"
									/>
								</div>
							</div>
						)}
					</Show>
				</div>
			)}
		</FormField>
	);
}

function MemberCountFields() {
	const minMembersPerTeam = useFormValue("minMembersPerTeam");

	return (
		<>
			<FormField name="minMembersPerTeam" />
			<Show when={minMembersPerTeam() === "4"}>
				<FormField name="maxMembersPerTeam" />
			</Show>
		</>
	);
}

function DraftField() {
	const data = useEventForm();

	// once a tournament is published, it can't be flipped back to draft (users may have already saved it)
	return (
		<Show
			when={
				!(
					data().eventToEdit &&
					!data().eventToEdit?.tournament?.ctx.settings.isDraft
				)
			}
		>
			<FormField name="isDraft" />
		</Show>
	);
}

function TournamentMapsFields() {
	const { t } = useTranslation(["forms"]);
	const form = useFormFieldContext();
	const data = useEventForm();
	const mapPoolQuickFill = useMapPoolQuickFill();
	const mapPickingStyle = useFormValue("mapPickingStyle") as () =>
		| TournamentMapPickingStyle
		| undefined;

	return (
		<>
			{/* reset the (polymorphic) pool when switching map picking style so a
			previous style's maps don't leak into the new one */}
			<FormField
				name="mapPickingStyle"
				onValueChange={() => form.setValue("pool", "")}
			/>
			<Show
				when={mapPickingStyle() === "AUTO"}
				fallback={
					<FormField
						name="pool"
						options={{ quickFill: mapPoolQuickFill(), sendouQFilter: true }}
					/>
				}
			>
				<TeamPickFields />
			</Show>
			<Show when={data().eventToEdit?.teamsHavePickedMaps}>
				<div class="text-warning text-sm">
					{t("forms:bottomTexts.teamPickReset")}
				</div>
			</Show>
		</>
	);
}

function TeamPickFields() {
	const form = useFormFieldContext();
	const teamPickPool = useFormValue("teamPickPool") as () => TeamPickPool;
	const teamPickModes = useFormValue("teamPickModes") as () => ModeShort[];
	// counts the organizer set by hand keep their value when the mode set changes
	let touchedModes: ReadonlySet<ModeShort> = new Set();

	const pickedModes = createMemo(() => TeamPick.sortModes(teamPickModes()));

	const handleModesChange = (newValue: unknown) => {
		const values = form.values();
		const modes = TeamPick.sortModes(newValue as ModeShort[]);
		const counts = values.teamPickCounts as TeamPickCountsFormValue;
		const defaultCount = TeamPick.defaultCount(modes.length);

		form.setValue(
			"teamPickCounts",
			modes.map((mode) => ({
				mode,
				count: touchedModes.has(mode)
					? (counts.find((count) => count.mode === mode)?.count ?? defaultCount)
					: defaultCount,
			})),
		);

		if (typeof values.pool === "string" && values.pool) {
			form.setValue(
				"pool",
				new MapPool(
					customTeamPickPool({ teamPickModes: modes, pool: values.pool }),
				).serialized,
			);
		}
	};

	return (
		<>
			<FormField name="teamPickModes" onValueChange={handleModesChange} />
			<FormField name="teamPickCounts">
				{(fieldProps: CustomFieldRenderProps) => (
					<TeamPickCountInputs
						value={fieldProps.value as TeamPickCountsFormValue}
						onChange={(newValue, touchedMode) => {
							touchedModes = new Set([...touchedModes, touchedMode]);
							fieldProps.onChange(newValue);
						}}
						error={fieldProps.error}
					/>
				)}
			</FormField>
			<FormField
				name="teamPickPool"
				onValueChange={() => form.setValue("pool", "")}
			/>
			<Show when={teamPickPool() === "CUSTOM"}>
				<CustomTeamPickPoolField pickedModes={pickedModes()} />
			</Show>
		</>
	);
}

function TeamPickCountInputs(props: {
	value: TeamPickCountsFormValue;
	onChange: (value: TeamPickCountsFormValue, touchedMode: ModeShort) => void;
	error?: string;
}) {
	const { t } = useTranslation(["forms", "game-misc"]);
	const teamPickModes = useFormValue("teamPickModes") as () => ModeShort[];
	const teamPickPool = useFormValue("teamPickPool") as () => TeamPickPool;
	const poolValue = useFormValue("pool") as () => string | undefined;
	const id = createUniqueId();

	const pickedModes = createMemo(() => TeamPick.sortModes(teamPickModes()));
	const pool = createMemo(() =>
		TeamPick.effectivePool(
			teamPickSettingsFromFormValues({
				teamPickModes: pickedModes(),
				teamPickCounts: props.value,
				teamPickPool: teamPickPool(),
			}),
			customTeamPickPool({
				teamPickModes: pickedModes(),
				pool: poolValue(),
			}),
		),
	);

	return (
		<Show when={pickedModes().length > 0}>
			<div class="stack xs">
				<Label>{t("forms:labels.teamPickCounts")}</Label>
				<div class="stack horizontal md flex-wrap">
					<For each={pickedModes()}>
						{(mode) => (
							<div class="stack horizontal xs items-center">
								<label for={`${id}-${mode}`}>
									<ModeImage
										mode={mode}
										size={24}
										title={t(`game-misc:MODE_LONG_${mode}`)}
									/>
								</label>
								<input
									id={`${id}-${mode}`}
									type="number"
									class={styles.countInput}
									min={1}
									max={TeamPick.maxCount(pool(), mode)}
									value={props.value.find((c) => c.mode === mode)?.count ?? ""}
									onInput={(e) => {
										const newValue = e.currentTarget.value;
										props.onChange(
											// an emptied input drops the entry so the mode falls back to the default count
											pickedModes().flatMap((m) => {
												const newCount =
													m === mode
														? Number.parseInt(newValue, 10)
														: props.value.find((c) => c.mode === m)?.count;

												return typeof newCount === "number" &&
													!Number.isNaN(newCount)
													? [{ mode: m, count: newCount }]
													: [];
											}),
											mode,
										);
									}}
								/>
							</div>
						)}
					</For>
				</div>
				<FormMessage type="info">
					{t("forms:bottomTexts.teamPickCounts")}
				</FormMessage>
				<Show when={props.error}>
					{(error) => (
						<FormMessage id={errorMessageId("teamPickCounts")} type="error">
							{t(error() as never)}
						</FormMessage>
					)}
				</Show>
			</div>
		</Show>
	);
}

function CustomTeamPickPoolField(props: { pickedModes: ModeShort[] }) {
	const { t } = useTranslation(["calendar", "game-misc", "common"]);
	const teamPickCounts = useFormValue(
		"teamPickCounts",
	) as () => TeamPickCountsFormValue;
	const poolValue = useFormValue("pool") as () => string | undefined;
	const quickFill = useMapPoolQuickFill();

	const shortfalls = createMemo(() => {
		const teamPick = teamPickSettingsFromFormValues({
			teamPickModes: props.pickedModes,
			teamPickCounts: teamPickCounts(),
			teamPickPool: "CUSTOM",
		});
		return TeamPick.poolShortfalls(
			teamPick,
			new MapPool(
				customTeamPickPool({
					teamPickModes: props.pickedModes,
					pool: poolValue(),
				}),
			),
		);
	});

	return (
		<Show when={props.pickedModes.length > 0}>
			<div class="stack lg">
				<FormField
					name="pool"
					options={{
						modes: props.pickedModes,
						quickFill: quickFill(),
						sendouQFilter: true,
					}}
				/>
				<Alert
					variation={shortfalls().length === 0 ? "SUCCESS" : "WARNING"}
					tiny
				>
					{shortfalls().length === 0
						? t("calendar:forms.teamPick.poolOk")
						: shortfalls()
								.map(({ mode, required, has }) =>
									t("calendar:forms.teamPick.poolShortfall", {
										mode: t(`common:modes.short.${mode}`),
										required,
										has,
									}),
								)
								.join(", ")}
				</Alert>
			</div>
		</Show>
	);
}

function defaultValuesOf(data: EventFormData) {
	const baseEvent = data.eventToCopy ?? data.eventToEdit;
	const tournamentCtx = baseEvent?.tournament?.ctx;
	const settings = tournamentCtx?.settings;

	const mapPickingStyle: TournamentMapPickingStyle =
		baseEvent?.mapPickingStyle ?? "AUTO";
	const teamPick =
		settings?.teamPick ?? TeamPick.defaultSettings([...rankedModesShort]);

	const pool = baseEvent?.mapPool
		? new MapPool(baseEvent.mapPool).serialized
		: "";

	const startTime = data.isAddingTournament
		? data.eventToEdit?.startTimes?.[0]
			? databaseTimestampToDate(data.eventToEdit.startTimes[0])
			: roundToNearestHours(new Date(), { roundingMethod: "ceil" })
		: null;

	const bracketProgressionValues = settings?.bracketProgression
		? progressionToFormValues(settings.bracketProgression)
		: data.isAddingTournament
			? defaultBracketsFormValues()
			: { brackets: [], progression: [] };
	// a copy starts at a new time, follow-up brackets and registration closing keep their distance to it
	const copyOffsetMs =
		data.eventToCopy && tournamentCtx && startTime
			? startTime.getTime() -
				databaseTimestampToDate(tournamentCtx.startsAt).getTime()
			: 0;
	const brackets = shiftBracketStartTimes(
		bracketProgressionValues.brackets,
		copyOffsetMs,
	);

	const regClosesAt =
		settings?.regClosesAt && settings.regClosesAt !== tournamentCtx?.startsAt
			? addMilliseconds(
					databaseTimestampToDate(settings.regClosesAt),
					copyOffsetMs,
				)
			: null;

	return {
		toToolsEnabled: data.isAddingTournament,
		eventToEditId: data.eventToEdit?.eventId,
		tournamentToCopyId: data.eventToCopy?.tournamentId ?? undefined,
		name: data.eventToEdit?.name ?? "",
		description: baseEvent?.description ?? "",
		organizationId: baseEvent?.organization?.id
			? String(baseEvent.organization.id)
			: null,
		rules: baseEvent?.rules ?? "",
		isLan: Boolean(baseEvent?.venue),
		venueAddress: baseEvent?.venue
			? {
					address: baseEvent.venue.address,
					city: baseEvent.venue.city,
					countryCode: baseEvent.venue.countryCode,
					latitude: baseEvent.venue.latitude,
					longitude: baseEvent.venue.longitude,
				}
			: null,
		venueName: baseEvent?.venue?.name ?? "",
		venueTimezone: baseEvent?.venue?.timezone ?? null,
		date: data.isAddingTournament
			? []
			: (data.eventToEdit?.startTimes?.map((t) =>
					databaseTimestampToDate(t),
				) ?? [roundToNearestHours(new Date(), { roundingMethod: "ceil" })]),
		startTime,
		// tournaments hide this field, the mutation coalesces the empty value to the default
		bracketUrl: data.isAddingTournament
			? ""
			: (data.eventToEdit?.bracketUrl ?? ""),
		discordInviteCode: baseEvent?.discordInviteCode ?? "",
		tags: (baseEvent?.tags ?? []).filter(
			(tag) => !CalendarEvent.isDerivedTag(tag),
		),
		badges: baseEvent?.badgePrizes?.map((b) => b.id) ?? [],
		trophyId: baseEvent?.trophy?.id ?? null,
		avatarImgId: existingImage(
			baseEvent?.avatarImgId,
			baseEvent?.tournament?.ctx.logoUrl,
		),
		regClosesAt,
		minMembersPerTeam: String(settings?.minMembersPerTeam ?? 4) as
			| "1"
			| "2"
			| "3"
			| "4",
		maxMembersPerTeam: settings?.maxMembersPerTeam ?? undefined,
		mapPickingStyle,
		teamPickModes: TeamPick.pickedModes(teamPick),
		teamPickCounts: teamPick.modes,
		teamPickPool: teamPick.pool,
		pool,
		brackets,
		progression: bracketProgressionValues.progression,
		isRanked: settings?.isRanked ?? true,
		enableSubs: settings?.enableSubs ?? true,
		autonomousSubs: settings?.autonomousSubs ?? true,
		requireInGameNames: settings?.requireInGameNames ?? false,
		helpdeskEnabled: settings?.helpdesk?.enabled ?? false,
		helpdeskReadBeforeAsking: settings?.helpdesk?.readBeforeAsking ?? null,
		isInvitational: settings?.isInvitational ?? false,
		isTest: settings?.isTest ?? false,
		isLeague: settings?.isLeague ?? false,
		isDraft: settings?.isDraft ?? false,
	};
}

function pageTitleKey(data: {
	isAddingTournament: boolean;
	eventToEdit: unknown;
}) {
	if (data.isAddingTournament) {
		return data.eventToEdit
			? "calendar:pageTitle.editTournament"
			: "calendar:pageTitle.newTournament";
	}

	return data.eventToEdit
		? "calendar:pageTitle.editEvent"
		: "calendar:pageTitle.newEvent";
}
