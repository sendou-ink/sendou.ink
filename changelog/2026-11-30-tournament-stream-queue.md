---
# XXX: define the changelog entry once the stream queue epic is done
navItem: medal
type: feature
---
Stream queues for tournament cast channels

- Each cast channel gets an ordered queue of matches on the admin page's Stream tab, with a list of ongoing and upcoming matches to add from in one click
- Next match puts the next queued match on stream, queueing no longer changes what is on stream
- A match queued before it can be played is held until it goes on stream, "Let them play" releases it early
- Matches can be queued before their bracket starts, and the next swiss round's matches as soon as the current round is over
- Upcoming matches are grouped by round, and a round you already picked a match from folds away
- The upcoming matches list shows how many matches each team already has waiting in the stream queues
- Each match is rated 1–5 for closeness (with the favourite's expected win rate, from seeding skill) and for how high its teams are seeded, and future bracket matches show the teams expected to get there
- Every upcoming match shows when it's expected to become playable, and every queued match when it's expected to go on stream, flagging when the teams would wait for the stream (or the stream for the teams)
- The upcoming matches can be sorted by when they become playable, closeness or seed quality, filtered by round and searched by team name. Matches more than 90 minutes out are tucked behind "Show later matches"
- Streamers can now open the Stream tab too
- "Take off stream" ends the match on stream without putting another one on
- A broadcast puts no match on air until your first Take, so queueing a match before the show never changes what is on air
- At a LAN a station can be linked to a cast channel: it becomes the stream station, playing that channel's stream queue in its order, and moving matches on and off it on the stations board edits the queue
- The broadcast dashboard shows the match up next on the channel with a Next match button, and opens the channel's stream queue in a dialog without leaving the page
