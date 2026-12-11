// twin-of: FeedTrophy.tsx@7a9d59c231c5
import { createSignal } from "solid-js";
import { Trophy } from "~/features/trophies/components/Trophy";
import { TrophyShowcaseModal } from "~/features/trophies/components/TrophyShowcase";
import styles from "./FeedTrophy.module.css";

/** A won trophy that opens big when clicked. */
export function FeedTrophy(props: {
	trophy: { id: number; name: string; model: string; code: string | null };
	tier: number | null;
}) {
	const [isOpen, setIsOpen] = createSignal(false);

	return (
		<>
			<button
				type="button"
				class={styles.button}
				onClick={() => setIsOpen(true)}
				aria-label={props.trophy.name}
			>
				<Trophy
					model={props.trophy.model}
					code={props.trophy.code}
					tier={props.tier}
					paused={isOpen()}
					staticOnSoftwareRendering
					disableCameraControls
					fps={30}
				/>
			</button>
			{isOpen() ? (
				<TrophyShowcaseModal
					trophy={props.trophy}
					onClose={() => setIsOpen(false)}
				/>
			) : null}
		</>
	);
}
