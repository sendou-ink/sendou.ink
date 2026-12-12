// twin-of: admin.streams.tsx@94ea34d5780d

import { For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { LocaleTime } from "~/components/LocaleTime";
import { Main } from "~/components/Main";
import { SendouForm } from "~/form/SendouForm";
import { useLoaderData } from "~/glue/matches";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import { smallImageUrl } from "~/utils/urls";
import { createExternalStreamSchema } from "../admin-schemas";
import type { loader } from "../loaders/admin.streams.server";
import styles from "./admin.streams.module.css";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "External streams",
		location: args.location,
	});
};

export default function AdminStreamsPage() {
	return (
		<Main class="stack lg">
			<SendouForm
				schema={createExternalStreamSchema}
				title="Add external stream"
			>
				{({ FormField }) => (
					<>
						<FormField name="name" />
						<FormField name="url" />
						<FormField name="avatar" />
						<FormField name="startTime" />
					</>
				)}
			</SendouForm>
			<ExternalStreamList />
		</Main>
	);
}

function ExternalStreamList() {
	const data = useLoaderData<typeof loader>();

	return (
		<Show
			when={data.streams.length > 0}
			fallback={<div class="text-lighter">No external streams</div>}
		>
			<div class="stack md">
				<h2>Current external streams</h2>
				<ul class="stack sm">
					<For each={data.streams} keyed={(stream) => stream.id}>
						{(stream) => (
							<li class={styles.streamRow}>
								{stream().avatarUrl ? (
									<img
										src={smallImageUrl(stream().avatarUrl!)}
										alt=""
										class={styles.streamAvatar}
									/>
								) : null}
								<div class="stack xxs">
									<a href={stream().url} class="text-main-forced">
										{stream().name}
									</a>
									<span class="text-xs text-lighter">
										<LocaleTime
											date={stream().startsAt}
											inline
											options={{
												month: "numeric",
												day: "numeric",
												hour: "numeric",
												minute: "numeric",
											}}
										/>
									</span>
								</div>
								<FormWithConfirm
									dialogHeading={`Delete external stream "${stream().name}"?`}
									fields={[
										["_action", "DELETE"],
										["id", stream().id],
									]}
								>
									<SendouButton variant="minimal-destructive" class="ml-auto">
										Delete
									</SendouButton>
								</FormWithConfirm>
							</li>
						)}
					</For>
				</ul>
			</div>
		</Show>
	);
}
