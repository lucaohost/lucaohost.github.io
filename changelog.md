# Changelog

## 2.15.16 - 2027-01-01

### Changed
- On the phone click wheel, `list` moved to the right side of its page, with `liked` on the left and `music song` still at the bottom. The next page now has `login` on the left, `clear` on the right and `tgif` at the bottom.

## 2.15.15 - 2026-12-31

### Fixed
- `previous music` and `next music` now walk the randomized songs stack shown by `list` without removing songs from it. Previous goes to the older song below, next returns to the newer song above, and only next at the top randomizes a new song onto the top. Calling `list` between them keeps the current place in the stack.

## 2.15.14 - 2026-12-31

### Changed
- Tapping `VOL` on the phone click wheel now shows a highlighted system joke reading that the volume button is just 4fun and the phone still owns the real volume, ending with a winking face instead of a final period.

## 2.15.13 - 2026-12-31

### Changed
- Tapping `VOL` on the phone click wheel now shows a highlighted system joke reading that the volume button is just 4fun and the phone still owns the real volume.

## 2.15.12 - 2026-12-31

### Added
- Tapping `VOL` on the phone click wheel now shows a highlighted system joke admitting the button is just for fun and the phone still owns the real volume.

## 2.15.11 - 2026-12-31

### Changed
- On a phone, the previous, next and play and pause icons on the click wheel are about 30% smaller again, with the play triangle and pause bars in the center still sitting close together as one symbol.

## 2.15.10 - 2026-12-31

### Changed
- On a phone, the previous, next and play and pause icons on the click wheel are about 30% smaller, and the play triangle and pause bars in the center sit closer together as one symbol.

## 2.15.9 - 2026-12-31

### Fixed
- The previous, next and play and pause icons on the click wheel are finally big. A generic keyboard icon rule was silently overriding their size and keeping them tiny.

## 2.15.8 - 2026-12-31

### Changed
- On a phone, the top and bottom outer corners of the MP4 body are square again, while the rounded shoulders in the middle, where the screen half meets the click wheel half, stay as they are.

## 2.15.7 - 2026-12-31

### Changed
- On a phone, the corners of the MP4 body are now rounded, including the shoulders where the screen half meets the click wheel half.
- The previous, next and play and pause icons on the click wheel are now twice as large.

## 2.15.6 - 2026-12-31

### Changed
- On a phone, the screen now has the same spacing below it as on the sides, with a thin dark gray edge under the silver frame separating it from the lower half of the MP4.

## 2.15.5 - 2026-12-31

### Changed
- The `changelog` command is now nicely formatted, with each version in the same highlight as other system messages, clear section labels, bulleted items and command names set apart.

### Fixed
- `Incorrect password.` after a failed `login` now appears inside the same highlight as the other system messages.

## 2.15.4 - 2026-12-31

### Fixed
- The `tgif` countdown now stays inside the same blue highlight as its heading, instead of the time left falling below the highlighted block.

## 2.15.3 - 2026-12-31

### Fixed
- On a phone, spinning the click wheel now swaps command pages only when the finger crosses into the next quadrant, never while dragging inside the same quadrant. The quadrant under the finger is lightly highlighted in the same MP4 blue while the ring is held.

## 2.15.2 - 2026-12-31

### Changed
- The site icon no longer has the green terminal cursor. Its play and pause symbol is about 30% smaller, with small rounded rectangles at the top and bottom of the click wheel and left and right arrows on the sides.

## 2.15.1 - 2026-12-31

### Changed
- The site icon is now a white MP4 click wheel on a blue screen, with play and pause in the center and a green terminal cursor underneath. The browser tab, home screen and installed app icons all use the new artwork.

## 2.15.0 - 2026-12-31

### Added
- On a phone, while a finger holds the outer ring of the click wheel, faint quadrant divisions fade in on the ring, marking where each command sector starts and ends while spinning through the pages. They disappear when the finger lifts.
- On a phone, the previous, next and play and pause icons on the click wheel are 40% larger.

