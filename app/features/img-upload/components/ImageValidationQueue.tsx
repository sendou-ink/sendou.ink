import { For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Check, Trash } from "~/components/icons/lucide";
import { UserLink } from "~/components/UserLink";
import { useMutation } from "~/hooks/useMutation";
import type { CommonUser } from "~/utils/kysely.server";
import * as mutations from "../api/image-validation-mutations";
import type { ImageUsage } from "../upload-constants";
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
	const validateImages = useMutation(mutations.validateImages);
	const rejectImage = useMutation(mutations.rejectImage);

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
									<FormWithConfirm
										dialogHeading={`Reject image submitted by ${image().submitter?.username ?? "a deleted user"}?`}
										submitButtonText="Reject"
										onConfirm={() => void rejectImage(image().id)}
									>
										<SendouButton
											icon={<Trash />}
											variant="minimal-destructive"
											size="small"
										>
											Reject
										</SendouButton>
									</FormWithConfirm>
								</div>
							</div>
						)}
					</For>
				</div>
				<SendouButton
					icon={<Check />}
					size="big"
					class="mx-auto"
					isPending={validateImages.pending()}
					onClick={() => {
						window.scrollTo({ top: 0 });
						void validateImages(props.images.map((image) => image.id));
					}}
				>
					All {props.images.length} above ok
				</SendouButton>
			</div>
		</Show>
	);
}
