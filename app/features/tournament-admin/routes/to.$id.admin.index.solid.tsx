// twin-of: to.$id.admin.index.tsx@4b104bf7eaf4
import type { JSX } from "@solidjs/web";

/** Shared by the teams table (index) and the registration editor as sibling routes, so the editor replaces the table instead of a modal. */
export default function TournamentAdminTeamsLayout(props: {
	children?: JSX.Element;
}) {
	return <>{props.children}</>;
}