## 2.14.0 - 2026-12-31

### Added
- On a phone, dragging a finger around the outer ring of the click wheel, outside the center button, spins through the command pages like the real MP4 wheel. Every 45 degrees of travel swaps the left, right and bottom commands, clockwise forward and counterclockwise back, wrapping around to the classic wheel. A plain tap still runs its command, and spinning never fires the command the finger landed on.

## 2.13.0 - 2026-12-31

### Changed
- On a phone, the `more commands` button is gone. Tapping `MENU` cycles the click wheel through the other commands, swapping the left, right and bottom positions each time until it returns to the classic MP4 wheel, with play and pause always in the center starting `music`. `help` is back as a button on the last wheel page.
- On a phone, the previous, next and play and pause icons are larger and taller, closer to the real MP4 wheel.
- On a phone, the space around the click wheel is even on the top, sides and bottom, and the bottom border of the screen is no longer cut off by the wheel panel.

## 2.12.3 - 2026-12-31

### Changed
- While signed in, the terminal prompt and title now read `logged@bash` instead of `lucas@bash`, so it is clear at a glance that the session is signed in. Signed out, they still read `lucaohost@bash`.

## 2.12.2 - 2026-12-30

### Fixed
- On a phone, links in the output, like `Rickrolled` in `rick`, the changelog version and date, and the other bluish text on the blue LCD screen are a much lighter blue, with links underlined, so they stay easy to read.
- On a phone, `MENU` and `VOL` lettering is bolder like the MP4 photo, and the previous, next and play and pause icons are about 30% larger and centered.
- System responses like `logout`, `install` and `tgif` get the same soft heading highlight as `list`, and system headings no longer end with a colon.
- On a phone, long wheel labels like `changelog`, `music song` and `lucaohost` use smaller text so they no longer crowd the center button.

## 2.12.1 - 2026-12-30

### Changed
- `previous music` now consumes the top of the previous randomized songs stack, playing it and removing it from the stack, instead of only walking this session's history.
- On a phone, the first click wheel sits closer to the MP4 reference: matte white wheel and center button with soft gradient, shading and depth around the outer ring and the center divider, thin light-gray `MENU` and `VOL` lettering, and the original bar-and-double-arrow side icons and play and pause symbol at the reference proportions.

## 2.12.0 - 2026-12-30

### Added
- On a phone, the first click wheel now matches the MP4 reference: `MENU` on top opens every command, previous and next song sit on the sides, play and pause sits in the center and starts `music`, and `VOL` at the bottom opens a volume bar that the side buttons adjust. The remaining commands stay under `more commands`.
- `menu`, `previous music` and `next music` work as commands too.

## 2.11.4 - 2026-12-30

### Changed
- The randomized history is now called previews randomized songs, and the heading right after `music`, `list` and `liked` gets a soft, balanced highlight.
- The `kali` caption no longer ends with a colon.
- On a phone, the `social` cards match the blue LCD palette with strong contrast. Desktop stays as it was.

### Fixed
- On a phone, the letter keyboard keeps its natural key proportions, sitting at the bottom of the panel with empty space above it instead of stretching the keys to fill the wheel's height.

## 2.11.3 - 2026-12-30

### Changed
- On a phone, the `share` card matches the blue LCD screen and silver frame instead of the desktop green.
- On a phone, `install` says plainly that automatic install is desktop only and shows the mobile path.
- `exit` now says so when the browser will not let the tab close itself, instead of doing nothing.

## 2.11.2 - 2026-12-30

### Fixed
- On a phone, the bottom of the screen stays dark graphite like the MP4 frame instead of turning white around the system shortcuts.
- On a phone, `more commands` is one clean silver pill button, with no white band across its rounded shape.
- On a phone, `help`, `list`, `liked` and `changelog` open with the command you ran visible at the top and the start of the output right under it.
- On a phone, switching between the command wheel and the letter keyboard no longer changes the size of the player screen.
- On a phone, `rick` and `kali` keep the command and their first line on screen, with a smaller GIF and photo under them.
- `music` starts faster. The song is picked while the history loads, and remembering the song no longer holds the player back.

