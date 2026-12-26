import { type Accessor, createContext } from "solid-js";
import type { Bracket } from "~/features/tournament-bracket/core/Bracket";

export const BracketTestContext = createContext<Accessor<Bracket>>();
