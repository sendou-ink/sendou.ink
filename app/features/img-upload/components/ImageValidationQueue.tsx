import { For, Show } from "solid-js";
import { ActionButton } from "~/components/ActionButton";
import { Check, Trash } from "~/components/icons/lucide";
import { UserLink } from "~/components/UserLink";
import type { CommonUser } from "~/utils/kysely.server";
import type { ImageUsage } from "../upload-constants";
import { validateImageSchema } from "../upload-schemas";
import styles from "./ImageValidationQueue.module.css";

const USAGE_LABELS: Record<ImageUsage, string> = {
	ART: "Art",
	TEAM_AVATAR: "Team avatar",
	TEAM_BANNER: "Team banner",
	TOURNAMENT_LOGO: "Tournament logo",
	EVENT_LOGO: "Event logo",
};

interface ImageToValidate {
	id: number;
	url: string;
	usage: ImageUsage;
	submitter: CommonUser | null;
}

/** The next unvalidated images for staff to approve all at once or reject one by one. */
export function ImageValidationQueue(props: {
	images: ImageToValidate[];
	unvalidatedCount: number;
}) {
	return (
		<Show
			when={props.images.length > 0}
			fallback={<p class="text-center text-lighter italic">All validated!</p>}
		>
			<div class="stack lg">
				<p class="text-lighter text-sm">
					{props.unvalidatedCount} waiting, showing the oldest{" "}
					{props.images.length}
				</p>
				<div class={styles.grid}>
					<For each={props.images} keyed={(image) => image.id}>
						{(image) => (
							<div class={styles.card}>
								<span class={styles.usage} data-testid="image-usage">
									{USAGE_LABELS[image().usage]}
								</span>
								<a href={image().url} target="_blank" rel="noreferrer">
									<img
										src={image().url}
										alt=""
										class={styles.image}
										data-testid="image-to-validate"
									/>
								</a>
								<div class={styles.footer}>
									<Show
										when={image().submitter}
										fallback={
											<span class="text-lighter text-sm">Deleted user</span>
										}
									>
										{(submitter) => <UserLink user={submitter()} size="xxs" />}
									</Show>
									<ActionButton
										schema={validateImageSchema}
										action="REJECT_IMAGE"
										fields={{ imageId: image().id }}
										confirm={{
											dialogHeading: `Reject image submitted by ${image().submitter?.username ?? "a deleted user"}?`,
											submitButtonText: "Reject",
											submitButtonVariant: "destructive",
										}}
										icon={<Trash />}
										variant="minimal-destructive"
										size="small"
									>
										Reject
									</ActionButton>
								</div>
							</div>
						)}
					</For>
				</div>
				<ActionButton
					schema={validateImageSchema}
					action="VALIDATE_IMAGES"
					fields={{ imageIds: props.images.map((image) => image.id) }}
					icon={<Check />}
					size="big"
					class="mx-auto"
					onClick={() => window.scrollTo({ top: 0 })}
				>
					All {props.images.length} above ok
				</ActionButton>
			</div>
		</Show>
	);
}