## 2.11.1 - 2026-12-30

### Changed
- On a phone, the MP4 frame is metallic graphite with a blue LCD-style terminal screen and a silver click wheel, closer to the reference player.
- On a phone, `help` takes the left spot on the first wheel page, and `help` itself is a compact two-column grid of tappable commands with short descriptions, so it fits the small screen.
- On a phone, the `more commands` label sits above its page dots instead of on top of them.

## 2.11.0 - 2026-12-30

### Changed
- On a phone, the terminal sits in a black MP4-style frame and the commands live on a big white click wheel under it, with `music` always in the center and four main commands around it. A `more commands` button swaps the commands around the wheel.

### Fixed
- On a phone, tapping `music song` no longer cancels itself. The extra touch and click events from the same tap are ignored after the keyboard opens, so it stays ready for the song name.

## 2.10.1 - 2026-12-30

### Fixed
- On a phone, the command wheel is two clean rings around `music`, with every command label fully readable and no dark disc behind it.
- On a phone, `music song` says what to type, keeps the `music ` prefix while typing, and waits for a song name instead of playing a random song on an empty Enter.
- On a phone, the `rick` GIF is smaller, so the message and the GIF fit on the screen together.

## 2.10.0 - 2026-12-30

### Changed
- On a phone, the terminal opens with an iPod-style command wheel instead of the letter keyboard. `music` is the big button in the center and every other `help` command sits around it.
- On a phone, tapping `login` or `music song` brings the letter keyboard back just for typing, and the wheel returns after Enter.

## 2.9.0 - 2026-10-04

### Added
- In `help`, tapping a command name runs that command and keeps it in the history. Scrolling across the name does not run it.
- Tapping `music song` leaves `music ` ready to type.

### Changed
- The snooker ranking, match history, and reports use a snooker icon.

### Fixed
- On a phone, the Spotify loading message is the width of the player, with the radio and next buttons already beside it.
- `exit` and the terminal close button close the browser tab.

## 2.8.0 - 2026-10-03

### Added
- Pressing Enter with nothing typed plays a random liked song for a visitor, the same as it does for Lucas.
- `help` says, under `music`, that an empty Enter plays a song.

### Changed
- The Enter key shows a return arrow with a small music note.
- The site icon is a terminal prompt with a music note.

### Fixed
- On a phone, `music` shows the whole Loading Spotify message while the player is still opening.

## 2.7.0 - 2026-10-01

### Added
- The on-screen keyboard vibrates on each key.
- `install` adds this site to the home screen on a phone or a computer. The same control sits in the terminal bar.
- Pressing Enter with nothing typed plays a random liked song while Lucas is signed in.

### Changed
- Share this site is a card with the address.
- `list` shows randomized songs from the newest one at the top down to the oldest.

### Fixed
- The terminal prompt and the randomized-song list follow Lucas as soon as the saved sign-in is ready.
- A song played with `music` or `next music` is saved only on the list of whoever is signed in, and that song is the first one `list` shows.
- Typing after pressing play on Spotify returns to the terminal cursor and keeps the key.

## 2.6.4 - 2026-10-01

### Fixed
- The radio button starts that song's radio as soon as Spotify opens.

## 2.6.3 - 2026-10-01

### Fixed
- The radio button opens that song's radio playlist and starts it playing, with similar songs queued after it.

## 2.6.2 - 2026-10-01

### Fixed
- The radio button opens that song's radio and starts it playing, with similar songs queued after it.

## 2.6.1 - 2026-10-01

### Fixed
- A wrong password in the terminal says the password is incorrect.
- Snooker sign-in says the password is incorrect.

### Changed
- The snooker password box no longer cuts the password short.

