// twin-of: tiers.tsx@10a4ccd5378b

import { TierImage } from "~/components/Image";
import { Main } from "~/components/Main";
import {
	TIERS,
	USER_LEADERBOARD_MIN_ENTRIES_FOR_LEVIATHAN,
} from "~/features/mmr/mmr-constants";
import { ordinalToSp } from "~/features/mmr/mmr-utils";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import { metaTags, ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";

import type { loader } from "../loaders/tiers.server";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "SendouQ - Tiers",
		description:
			"Information about the tiers in SendouQ. From Leviathan+ to Iron.",
		image: ogPageImage("sendouq"),
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: ["q"],
};

export default function TiersPage() {
	const data = useLoaderData<typeof loader>();
	const { t } = useTranslation(["q"]);

	return (
		<Main halfWidth class="stack md">
			{TIERS.map((tier) => {
				const neededOrdinal = () =>
					data.intervals.find((i) => !i.isPlus && i.name === tier.name)
						?.neededOrdinal;
				return (
					<div class="stack horizontal sm items-center">
						<TierImage tier={{ isPlus: false, name: tier.name }} width={150} />
						<div>
							<div class="text-lg font-bold">{tier.name}</div>
							<div class="text-lg font-bold text-lighter">
								{tier.percentile}%
							</div>
							{neededOrdinal() ? (
								<>
									<div class="text-xs font-semi-bold text-lighter">
										{t("q:tiers.currentCriteria")}
									</div>
									<div class="text-sm font-semi-bold text-lighter">
										{ordinalToSp(neededOrdinal()!)}SP
									</div>
								</>
							) : null}
						</div>
					</div>
				);
			})}
			<p>{t("q:tiers.info.p1")}</p>
			<p>
				{t("q:tiers.info.p2", {
					usersMin: USER_LEADERBOARD_MIN_ENTRIES_FOR_LEVIATHAN,
				})}
			</p>
			<div>
				{t("q:tiers.info.p3")}
				<TierImage tier={{ isPlus: true, name: "BRONZE" }} width={32} />
			</div>
		</Main>
	);
}
