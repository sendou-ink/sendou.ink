import { type MetaFunction, useLoaderData } from "react-router";
import { LocaleTime } from "~/components/LocaleTime";
import { Main } from "~/components/Main";
import { LogOutButton } from "~/features/auth/components/LogOutButton";
import { metaTags } from "~/utils/remix";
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
			<LogOutButton className="mt-4" />
		</Main>
	);
}
