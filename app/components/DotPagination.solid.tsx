// twin-of: DotPagination.tsx@e0fd61aafaf7
import { Repeat } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import styles from "./DotPagination.module.css";

export function DotPagination(props: {
	pagesCount: number;
	currentPage: number;
	setPage: (page: number) => void;
	ariaLabelPrefix: string;
	"data-testid"?: string;
	class?: string;
}) {
	return (
		<div class={[styles.pagination, props.class]}>
			<Repeat count={props.pagesCount}>
				{(i) => (
					<SendouButton
						variant="minimal"
						aria-label={`${props.ariaLabelPrefix} page ${i + 1}`}
						onClick={() => props.setPage(i + 1)}
						class={
							props.currentPage === i + 1
								? `${styles.button} ${styles.buttonActive}`
								: styles.button
						}
						data-testid={props["data-testid"]}
					>
						{i + 1}
					</SendouButton>
				)}
			</Repeat>
		</div>
	);
}
