// twin-of: StreamDeckSetup.tsx@9c60f72b76c4
import { dynamic, type JSX } from "@solidjs/web";
import { For } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { CircleCheck, Unplug, Usb } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useStreamDeck } from "../hooks";
import * as StreamDeck from "../stream-deck";
import styles from "./StreamDeckSetup.module.css";

/**
 * Connecting a Stream Deck: `children` tells what it does on this page, then which browsers and decks work, the
 * connect button or the deck connected, and `faces` laid out as on the deck, so the keys can be learned before
 * plugging one in.
 */
export function StreamDeckSetup(props: {
	faces: StreamDeck.KeyFace[];
	children: JSX.Element;
}) {
	const { t } = useTranslation(["common"]);
	const streamDeck = useStreamDeck();

	const problemText = () => {
		const problem = streamDeck.problem();
		if (!problem) return null;

		return problem.type === "unsupportedModel"
			? t("common:streamDeck.unsupportedModel", { name: problem.name })
			: problem.type === "drawFailed"
				? t("common:streamDeck.drawFailed", { message: problem.message })
				: t("common:streamDeck.openFailed");
	};

	return (
		<div class="stack md">
			<p class="text-sm text-lighter">
				{props.children} {t("common:streamDeck.elgatoApp")}
			</p>
			<p class="text-xs text-lighter">{t("common:streamDeck.support")}</p>
			{streamDeck.isAvailable() === false ? (
				<p class="text-sm text-warning">{t("common:streamDeck.noWebHid")}</p>
			) : streamDeck.connection() ? (
				<div class="stack horizontal sm items-center flex-wrap">
					<span class={styles.connected}>
						<CircleCheck size={18} />
						{t("common:streamDeck.connected", {
							name: streamDeck.connection()?.name ?? "",
						})}
					</span>
					<SendouButton
						size="small"
						variant="minimal-destructive"
						icon={<Unplug />}
						onClick={() => void streamDeck.disconnect()}
						testId="stream-deck-disconnect"
					>
						{t("common:streamDeck.disconnect")}
					</SendouButton>
				</div>
			) : (
				<SendouButton
					size="small"
					variant="outlined"
					icon={<Usb />}
					onClick={() => void streamDeck.connect()}
					isDisabled={streamDeck.isAvailable() === null}
					class="self-start"
					testId="stream-deck-connect"
				>
					{t("common:streamDeck.connect")}
				</SendouButton>
			)}
			{problemText() ? (
				<p class="text-sm text-warning">{problemText()}</p>
			) : null}
			<KeysPreview faces={props.faces} />
		</div>
	);
}

function KeysPreview(props: { faces: StreamDeck.KeyFace[] }) {
	const { t } = useTranslation(["common"]);

	return (
		<ol
			class={styles.keys}
			style={{ "--columns": String(StreamDeck.COLUMNS) }}
			aria-label={t("common:streamDeck.keys")}
			data-testid="stream-deck-keys"
		>
			<For each={props.faces} keyed={false}>
				{(face) => {
					const Icon = dynamic(() => face().icon);

					return (
						<li
							class={styles.key}
							style={{ "--key-background": StreamDeck.keyBackground(face()) }}
							data-selected={face().isSelected ? "true" : undefined}
							data-disabled={face().isDisabled ? "true" : undefined}
						>
							<Icon size={20} />
							<span class={styles.keyLabel}>{face().label}</span>
							{face().detail ? (
								<span class={styles.keyDetail}>{face().detail}</span>
							) : null}
						</li>
					);
				}}
			</For>
		</ol>
	);
}
