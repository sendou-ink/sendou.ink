import clsx from "clsx";
import { addMilliseconds, roundToNearestHours } from "date-fns";
import { CircleCheck, SquareArrowOutUpRight, Trash } from "lucide-react";
import * as React from "react";
import { Trans, useTranslation } from "react-i18next";
import type { MetaFunction } from "react-router";
import { Link, useLoaderData, useNavigate, useNavigation } from "react-router";
import { Alert } from "~/components/Alert";
import { SendouButton } from "~/components/elements/Button";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouSection } from "~/components/elements/Section";
import { FormMessage } from "~/components/FormMessage";
import { ModeImage } from "~/components/Image";
import { Label } from "~/components/Label";
import { LocaleTime } from "~/components/LocaleTime";
import { Main } from "~/components/Main";
import { useMapPoolQuickFill } from "~/components/MapPoolPicker";
import { TIMEZONES } from "~/features/lfg/lfg-constants";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import * as TeamPick from "~/features/tournament/core/TeamPick";
import type {
	TeamPickPool,
	TournamentMapPickingStyle,
} from "~/features/tournament/tournament-constants";
import { Trophy } from "~/features/trophies/components/Trophy";
import { type CustomFieldRenderProps, FormField } from "~/form/FormField";
import { getFormFieldMetadata } from "~/form/fields";
import { existingImage } from "~/form/image-field";
import {
	FormStep,
	SendouForm,
	useFormFieldContext,
	useFormSteps,
	useFormWallClockZone,
} from "~/form/SendouForm";
import type { AddressSearchFieldOptions, SelectOption } from "~/form/types";
import { errorMessageId } from "~/form/utils";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { rankedModesShort } from "~/modules/in-game-lists/modes";
import type { ModeShort } from "~/modules/in-game-lists/types";
import { useHasRole } from "~/modules/permissions/hooks";
import {
	databaseTimestampToDate,
	localTimeZone,
	zonesReadSameClock,
} from "~/utils/dates";
import { metaTags, type SerializeFrom } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	CALENDAR_NEW_PAGE,
	CREATING_TOURNAMENT_DOC_LINK,
	FAQ_PAGE,
} from "~/utils/urls";
import { action } from "../actions/calendar.new.server";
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
import { loader } from "../loaders/calendar.new.server";

export { action, loader };

export const shouldRevalidate = calendarNewSearchParams.shouldRevalidate;

