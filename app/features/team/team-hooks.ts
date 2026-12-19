import { type Accessor, createContext, useContext } from "solid-js";
import { invariant } from "~/utils/invariant";
import type { TeamData } from "./api/team-queries";

/** The team of the `/t/:customUrl` layout (`queries.teamLayout`), for its pages. */
export const TeamContext = createContext<Accessor<TeamData>>();

/** The team of the `/t/:customUrl` pages with its user cards and podium placements, an accessor. */
export function useTeamData() {
	const data = useContext(TeamContext);
	invariant(data, "useTeamData used outside of the team layout");

	return data;
}