## 2.6.0 - 2026-10-01

### Added
- Pressing Enter with nothing typed starts a new line. The name on that line stays lucas@bash while Lucas is signed in.

### Fixed
- The radio button opens Spotify already playing that song, on a computer and on a phone.
- `exit` closes the browser tab.

## 2.5.0 - 2026-09-30

### Added
- A command that takes a moment shows a loading status in the terminal.
- The ranking, match history, and reports show a skeleton while their data is loading.

### Changed
- `list` opens the randomized songs without waiting for every liked song to load.

### Fixed
- Lucas can clear the visitors' randomized songs after signing in.
- Match history cards on a phone stay one color in light mode. The table on a computer still alternates rows.

## 2.4.0 - 2026-09-30

### Added
- Likely command typos are explained and run automatically in the terminal.
- Lucas can use `clear visitor music` to clear the visitors' randomized-song list.

### Changed
- `login` names lucas@lucaohost.app when it asks for the password, and the successful sign-in message no longer ends with a period.
- Match confirmation uses a clear winners-and-losers card that fits phones and computers.
- Match history becomes compact cards on a phone instead of a wide scrolling table.
- The signed-out `clear music` message puts the login instruction on a new line.

### Fixed
- Saving a match opens sharing immediately again on phones and computers.
- Hidden players no longer appear in the snooker sign-in list.
- Only Lucas can reveal or download the snooker backup.

## 2.3.0 - 2026-09-30

### Changed
- The ranking sign-in opens a small card from the corner and shows Entrar, or the signed-in name.
- `login` asks for Password, the way a terminal does.
- While Lucas is signed in, the terminal prompt reads lucas@bash.
- Radio sits in a round button above Next, on the right of the Spotify player.

## 2.2.1 - 2026-09-30

### Changed
- Sign-in shows @lucaohost.app beside the account name.

## 2.2.0 - 2026-09-30

### Added
- `login` and `logout`. Sign-in is the account name with the domain fixed beside it.
- The ranking has a sign-in icon. Once someone is in, that same spot becomes the sign-out icon.
- Saving a match asks for confirmation, and the history names who added it.
- Each Spotify player has a Rádio link that opens that song's radio.

### Changed
- A match can be saved only while a player is signed in, without PIN boxes.
- Adding a player, changing a password, hiding a player, and deleting a match need Lucas signed in. Deleting a match also takes those wins and games back.
- `music` and `list` keep a visitor list, and a separate list while Lucas is signed in. `clear music` clears only Lucas's list.
- The social list is a stack of links, and a drag no longer opens one.
- Backup leaves passwords out.
- The terminal caret on a computer is a thick green block.

## 2.1.3 - 2026-09-29

### Fixed
- Choosing a song in `list` while `music` is still playing keeps that song going.
- A play tap in `list` or `liked` starts the song while the list stays put. The player remains on screen, so playback does not wait until you scroll back up to it.

## 2.1.2 - 2026-09-29

### Changed
- `list` after `music` or `next music` leaves the song that is already playing. Choosing a row starts playback from the list, and the following songs continue from there.

## 2.1.1 - 2026-09-29

### Fixed
- Choosing another song in `list` or `liked` while one is still loading plays that song in the player already open.

## 2.1.0 - 2026-09-29

### Added
- `music` with a song name shows a spinner and holds scrolling and typing while Spotify searches.

### Changed
- Next is a round skip button beside the player.
- A song picked from `list` or `liked` starts in the player already open.
- `music` with a song name plays a liked match immediately when the name is already known.

### Fixed
- `list` no longer shows numbered rows that have no song name.

## 2.0.1 - 2026-09-29

### Changed
- Next sits on the right side of the Spotify player.

### Fixed
- `liked` and `list` play the next song when the current one ends.
- Choosing another song stops the one already playing, including when the next one is slow to start.
- Dragging or scrolling across Next does not play another song. A tap still does.

