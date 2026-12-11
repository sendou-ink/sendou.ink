// twin-of: bracket-test.index.tsx@f600216b7508
import { useContext } from "solid-js";
import { Bracket } from "~/features/tournament-bracket/components/Bracket";
import { BracketTestContext } from "./bracket-test";

export default function BracketTestIndex() {
	const bracket = useContext(BracketTestContext);

	return <Bracket bracket={bracket()} bracketIdx={0} />;
}
