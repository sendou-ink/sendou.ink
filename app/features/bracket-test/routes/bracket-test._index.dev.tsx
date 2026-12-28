import { useContext } from "solid-js";
import { Bracket } from "~/features/tournament-bracket/components/Bracket";
import { BracketTestContext } from "../bracket-test-context";

export default function BracketTestIndex() {
	const bracket = useContext(BracketTestContext);

	return <Bracket bracket={bracket()} bracketIdx={0} />;
}
