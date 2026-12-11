// twin-of: useSpoilerFree.ts@2c1864b23c62
import * as v from "valibot";
import { useUser } from "~/features/auth/core/user";
import { usePersistedState } from "~/modules/persisted-state/hooks";
import * as PersistedState from "~/modules/persisted-state/persisted-state";

/** @internal */
export const revealedTournamentsPersisted = PersistedState.define({
	key: "spoilerFreeRevealed",
	storage: "session",
	schema: v.array(v.number()),
	default: [],
});

/** Spoiler free mode of the user: `isEnabled` is an accessor, `isCensored` reads reactively when called in JSX or a memo. */
export function useSpoilerFree() {
	const user = useUser();
	const [revealedIds, setRevealedIds] = usePersistedState(
		revealedTournamentsPersisted,
	);

	const isEnabled = () => Boolean(user()?.preferences.spoilerFreeMode);

	const isCensored = (tournamentId: number) =>
		isEnabled() && !revealedIds().includes(tournamentId);

	const reveal = (tournamentId: number) => {
		setRevealedIds((previous) => [...previous, tournamentId]);
	};

	const hide = (tournamentId: number) => {
		setRevealedIds((previous) => previous.filter((id) => id !== tournamentId));
	};

	return { isEnabled, isCensored, reveal, hide };
}
