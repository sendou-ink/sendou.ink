import * as LobbyRepository from "../LobbyRepository.server";

export const loader = async () => {
	return LobbyRepository.findAllForIndex();
};
