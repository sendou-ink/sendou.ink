import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { LocaleTime } from "~/components/LocaleTime";
import { Main } from "~/components/Main";
import { SendouForm } from "~/form/SendouForm";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useMutation } from "~/hooks/useMutation";
import { smallImageUrl } from "~/utils/urls";
import { externalStreamSchema } from "../admin-schemas";
import * as queries from "../api/admin-queries";
import * as mutations from "../api/external-stream-mutations";
import styles from "./admin_.streams.module.css";

export const route = defineFileRoute("/admin/streams", {
	preload: () => void queries.externalStreams(),
});

export default function AdminStreamsPage() {
	useMetaTags(() => ({ title: "External streams" }));

	return (
		<Main class="stack lg">
			<SendouForm
				schema={externalStreamSchema}
				mutation={mutations.createExternalStream}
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
	const streams = createMemo(() => queries.externalStreams());
	const deleteExternalStream = useMutation(mutations.deleteExternalStream);

	return (
		<Show
			when={streams().length > 0}
			fallback={<div class="text-lighter">No external streams</div>}
		>
			<div class="stack md">
				<h2>Current external streams</h2>
				<ul class="stack sm">
					<For each={streams()} keyed={(stream) => stream.id}>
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
									onConfirm={() => void deleteExternalStream(stream().id)}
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
