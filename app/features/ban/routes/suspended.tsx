import { Show } from "solid-js";
import { LocaleTime } from "~/components/LocaleTime";
import { Main } from "~/components/Main";
import { LogOutButton } from "~/features/auth/components/LogOutButton";
import { useLoaderData } from "~/glue/matches";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import * as BanStatus from "../core/BanStatus";
import type { loader } from "../loaders/suspended.server";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Account suspended",
		location: args.location,
	});
};

export default function SuspendedPage() {
	const data = useLoaderData<typeof loader>();

	const ends = () => BanStatus.endsAt(data.banned);

	return (
		<Main>
			<h2>Account suspended</h2>
			{data.reason ? <div>Reason: {data.reason}</div> : null}
			<Show
				when={ends()}
				fallback={
					<div>
						Ends: <i>no end time set</i>
					</div>
				}
			>
				{(endsAt) => (
					<div>
						Ends:{" "}
						<LocaleTime
							date={endsAt()}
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
				)}
			</Show>
			<LogOutButton class="mt-4" />
		</Main>
	);
}
