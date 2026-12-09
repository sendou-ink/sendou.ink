import { LogOut } from "lucide-react";
import { useTranslation } from "react-i18next";
import { type MetaFunction, useLoaderData } from "react-router";
import { SendouButton } from "~/components/elements/Button";
import { LocaleTime } from "~/components/LocaleTime";
import { Main } from "~/components/Main";
import { metaTags } from "~/utils/remix";
import { LOG_OUT_URL } from "~/utils/urls";
import * as BanStatus from "../core/BanStatus";
import { loader } from "../loaders/suspended.server";

export { loader };

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Account suspended",
		location: args.location,
	});
};

export default function SuspendedPage() {
	const data = useLoaderData<typeof loader>();
	const { t } = useTranslation(["common"]);

	const ends = BanStatus.endsAt(data.banned);

	return (
		<Main>
			<h2>Account suspended</h2>
			{data.reason ? <div>Reason: {data.reason}</div> : null}
			{ends ? (
				<div>
					Ends:{" "}
					<LocaleTime
						date={ends}
						options={{
							month: "numeric",
							day: "numeric",
							year: "numeric",
							hour: "numeric",
							minute: "numeric",
						}}
						inline
					/>
				</div>
			) : (
				<div>
					Ends: <i>no end time set</i>
				</div>
			)}
			<form method="post" action={LOG_OUT_URL} className="mt-4">
				<SendouButton
					size="small"
					variant="outlined"
					icon={<LogOut />}
					type="submit"
				>
					{t("common:header.logout")}
				</SendouButton>
			</form>
		</Main>
	);
}
