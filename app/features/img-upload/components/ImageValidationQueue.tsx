import { Check, Trash } from "lucide-react";
import { ActionButton } from "~/components/ActionButton";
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
export function ImageValidationQueue({
	images,
	unvalidatedCount,
}: {
	images: ImageToValidate[];
	unvalidatedCount: number;
}) {
	if (images.length === 0) {
		return <p className="text-center text-lighter italic">All validated!</p>;
	}

	return (
		<div className="stack lg">
			<p className="text-lighter text-sm">
				{unvalidatedCount} waiting, showing the oldest {images.length}
			</p>
			<div className={styles.grid}>
				{images.map((image) => (
					<div key={image.id} className={styles.card}>
						<span className={styles.usage} data-testid="image-usage">
							{USAGE_LABELS[image.usage]}
						</span>
						<a href={image.url} target="_blank" rel="noreferrer">
							<img
								src={image.url}
								alt=""
								className={styles.image}
								data-testid="image-to-validate"
							/>
						</a>
						<div className={styles.footer}>
							{image.submitter ? (
								<UserLink user={image.submitter} size="xxs" />
							) : (
								<span className="text-lighter text-sm">Deleted user</span>
							)}
							<ActionButton
								schema={validateImageSchema}
								action="REJECT_IMAGE"
								fields={{ imageId: image.id }}
								confirm={{
									dialogHeading: `Reject image submitted by ${image.submitter?.username ?? "a deleted user"}?`,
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
				))}
			</div>
			<ActionButton
				schema={validateImageSchema}
				action="VALIDATE_IMAGES"
				fields={{ imageIds: images.map((image) => image.id) }}
				icon={<Check />}
				size="big"
				className="mx-auto"
				onClick={() => window.scrollTo({ top: 0 })}
			>
				All {images.length} above ok
			</ActionButton>
		</div>
	);
}
