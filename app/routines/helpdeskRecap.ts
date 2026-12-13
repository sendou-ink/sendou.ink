import { subDays } from "date-fns";
import * as HelpdeskRecap from "~/features/helpdesk/core/HelpdeskRecap";
import * as HelpdeskRepository from "~/features/helpdesk/HelpdeskRepository.server";
import * as ImageRepository from "~/features/img-upload/ImageRepository.server";
import * as UserReportRepository from "~/features/user-report/UserReportRepository.server";
import { sendHelpdeskDiscordWebhook } from "~/modules/discord-webhook.server";
import { getFixedTForLanguage } from "~/modules/i18n/i18next.server";
import { Routine } from "./routine.server";

/** Posts the site staff's daily helpdesk recap to Discord, also when nothing is waiting. */
export const HelpdeskRecapRoutine = new Routine({
	name: "HelpdeskRecap",
	func: async () => {
		const t = await getFixedTForLanguage("en-US", ["helpdesk"]);
		const now = new Date();

		sendHelpdeskDiscordWebhook(
			HelpdeskRecap.build({
				posts: await HelpdeskRepository.findAllUnresolvedSiteForRecap(),
				unvalidatedImageCount: await ImageRepository.countAllUnvalidated(),
				lastDayUserReportCount: await UserReportRepository.countSince(
					subDays(now, 1),
				),
				now,
				categoryName: (category) => t(`helpdesk:categories.${category}.name`),
			}),
		);
	},
});
