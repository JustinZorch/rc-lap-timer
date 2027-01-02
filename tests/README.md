# Tests

End-to-end tests in Playwright with a fake camera (a canvas stream drawn by the test).

```
cd tests
npm install
node run.js            # all tests
node run.js practice   # one test
```

- **practice**: cars are found by colour and every 3 s loop counts as a 3.00 s lap.
- **grid**: the line-up screen turns a slot green only when its own car is in it (also with a same-colour object elsewhere).
- **darkroom**: the shutter stays at 2 ms in a lit room, slows to 4 or 8 ms in a dark one and goes back when a lamp is on.
- **calls**: with 2 cars a lap call is only name and time, shorter still while the voice is busy.
- **camview**: a tapped car of known size gives the cm the picture shows (within 4.5%) and the phone's height.
- **viewlaptop**: the same measuring done from the laptop, with the phone as main and with the phone as camera only.
- **direction**: only crossings along the arrow count, from crawling to 15 km/h and with few pictures a second; going back and forth over the line gives no laps.
- **strip**: with the strip switch on, back and forth counts in Practice only; the screen says why a crossing gave no lap.
- **realsize**: with a measured view, specks and hands in a car's colour give no passes, and 1 to 4 real cars lose none (crawling, 15 km/h, turned, smeared, touching, split, half in view). `HOLD=50` limits the camera to 20 pictures a second, `ONLY=text` runs matching cases.
- **looks**: the camera never renames or recolours a car or adds a second one; it asks once when several cars could be it.
- **testrace**: the Test step and a session see the same passes.
- **lens**: the typed height is remembered per camera and resolution and follows the zoom.
- **model**: picking a car model fills in its details and data sheet.
- **battery**: a camera phone's battery shows on the main device, with one warning when low.
- **setup**: More > Setup shows the right choice and connect box for each setup.
- **full**: the browser has no room left to save: the app says so, and saves again once there is room.
- **features**: every control id the app had before the 3.40 clean-up still exists (`ids.json`).
- **demo**: race (sectors, pit lane), practice and party demos time laps without errors.
- **events**: race events: tyre life from laps and stops, rain and safety car on the clock, nothing added on paper with a Race Box, tyre wear left and right from the driving.
- **tyre**: the tyre change game: its rules on every level (lifting, choosing tyres, wheels, go light), practice with keys, and pit stops with 1 and 2 simulated controllers, including everything that must let a car go.
- **mayhem**: the party race on the whole track: pick-ups, hits, items and shields in cm, then a race with 4 pretend cars of which 3 are slowed for real and get no seconds; pause and finish free every car at once. Also the Zapper you aim: distance along the track, missing, and cars without a button.
- **penalty**: time penalties served in the pit box, with and without the game: the order (car up, wait, tyres), the camera's own GO that comes too soon, driving off early, long penalties, a removed lap, and what counts at the finish.
- **mapdemo**: the whole-track demo: its set-up steps really set up both cameras and teach the 4 cars; then the laps of 4 pretend cars, timed only from the two camera pictures, against the real ones, and a pit stop.
- **phones**: two camera phones come back by themselves, with the same codes, after the main device reloads and after *Refresh phones*.
- **maprace**: whole track for real: set-up by tapping matching spots, the light button, saving and restoring the set-up, dragging the lines, learning 4 cars, a session with laps, 3 sectors and a pit stop from two pretend phones (camera 2's picture comes 100 ms late), and camera 2 dropping out.
- **stills**: the app finds the track by itself in a still of two pretend phones that look at foam barriers on a wooden floor: places against the true ones, and the set-up and stills after a reload.
- **floor**: no track on the floor: two phones that hang differently are fitted on the pattern of the wood by themselves, against the true places; a changed track leaves the phones alone, and on a floor without a pattern nothing is guessed.
- **direct**: the camera's own pictures (Raw and Direct in mapmode.js) against the video on the page: same colours, the real moment of every picture, back to the video when they stop. Uses the browser's own pretend camera.
- **takeover**: one phone takes over from the other right on the finish line: no lap lost. A car that stands on the line or is pushed back counts once.
- **six**: 6 cars in a pack that slide through the corners: places a second per car, how far off, mix-ups, and which way each car points.
- **lamps**: the lights of a car, steady and blinking: it stays the same car and is seen all the time.
- **nudged**: an arch over the track gets a push. Its letters are not taken for a car any more once the real car drives on, and a driving car never jumps to a spot that stands still. A car that waits ten minutes stays a car, and a line in a hairpin counts every lap.
- **keepfloor**: opening another page or starting a race with cars on the track: the phone keeps the floor it learned; asked to learn again, or with other spots, it learns again.
- **hole**: a car stood on the track while the empty floor was learned and then drives off: the bare floor there is never taken for a car, and the car itself is seen all the way.
- **bigpit**: the pit and the grid start with the large map, boxes beside each other and behind each other again, a grid spot is dragged.
- **pitpair**: a pit with two boxes beside each other: a car in each box, both at once, and cars that drive past wide.
- **redraw**: the drawing is up to about 15 cm wrong (`MUCH=2.2` for more): "Fix the drawing" makes it follow the real track, and the old one can be put back.
- **linecam**: crossings under a line camera against the true moments: a video that keeps changing size, 6 cars in a small video, and a dark room.
- **seer**: whole track with two real camera phones that look for the cars themselves: places against the true ones, one phone going silent while both videos shrink, and a turned phone. Needs the local PeerJS server.
- **projector**: a pretend projector shines from a slant on the pretend track: lining up with dots, the pictures learned, no false cars when pictures switch, 4 cars driving through the light, pick-ups taken, and the window closed. `AT='[x,y,height,aimed at x,y]'` and `POWER` (times brighter than the room) try other places. `FLICK='{"shut":4,"hz":240}'` shows the colours one after the other, as most small projectors do, to a phone with a shutter of 4 ms (2 ms is known to fail).
- **beamrace**: the projector lined up by hand, a race with two real pit stops, the party race on the lit places, and the track-only picture next to changing light.
- **beamphones**: the same with two real camera phones that look for the cars themselves, and a phone with an older app. Needs the local PeerJS server.
- **mappair**: camera 2 paired as a real second device: its picture goes to the whole-track map and back to its own line. Needs the local PeerJS server.
- **comehome**: when everybody is done, the results wait for cars that still drive to their place; End race doesn't wait.
- **watch**: the live map for someone else: two viewers follow a whole-track race through the link, places against the true ones, what a viewer sends is ignored, nothing private in the messages, dropping out, a reload of the race device, and Stop sharing. Starts a local PeerJS server.
- **trackonly**: the track-only picture: the room is never in it, nothing comes out before somebody looked, black for an arm on the track, a pushed phone or a missing picture, and covering a spot.
- **guests**: people with a personal link see the track-only picture, straight or only through a relay, send in a file and get data back. Needs `turnserver` (coturn). A guest can also get the track of now as a zip and sees all versions of a driver with their lap times.
- **remote**: phone = main, laptop = screen; the laptop opens the phone camera setup and moves the finish line. Starts a local PeerJS server on 127.0.0.1:9000.