## 2.0.0 - 2026-09-29

### Changed
- Randomized songs use the `list` command.

### Fixed
- `list` plays the next song when the current one ends.
- Choosing another song stops the one already playing when the next one is slow to start.
- Dragging or scrolling across Next no longer plays another song. A tap still does.

## 1.5.1 - 2026-09-29

### Fixed
- `liked` and `list music` start the first song.
- A slow play button turns into a loading icon until the song starts. Other play buttons and scrolling wait.
- Dragging across a play icon no longer starts the song. Playback starts on a tap.

## 1.5.0 - 2026-09-29

### Added
- `list music` plays a song from its play icon.

### Changed
- The desktop terminal has a window bar and a thinner scrollbar.
- Liked songs and randomized songs start from a play icon. The song name does not start playback.
- `liked` plays the next song when the current one ends.

### Fixed
- `exit` leaves the terminal again.
- Scrolling the song list on the phone no longer starts a song.
- Choosing a song from a list keeps the screen where it is.

## 1.4.0 - 2026-09-29

### Added
- `changelog` lists site updates and dates.
- `list music` lists songs already randomized, with the count against the full playlist.
- `music` followed by a song name plays that song from Spotify.
- Randomized songs are stored in Firebase, so the history survives when the browser clears local storage.

### Changed
- Liked songs are the 100 most recently added, newest first. The Spotify playlist player was showing the oldest tracks at the top.
- Phone keyboard keys keep a short green highlight after a tap.

### Fixed
- `rick` keeps the terminal at the end after the picture and the song finish loading.

## 1.3.0 - 2026-09-29

### Added
- Holding backspace repeats the delete.
- Arrow keys recall earlier commands on desktop.
- Spotify embeds show a loading state while the player starts.

## 1.2.0 - 2026-09-28

### Added
- Fixed QWERTY keyboard on the phone terminal.
- The next liked song can start on its own.
- Snooker ranking for the closed 2024 season.
- 2026 players can be hidden from the public tables.

### Fixed
- One song keeps playing without erasing the terminal history.
- The phone terminal stays in one scroll, with the prompt above the keyboard.

## 1.1.1 - 2026-06-08

### Fixed
- Snooker 2025 players and pins use the updated path.

## 1.1.0 - 2026-02-24

### Fixed
- Terminal layout and social links fit small screens better.

## 1.0.1 - 2026-01-28

### Fixed
- Snooker reports and history sort winners and losers.

## 1.0.0 - 2026-01-18

### Added
- Snooker 2026 season, reports, and phone layout for the ranking.

## 0.9.0 - 2025-08-09

### Added
- `snooker` command.
- Walkover players, and the pin fields jump to the next box on their own.

## 0.8.0 - 2025-06-02

### Changed
- The classification message explains who still needs more victories to qualify.

## 0.7.1 - 2025-05-04

### Changed
- Ranking takes the number of victories into account.
- The shared snooker result includes the match.

## 0.7.0 - 2025-04-16

### Added
- Public snooker scoreboard, player pins, and dark and light theme.

## 0.6.0 - 2025-03-29

### Added
- Rickroll counter, Kali photo, and the Next button on a random song.
- New liked songs join the random pool.

## 0.5.0 - 2025-02-13

### Added
- `rick`, `tgif`, and explanations for `lucaohost` and rickroll.
- Liked songs play inside the terminal.

## 0.4.0 - 2024-10-11

### Added
- `music` plays a random liked song and remembers what already played.

## 0.3.0 - 2024-10-05

### Added
- Random music pages, YouTube in the social links, and the site logo.

## 0.2.0 - 2024-10-02

### Added
- Help and social tables, `rmy`, `rms`, `rmym`, and `exit`.
- Links use https, and the prompt fits a phone.

## 0.1.0 - 2024-09-30

### Added
- Online terminal with `whoami`, `help`, and the favicon.

## 0.0.1 - 2020-12-01

### Added
- First public page and the README.