export const meta: MetaFunction<typeof loader> = (args) => {
	if (!args.loaderData) return [];

	const what = args.loaderData.isAddingTournament
		? "tournament"
		: "calendar event";

	return metaTags({
		title: args.loaderData.eventToEdit ? `Editing ${what}` : `New ${what}`,
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: ["calendar", "game-misc", "tournament"],
};

const TIMEZONE_OPTIONS: SelectOption[] = TIMEZONES.map((timezone) => ({
	value: timezone,
	label: timezone,
}));

const useBaseEvent = () => {
	const { eventToEdit, eventToCopy } = useLoaderData<typeof loader>();

	return eventToCopy ?? eventToEdit;
};

export default function CalendarNewEventPage() {
	const { t } = useTranslation(["calendar", "common"]);
	const baseEvent = useBaseEvent();
	const isCalendarEventAdder = useHasRole("CALENDAR_EVENT_ADDER");
	const data = useLoaderData<typeof loader>();
	const defaultValues = useDefaultValues();

	if (!data.eventToEdit && !isCalendarEventAdder) {
		return (
			<Main halfWidth className="stack items-center">
				<Alert variation="WARNING">
					You can't add a new event at this time (Discord account too young)
				</Alert>
			</Main>
		);
	}

	if (
		!data.eventToEdit &&
		data.isAddingTournament &&
		data.organizations.length === 0
	) {
		return (
			<Main halfWidth className="stack items-center">
				<Alert variation="WARNING">
					No permissions to add tournaments. Tournaments can be added by Patreon
					supporters and established TO&apos;s. See{" "}
					<Link to={FAQ_PAGE}>FAQ</Link> for more info.
				</Alert>
			</Main>
		);
	}

	return (
		<Main halfWidth={!data.isAddingTournament} bigger={data.isAddingTournament}>
			<div className="stack md">
				<div className="stack horizontal md items-center">
					<h1 className="text-lg">{t(pageTitleKey(data))}</h1>
					{data.isAddingTournament ? (
						<a
							href={CREATING_TOURNAMENT_DOC_LINK}
							className={styles.helpLink}
							target="_blank"
							rel="noopener noreferrer"
						>
							{t("calendar:newTournament.help")}
							<SquareArrowOutUpRight className={styles.helpLinkIcon} />
						</a>
					) : null}
				</div>
				<SendouForm
					key={baseEvent?.eventId}
					schema={calendarNewSchema}
					defaultValues={defaultValues}
					submitButtonTestId="submit-button"
					submitButtonText={
						data.eventToEdit
							? t("common:actions.saveChanges")
							: data.isAddingTournament
								? t("calendar:newTournament.create")
								: undefined
					}
					fullWidth
					steps={data.isAddingTournament ? TOURNAMENT_FORM_STEPS : undefined}
					submitOnEveryStep={Boolean(data.eventToEdit)}
					timeZone={venueTimeZoneFromFormValues}
				>
					{data.isAddingTournament ? (
						<TournamentSteps />
					) : (
						<CalendarEventFields />
					)}
				</SendouForm>
			</div>
		</Main>
	);
}

function useDefaultValues() {
	const data = useLoaderData<typeof loader>();
	const baseEvent = useBaseEvent();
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
		// tournaments hide this field, the action coalesces the empty value to the default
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
		enableNoScreenToggle: settings?.enableNoScreenToggle ?? true,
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

function CopyTournamentPicker() {
	const { t } = useTranslation(["calendar"]);
	const { recentTournaments, eventToCopy } = useLoaderData<typeof loader>();
	const navigate = useNavigate();
	const navigation = useNavigation();
	const [eventId, setEventId] = React.useState(() =>
		eventToCopy &&
		recentTournaments?.some((event) => event.id === eventToCopy.eventId)
			? String(eventToCopy.eventId)
			: "",
	);
	const id = React.useId();
	const { formatter } = useDateTimeFormat({
		month: "numeric",
		day: "numeric",
	});

	if (!recentTournaments || recentTournaments.length === 0) return null;

	const isCopying =
		navigation.state === "loading" &&
		calendarNewSearchParams.parse(
			new URLSearchParams(navigation.location.search),
		).copyEventId !== null;

	return (
		<SendouSection gap="lg" title={t("calendar:newTournament.copy")}>
			<div className="stack sm">
				<label htmlFor={id}>{t("calendar:newTournament.copyLabel")}</label>
				<div className="stack horizontal sm flex-wrap">
					<select
						id={id}
						value={eventId}
						onChange={(event) => setEventId(event.target.value)}
					>
						<option value="">
							{t("calendar:newTournament.copyPlaceholder")}
						</option>
						{recentTournaments.map((event) => (
							<option key={event.id} value={event.id}>
								{event.name} ({formatter.format(event.startsAt) ?? ""})
							</option>
						))}
					</select>
					<SendouButton
						variant="outlined"
						isDisabled={!eventId}
						isPending={isCopying}
						testId="use-template-button"
						onClick={() =>
							navigate(
								calendarNewSearchParams.href(CALENDAR_NEW_PAGE, {
									copyEventId: Number(eventId),
								}),
							)
						}
					>
						{t("calendar:newTournament.copyButton")}
					</SendouButton>
				</div>
				{eventToCopy ? (
					<FormMessage type="info" className={styles.copiedMessage}>
						<CircleCheck className={styles.copiedIcon} aria-hidden />
						<span>
							<Trans
								t={t}
								i18nKey="calendar:newTournament.copied"
								values={{ name: eventToCopy.name }}
								components={{ name: <b /> }}
							/>
						</span>
					</FormMessage>
				) : (
					<FormMessage type="info">
						{t("calendar:newTournament.copyInfo")}
					</FormMessage>
				)}
			</div>
		</SendouSection>
	);
}

function CalendarEventFields() {
	const data = useLoaderData<typeof loader>();
	const organizationOptions = useOrganizationOptions();
	const mapPoolQuickFill = useMapPoolQuickFill();

	return (
		<div className="stack md">
			<FormField name="name" />
			<DescriptionField isTournament={false} />
			{data.organizations.length > 0 ? (
				<FormField name="organizationId" options={organizationOptions} />
			) : null}
			<VenueFields />
			<FormField name="date" />
			<FormField name="bracketUrl" required />
			<FormField name="discordInviteCode" />
			<FormField name="tags" />
			{data.badgeOptions.length > 0 ? (
				<FormField name="badges" options={data.badgeOptions} />
			) : null}
			<FormField name="pool" options={{ quickFill: mapPoolQuickFill }} />
		</div>
	);
}

function TournamentSteps() {
	const { t } = useTranslation(["calendar", "forms"]);
	const data = useLoaderData<typeof loader>();
	const { values, setValue } = useFormFieldContext();
	const organizationOptions = useOrganizationOptions();

	const isEditing = Boolean(data.eventToEdit);
	const isInvitational = Boolean(values.isInvitational);

	const keepDistancesToStart = (newStartTime: unknown) => {
		const moved = valuesMovedWithStartTime({
			previousStartTime: values.startTime,
			newStartTime,
			regClosesAt: values.regClosesAt,
			brackets: values.brackets as BracketFormValue[],
		});
		if (!moved) return;

		setValue("regClosesAt", moved.regClosesAt);
		setValue("brackets", moved.brackets);
	};

	return (
		<>
			<FormStep name="basics">
				<div className={styles.stepColumn}>
					{isEditing ? null : <CopyTournamentPicker />}
					<FormField name="name" autoFocus={Boolean(data.eventToCopy)} />
					<VenueFields />
					<FormField
						name="startTime"
						required
						onValueChange={keepDistancesToStart}
					/>
					{isInvitational ? null : <FormField name="regClosesAt" />}
					{data.organizations.length > 0 ? (
						<FormField name="organizationId" options={organizationOptions} />
					) : null}
					<DescriptionField isTournament />
					<FormField name="rules" />
					<FormField name="avatarImgId" />
					<FormField name="discordInviteCode" />
					<FormField name="tags" field={tournamentTagsField} />
				</div>
			</FormStep>

			<FormStep name="teams">
				<div className={styles.stepColumn}>
					<SendouSection
						gap="lg"
						title={t("calendar:newTournament.section.teamSize")}
					>
						<div className="stack md">
							<MemberCountFields />
						</div>
					</SendouSection>
					<SendouSection
						gap="lg"
						title={t("calendar:newTournament.section.registration")}
					>
						<div className="stack md">
							<FormField name="isInvitational" />
							<FormField name="requireInGameNames" />
							{isInvitational ? null : <FormField name="enableSubs" />}
						</div>
					</SendouSection>
					<SendouSection
						gap="lg"
						title={t("calendar:newTournament.section.duringTournament")}
					>
						<div className="stack md">
							<FormField name="autonomousSubs" />
							<FormField name="enableNoScreenToggle" />
							<FormField name="helpdeskEnabled" />
							{values.helpdeskEnabled ? (
								<FormField name="helpdeskReadBeforeAsking" />
							) : null}
						</div>
					</SendouSection>
					<SendouSection
						gap="lg"
						title={t("calendar:newTournament.section.typeAndVisibility")}
					>
						<div className="stack md">
							<FormField name="isRanked" />
							<FormField name="isLeague" />
							{isEditing ? null : <FormField name="isTest" />}
							<DraftField />
						</div>
					</SendouSection>
				</div>
			</FormStep>

			<FormStep name="maps">
				<div className={clsx(styles.stepColumn, styles.stepColumnWide)}>
					<SendouSection gap="lg" title={t("forms:steps.tournament.maps")}>
						<div className="stack md">
							<TournamentMapsFields />
						</div>
					</SendouSection>
				</div>
			</FormStep>

			<FormStep name="format">
				<BracketProgressionBuilder isInvitational={isInvitational} />
			</FormStep>

			<FormStep name="prizes">
				<div className={styles.stepColumn}>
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
	const data = useLoaderData<typeof loader>();

	return data.organizations
		.filter(
			(org): org is Exclude<(typeof data.organizations)[number], string> =>
				typeof org !== "string",
		)
		.map((org) => ({ value: String(org.id), label: org.name }));
}

/** What the earlier steps were filled with, each with a way back to its step. */
function TournamentReview() {
	const { t } = useTranslation(["calendar", "forms", "common"]);
	const data = useLoaderData<typeof loader>();
	const { values } = useFormFieldContext();
	const { steps, goToStep } = useFormSteps();
	const wallClockZone = useFormWallClockZone();
	const organizationOptions = useOrganizationOptions();

	const fieldLabel = (
		fieldName: keyof typeof calendarNewBaseSchema.entries,
	) => {
		const metadata = getFormFieldMetadata(
			calendarNewBaseSchema.entries[fieldName],
		);
		const label = metadata && "label" in metadata ? metadata.label : undefined;
		return label ? t(label as never) : fieldName;
	};
	const enabledToggleLabels = (
		fieldNames: Array<keyof typeof calendarNewBaseSchema.entries | null>,
	) =>
		fieldNames
			.filter(
				(fieldName): fieldName is keyof typeof calendarNewBaseSchema.entries =>
					fieldName !== null && Boolean(values[fieldName]),
			)
			.map(fieldLabel);

	const isEditing = Boolean(data.eventToEdit);
	const isInvitational = Boolean(values.isInvitational);

	const brackets = values.brackets as BracketFormValue[];
	const startTime = values.startTime instanceof Date ? values.startTime : null;
	const organizationName = organizationOptions.find(
		(option) => option.value === values.organizationId,
	)?.label;
	const playersCount = String(values.minMembersPerTeam);

	const summaries: Record<string, React.ReactNode[]> = {
		basics: [
			(values.name as string) || t("calendar:newTournament.review.noName"),
			startTime ? (
				<LocaleTime
					key="startTime"
					date={startTime}
					options={{
						day: "numeric",
						month: "short",
						hour: "numeric",
						minute: "numeric",
						timeZone: wallClockZone,
					}}
				/>
			) : null,
			organizationName ?? null,
			values.isLan ? (values.venueName as string) || null : null,
		],
		teams: [
			`${playersCount}v${playersCount}`,
			...enabledToggleLabels([
				"isInvitational",
				"requireInGameNames",
				isInvitational ? null : "enableSubs",
				"autonomousSubs",
				"helpdeskEnabled",
				"isRanked",
				"isLeague",
				isEditing ? null : "isTest",
				"isDraft",
			]),
		],
		maps: [
			t(
				`forms:options.mapPickingStyle.${values.mapPickingStyle as "TO" | "AUTO"}`,
			),
			values.mapPickingStyle === "TO"
				? t("calendar:newTournament.review.mapCount", {
						count: values.pool
							? MapPool.toDbList(values.pool as string).length
							: 0,
					})
				: null,
		],
		format: brackets.map(
			(bracket) => bracket.name || t("calendar:builder.unnamed"),
		),
	};

	return (
		<SendouSection gap="lg" title={t("calendar:newTournament.review")}>
			<dl className={styles.review}>
				{steps.flatMap((step) => {
					const summary = summaries[step.name]?.filter(Boolean);
					if (!summary) return [];

					return (
						<div key={step.name} className={styles.reviewRow}>
							<dt className={styles.reviewStep}>{t(`forms:${step.label}`)}</dt>
							<dd className={styles.reviewValues}>
								{summary.map((item, idx) => (
									<span key={idx} className={styles.reviewValue}>
										{item}
									</span>
								))}
							</dd>
							<SendouButton
								size="small"
								variant="minimal"
								onClick={() => goToStep(step.name)}
							>
								{t("common:actions.edit")}
							</SendouButton>
						</div>
					);
				})}
			</dl>
		</SendouSection>
	);
}

function VenueFields() {
	const { t } = useTranslation(["forms"]);
	const { eventToEdit, eventToCopy, isAddingTournament } =
		useLoaderData<typeof loader>();
	const { values, setValue } = useFormFieldContext();
	const [filledVenueName, setFilledVenueName] = React.useState<FilledVenueName>(
		{
			name: eventToCopy?.venue?.name ?? "",
			isCopied: true,
		},
	);
	// a tournament can't switch between LAN and online after it's created
	const isLanLocked = Boolean(eventToEdit) && isAddingTournament;
	const timeZone = venueTimeZoneFromFormValues(values);
	const savedTimeZone = eventToEdit
		? (eventToEdit.venue?.timezone ?? localTimeZone())
		: null;
	// the times keep their wall clock, so a new zone moves them
	const isTimeZoneChanged = Boolean(
		savedTimeZone &&
			!zonesReadSameClock(savedTimeZone, timeZone ?? localTimeZone()),
	);

	const addressOptions: AddressSearchFieldOptions = {
		onAddressSelected: (address) => {
			if (!address) return;

			setValue("venueTimezone", address.timezone);

			const { name, filledName } = venueNameAfterAddressPick({
				currentName:
					typeof values.venueName === "string" ? values.venueName : "",
				filledName: filledVenueName,
				placeName: address.placeName,
			});
			setValue("venueName", name);
			setFilledVenueName(filledName);
		},
		tournamentId: eventToEdit?.tournamentId ?? undefined,
	};

	return (
		<>
			{isLanLocked ? null : <FormField name="isLan" />}
			{values.isLan ? (
				<>
					<FormField name="venueAddress" options={addressOptions} required />
					<FormField name="venueName" required />
					<FormField name="venueTimezone" options={TIMEZONE_OPTIONS} required />
					<VenueTimeNotice timeZone={timeZone} />
				</>
			) : null}
			{isTimeZoneChanged ? (
				<Alert variation="WARNING" tiny>
					{t(
						isAddingTournament
							? "forms:datetime.venueTimeZoneChanged"
							: "forms:datetime.venueTimeZoneChangedDates",
						{
							timeZone: timeZone ?? localTimeZone(),
							previousTimeZone: savedTimeZone,
						},
					)}
				</Alert>
			) : null}
		</>
	);
}

function DescriptionField({ isTournament }: { isTournament: boolean }) {
	const { t } = useTranslation(["forms"]);

	return (
		<div className="stack xs">
			<FormField name="description" />
			{isTournament ? (
				<FormMessage type="info">
					{t("forms:bottomTexts.bioMarkdown")}
				</FormMessage>
			) : null}
		</div>
	);
}

type PrizeKind = "badges" | "trophy";

function PrizeFields() {
	const { t } = useTranslation("calendar");
	const data = useLoaderData<typeof loader>();
	const { values, setValue } = useFormFieldContext();

	const organizationId = values.organizationId
		? Number(values.organizationId)
		: null;
	const trophyId = typeof values.trophyId === "number" ? values.trophyId : null;

	const [chosenPrizeKind, setChosenPrizeKind] = React.useState<PrizeKind>(
		(values.badges as number[]).length > 0 ? "badges" : "trophy",
	);

	// clear the trophy when the selected organization makes it invalid
	React.useEffect(() => {
		if (!trophyId) return;
		const trophyStillValid = data.trophies.some(
			(trophy) =>
				trophy.id === trophyId && trophy.organizationId === organizationId,
		);
		if (!trophyStillValid) {
			setValue("trophyId", null);
		}
	}, [trophyId, organizationId, data.trophies, setValue]);

	const availableTrophies = organizationId
		? data.trophies.filter((trophy) => trophy.organizationId === organizationId)
		: [];

	const canAddBadges = data.badgeOptions.length > 0;
	const canAddTrophy = availableTrophies.length > 0;

	if (!canAddBadges && !canAddTrophy) {
		return <FormMessage type="info">{t("newTournament.noPrizes")}</FormMessage>;
	}

	const prizeKind: PrizeKind =
		canAddBadges && canAddTrophy
			? chosenPrizeKind
			: canAddTrophy
				? "trophy"
				: "badges";

	const handlePrizeKindChange = (newPrizeKind: PrizeKind) => {
		setChosenPrizeKind(newPrizeKind);
		if (newPrizeKind === "trophy") {
			setValue("badges", []);
		} else {
			setValue("trophyId", null);
		}
	};

	return (
		<div className="stack md">
			{canAddBadges && canAddTrophy ? (
				<SendouChipRadioGroup>
					<SendouChipRadio
						name="prize-kind"
						value="trophy"
						checked={prizeKind === "trophy"}
						onChange={() => handlePrizeKindChange("trophy")}
					>
						{t("newTournament.prizeKind.trophy")}
					</SendouChipRadio>
					<SendouChipRadio
						name="prize-kind"
						value="badges"
						checked={prizeKind === "badges"}
						onChange={() => handlePrizeKindChange("badges")}
					>
						{t("newTournament.prizeKind.badges")}
					</SendouChipRadio>
				</SendouChipRadioGroup>
			) : null}
			{prizeKind === "badges" ? (
				<FormField name="badges" options={data.badgeOptions} />
			) : (
				<TrophyField trophies={availableTrophies} />
			)}
		</div>
	);
}

function TrophyField({
	trophies,
}: {
	trophies: SerializeFrom<typeof loader>["trophies"];
}) {
	const { t } = useTranslation("calendar");
	const { values } = useFormFieldContext();
	const id = React.useId();

	const trophyId = typeof values.trophyId === "number" ? values.trophyId : null;
	const selectedTrophy = trophyId
		? trophies.find((trophy) => trophy.id === trophyId)
		: null;

	return (
		<FormField name="trophyId">
			{({ onChange }: CustomFieldRenderProps) => (
				<div className="stack md">
					<div>
						<label htmlFor={id}>{t("forms.trophy")}</label>
						<select
							id={id}
							value={trophyId ?? ""}
							onChange={(e) => {
								const value = e.target.value;
								onChange(value === "" ? null : Number(value));
							}}
						>
							<option value="">{t("forms.trophy.placeholder")}</option>
							{trophies.map((trophy) => (
								<option key={trophy.id} value={trophy.id}>
									{trophy.name}
								</option>
							))}
						</select>
					</div>
					{selectedTrophy ? (
						<div className="stack md items-center">
							<Trophy model={selectedTrophy.model} />
							<div className="stack horizontal md items-center">
								<span>{selectedTrophy.name}</span>
								<SendouButton
									className="ml-auto"
									onClick={() => onChange(null)}
									icon={<Trash />}
									variant="minimal-destructive"
									aria-label="Remove trophy"
								/>
							</div>
						</div>
					) : null}
				</div>
			)}
		</FormField>
	);
}

function MemberCountFields() {
	const { values } = useFormFieldContext();

	return (
		<>
			<FormField name="minMembersPerTeam" />
			{values.minMembersPerTeam === "4" ? (
				<FormField name="maxMembersPerTeam" />
			) : null}
		</>
	);
}

function DraftField() {
	const data = useLoaderData<typeof loader>();

	// once a tournament is published, it can't be flipped back to draft (users may have already saved it)
	if (data.eventToEdit && !data.eventToEdit.tournament?.ctx.settings.isDraft) {
		return null;
	}

	return <FormField name="isDraft" />;
}

function TournamentMapsFields() {
	const { t } = useTranslation(["forms"]);
	const { values, setValue } = useFormFieldContext();
	const data = useLoaderData<typeof loader>();
	const mapPoolQuickFill = useMapPoolQuickFill();

	const mapPickingStyle = values.mapPickingStyle as TournamentMapPickingStyle;

	return (
		<>
			{/* reset the (polymorphic) pool when switching map picking style so a
			previous style's maps don't leak into the new one */}
			<FormField
				name="mapPickingStyle"
				onValueChange={() => setValue("pool", "")}
			/>
			{mapPickingStyle === "AUTO" ? (
				<TeamPickFields />
			) : (
				<FormField
					name="pool"
					options={{ quickFill: mapPoolQuickFill, sendouQFilter: true }}
				/>
			)}
			{data.eventToEdit?.teamsHavePickedMaps ? (
				<div className="text-warning text-sm">
					{t("forms:bottomTexts.teamPickReset")}
				</div>
			) : null}
		</>
	);
}

function TeamPickFields() {
	const { values, setValue } = useFormFieldContext();
	// counts the organizer set by hand keep their value when the mode set changes
	const [touchedModes, setTouchedModes] = React.useState<
		ReadonlySet<ModeShort>
	>(new Set());

	const teamPickPool = values.teamPickPool as TeamPickPool;
	const pickedModes = TeamPick.sortModes(values.teamPickModes as ModeShort[]);

	const handleModesChange = (newValue: unknown) => {
		const modes = TeamPick.sortModes(newValue as ModeShort[]);
		const counts = values.teamPickCounts as TeamPickCountsFormValue;
		const defaultCount = TeamPick.defaultCount(modes.length);

		setValue(
			"teamPickCounts",
			modes.map((mode) => ({
				mode,
				count: touchedModes.has(mode)
					? (counts.find((count) => count.mode === mode)?.count ?? defaultCount)
					: defaultCount,
			})),
		);

		if (typeof values.pool === "string" && values.pool) {
			setValue(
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
				{({ value, onChange, error }: CustomFieldRenderProps) => (
					<TeamPickCountInputs
						value={value as TeamPickCountsFormValue}
						onChange={(newValue, touchedMode) => {
							setTouchedModes(new Set([...touchedModes, touchedMode]));
							onChange(newValue);
						}}
						error={error}
					/>
				)}
			</FormField>
			<FormField
				name="teamPickPool"
				onValueChange={() => setValue("pool", "")}
			/>
			{teamPickPool === "CUSTOM" ? (
				<CustomTeamPickPoolField pickedModes={pickedModes} />
			) : null}
		</>
	);
}

function TeamPickCountInputs({
	value,
	onChange,
	error,
}: {
	value: TeamPickCountsFormValue;
	onChange: (value: TeamPickCountsFormValue, touchedMode: ModeShort) => void;
	error?: string;
}) {
	const { t } = useTranslation(["forms", "game-misc"]);
	const { values } = useFormFieldContext();
	const id = React.useId();

	const pickedModes = TeamPick.sortModes(values.teamPickModes as ModeShort[]);
	if (pickedModes.length === 0) return null;

	const pool = TeamPick.effectivePool(
		teamPickSettingsFromFormValues({
			teamPickModes: pickedModes,
			teamPickCounts: value,
			teamPickPool: values.teamPickPool as TeamPickPool,
		}),
		customTeamPickPool({
			teamPickModes: pickedModes,
			pool: values.pool as string | undefined,
		}),
	);

	return (
		<div className="stack xs">
			<Label>{t("forms:labels.teamPickCounts")}</Label>
			<div className="stack horizontal md flex-wrap">
				{pickedModes.map((mode) => {
					const count = value.find((c) => c.mode === mode)?.count ?? "";

					return (
						<div key={mode} className="stack horizontal xs items-center">
							<label htmlFor={`${id}-${mode}`}>
								<ModeImage
									mode={mode}
									size={24}
									title={t(`game-misc:MODE_LONG_${mode}`)}
								/>
							</label>
							<input
								id={`${id}-${mode}`}
								type="number"
								className={styles.countInput}
								min={1}
								max={TeamPick.maxCount(pool, mode)}
								value={count}
								onChange={(e) =>
									onChange(
										// an emptied input drops the entry so the mode falls back to the default count
										pickedModes.flatMap((m) => {
											const newCount =
												m === mode
													? Number.parseInt(e.target.value, 10)
													: value.find((c) => c.mode === m)?.count;

											return typeof newCount === "number" &&
												!Number.isNaN(newCount)
												? [{ mode: m, count: newCount }]
												: [];
										}),
										mode,
									)
								}
							/>
						</div>
					);
				})}
			</div>
			<FormMessage type="info">
				{t("forms:bottomTexts.teamPickCounts")}
			</FormMessage>
			{error ? (
				<FormMessage id={errorMessageId("teamPickCounts")} type="error">
					{t(error as never)}
				</FormMessage>
			) : null}
		</div>
	);
}

function CustomTeamPickPoolField({
	pickedModes,
}: {
	pickedModes: ModeShort[];
}) {
	const { t } = useTranslation(["calendar", "game-misc", "common"]);
	const { values } = useFormFieldContext();
	const quickFill = useMapPoolQuickFill();

	if (pickedModes.length === 0) return null;

	const teamPick = teamPickSettingsFromFormValues({
		teamPickModes: pickedModes,
		teamPickCounts: values.teamPickCounts as TeamPickCountsFormValue,
		teamPickPool: "CUSTOM",
	});
	const shortfalls = TeamPick.poolShortfalls(
		teamPick,
		new MapPool(
			customTeamPickPool({
				teamPickModes: pickedModes,
				pool: values.pool as string | undefined,
			}),
		),
	);

	return (
		<div className="stack lg">
			<FormField
				name="pool"
				options={{ modes: pickedModes, quickFill, sendouQFilter: true }}
			/>
			<Alert variation={shortfalls.length === 0 ? "SUCCESS" : "WARNING"} tiny>
				{shortfalls.length === 0
					? t("calendar:forms.teamPick.poolOk")
					: shortfalls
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
	);
}

function pageTitleKey({
	isAddingTournament,
	eventToEdit,
}: {
	isAddingTournament: boolean;
	eventToEdit: unknown;
}) {
	if (isAddingTournament) {
		return eventToEdit
			? "calendar:pageTitle.editTournament"
			: "calendar:pageTitle.newTournament";
	}

	return eventToEdit
		? "calendar:pageTitle.editEvent"
		: "calendar:pageTitle.newEvent";
}
