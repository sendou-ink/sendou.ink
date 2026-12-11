import { useTranslation } from "react-i18next";
import { useLoaderData } from "react-router";
import * as R from "remeda";
import { Divider } from "~/components/Divider";
import { SendouDialog } from "~/components/elements/Dialog";
import { FormMessage } from "~/components/FormMessage";
import { AvailabilityWindowText } from "~/features/availability/components/RegistrationAvailabilityPanel";
import type { CustomFieldRenderProps } from "~/form";
import { SendouForm, useFormValue } from "~/form/SendouForm";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import {
	databaseTimestampToDate,
	dateToDatabaseTimestamp,
} from "~/utils/dates";
import * as Scrim from "../core/Scrim";
import type { loader as scrimsLoader } from "../loaders/scrims.server";
import { SCRIM } from "../scrims-constants";
import { scrimRequestFormSchema } from "../scrims-schemas";
import type { ScrimPost } from "../scrims-types";
import { requestStarts } from "../scrims-utils";
import { ScrimAvailabilityRows, useRosterFit } from "./ScrimAvailability";
import { WithFormField } from "./WithFormField";

export function ScrimRequestModal({
	post,
	close,
}: {
	post: ScrimPost;
	close: () => void;
}) {
	const { t, i18n } = useTranslation(["scrims"]);
	const data = useLoaderData<typeof scrimsLoader>();
	const teams = data.teams.filter(Scrim.hasEnoughMembersToScrim);
	const { formatter: timeFormatter } = useDateTimeFormat({
		hour: "numeric",
		minute: "numeric",
	});

	// only the starts still on offer: the server clips the roster schedules to
	// them, and defaulting to a time already past would show the whole roster
	// as unavailable. Once every start has passed the full list stays on offer.
	const timeOptions = post.rangeEndsAt
		? requestStarts({ post, now: data.availability.now }).map((startsAt) => {
				const date = databaseTimestampToDate(startsAt);

				return {
					value: String(date.getTime()),
					label: timeFormatter.format(date) ?? "",
				};
			})
		: [];

	return (
		<SendouDialog heading={t("scrims:requestModal.title")} onClose={close}>
			<SendouForm
				schema={scrimRequestFormSchema}
				defaultValues={{
					scrimPostId: post.id,
					from:
						teams.length > 0
							? { mode: "TEAM", teamId: teams[0].id }
							: {
									mode: "PICKUP",
									users: R.times(
										SCRIM.MAX_PICKUP_SIZE_EXCLUDING_OWNER,
										() => null,
									) as unknown as number[],
								},
					message: "",
					at: post.rangeEndsAt && timeOptions[0] ? timeOptions[0].value : null,
				}}
			>
				{({ FormField }) => (
					<>
						<div className="font-semi-bold text-lighter italic">
							{new Intl.ListFormat(i18n.language).format(
								post.users.map((u) => u.username),
							)}
						</div>
						{post.text ? (
							<div className="text-sm text-lighter italic">{post.text}</div>
						) : null}
						<Divider />
						<FormField name="from">
							{(props: CustomFieldRenderProps) => (
								<WithFormField usersTeams={teams} {...props} />
							)}
						</FormField>
						{post.rangeEndsAt ? (
							<FormField name="at" options={timeOptions} />
						) : null}
						<ScrimRequestAvailability post={post} />
						<FormField name="message" />
						<FormMessage type="info">{t("scrims:autoCancelInfo")}</FormMessage>
					</>
				)}
			</SendouForm>
		</SendouDialog>
	);
}

/** How the roster the request is made with fits the exact slot being asked for. */
function ScrimRequestAvailability({ post }: { post: ScrimPost }) {
	const { t } = useTranslation(["schedule"]);
	const from = useFormValue("from") as
		| { mode: "TEAM"; teamId: number }
		| { mode: "PICKUP" }
		| null;
	const at = useFormValue("at") as string | null;

	const teamId = from?.mode === "TEAM" ? from.teamId : undefined;
	const fit = useRosterFit({
		post,
		teamId,
		at: at ? dateToDatabaseTimestamp(new Date(Number(at))) : null,
	});

	if (teamId === undefined || !fit) return null;

	return (
		<div className="stack sm">
			<div className="text-sm font-semi-bold">
				{t("schedule:registration.title")}
			</div>
			<AvailabilityWindowText window={fit.fit.window} />
			<ScrimAvailabilityRows fit={fit} />
		</div>
	);
}
