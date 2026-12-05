---
navItem: medal
type: feature
---
Stream queues for tournament cast channels

- Each cast channel gets an ordered queue of matches on the admin page's Stream tab, now open to streamers too. Add matches in one click from a list of ongoing and upcoming ones, or from the match page (like before)
- On broadcasts, Next match puts the next queued match on stream, so queueing a match never changes what the overlays show
- A match queued before it can be played is held until it goes on stream, "Let them play" releases it early
- The match page's admin tab queues the match for a channel and puts a queued match on stream
- Matches whose teams are already set (e.g. a whole round robin) can be queued before their bracket starts
- Swiss matches can be queued before their round starts: the next round's pairs show as soon as the current round is over, before its matches are generated
- Each match is rated 1–5 for closeness (with the favourite's expected win rate, from seeding skill) and for how high its teams are seeded. Future bracket matches show the teams expected to get there
- Upcoming matches show when they're expected to become playable, and queued matches when they're expected to go on stream
- Upcoming matches are grouped by round, can be sorted, filtered by round and searched by team name, and show how many matches each team already has queued
- The broadcast dashboard shows the next match in the queue with a Next match button and opens the channel's stream queue without leaving the page
- At a LAN a station can be linked to a cast channel to play its stream queue in order, also editable from the stations board. The match it plays is on stream by itself, the next one going on when its result is reported
