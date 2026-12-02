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
- Streamers can now open the Stream tab too
