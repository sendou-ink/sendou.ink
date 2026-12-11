// twin-of: FactCard.tsx@ff1769aa81e3
import type { JSX } from "@solidjs/web";
import { For } from "solid-js";
import styles from "./FactCard.module.css";

export interface FactCardItem {
	label: string;
	value: JSX.Element;
}

export function FactCardGrid(props: { facts: FactCardItem[] }) {
	const leftFacts = () => props.facts.filter((_, i) => i % 2 === 0);
	const rightFacts = () => props.facts.filter((_, i) => i % 2 === 1);

	return (
		<div class={styles.container}>
			<div class={styles.wrapper}>
				<div class={styles.column}>
					<For each={leftFacts()} keyed={(fact) => fact.label}>
						{(fact) => <Card label={fact().label} value={fact().value} />}
					</For>
				</div>
				{rightFacts().length > 0 ? (
					<>
						<div class={styles.divider} aria-hidden="true" />
						<div class={styles.column}>
							<For each={rightFacts()} keyed={(fact) => fact.label}>
								{(fact) => <Card label={fact().label} value={fact().value} />}
							</For>
						</div>
					</>
				) : null}
			</div>
		</div>
	);
}

function Card(props: FactCardItem) {
	return (
		<div class={styles.card}>
			<div class={styles.label}>{props.label}</div>
			<div class={styles.value}>{props.value}</div>
		</div>
	);
}
