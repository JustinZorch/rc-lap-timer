# RC lap timer

A phone web app that times laps for small RC cars. The phone looks down at the start/finish line, recognises each car by its colour and calls out lap times by voice.

**Open it:** the GitHub Pages link for this repository. Then in Chrome tap ⋮ → *Add to Home screen* so it works offline.

## The five pages
- **Drive:** pick what you want to drive, who drives, and start. What is still missing is listed above the start button, with a button that fixes it.
- **Cars:** one page per car: its tyres, what the camera knows about it, name, photo and size.
- **Track:** the map and the steps from cameras to test drive, the same for the finish line and the whole track.
- **Results:** records, history and the trophy room.
- **Settings:** voice, TV, which device this is, demo, help and backup.
- **Connect** (at the top) shows every phone, camera and screen, with the fix for what is not working.

## Setup
1. Mount the phone above the track, camera pointing down, so it sees roughly 50–60 cm of track in the direction the cars travel.
2. Open the camera. Setup is 3 steps with a Next button:
   - **Finish line:** drag the line across the track; the yellow arrow points the way the cars drive (*Flip arrow*). Next learns the empty track by itself.
   - **Cars:** drive each car over the line 3 times (*Teach by driving*), or tap a car in the picture to add it.
   - **Test:** drive a few laps; every pass shows the car and how sure the app was.
3. Next time the camera opens on a short summary (line, cars, picture) with a button to redo each part.
4. **More** holds the rest: *Only watch part of the picture* (and Zoom), *Starting grid spots*, *Pit box*, *Fine tuning* (shutter, sensitivity sliders, detection mode, test clip, help report) and *Learn the empty track again*.

## Measure the camera view
Camera setup → *More* → *Measure the camera view*. Fill in a car's length and width (or pick its model in the car card), put it in the middle of the picture and tap it. The app draws a box round the car and tells how many cm of floor the picture shows and about how high the phone is. Drag the corners if the box doesn't fit. The area comes straight from the car's size; the height is an estimate, because browsers don't tell the camera's viewing angle. Measure the height once with a ruler and type it in, and later heights are exact. This is remembered per phone and lens, in this browser only; an unknown camera starts with the estimate.

## Notes
- All data (cars, tracks, records, history) stays in the phone's browser. Use *Export* / *Import* for backups.
- You can still tap a car's pad during a race if the camera misses a lap, and *Undo* removes the last lap.
- Timing is interpolated between camera frames, so it is finer than the frame rate.
- **Smart detection** (5 Tune, on by default): colours are compared in Lab so shadows matter less, each pixel goes to the nearest car, the empty floor is used as a white reference when the light changes, and every car is followed through the picture and identified by votes over the whole pass. *Classic* switches back to the old way.
- **Teach by driving** (2 Cars): starts by itself when you add a car by tapping it; or pick a car and press it. Drive the car over the line 3 times. Cars added any other way learn the same things from their first sure passes, and every car keeps fine-tuning while you drive. The app learns its main colour, its whole colour mix (body, sticker, windows) and its size. Cars with the same sticker colour are then told apart by the rest of the car, and clumps far too big for the car (hands, feet) are ignored. Each car shows ✓ when it's easy to tell apart, or ⚠ when two cars look the same.
- **Day and night:** each car keeps a second set of colours, colour mix and size for a different light (for example lamps in the evening). The app notices when the light changes, switches by itself, and learns the new light from the first passes. The camera summary shows ☀ day or ☾ night once both exist.
- **Direction:** only crossings along the arrow count. A car that crosses against the arrow and comes back has only returned to where it was, so that is not a lap. A car seen in just one picture counts only when the pictures around it show which way it went. Testing on a short strip? Turn on "Count laps when driving back and forth" under Practice; it never applies to qualifying or races. When a crossing gives no lap, the session screen says why.
- **Real size:** once the camera view is measured (Camera setup → More) and a car has its length and width, the app knows how big a car is in the picture. Specks, hands and sleeves in a car's colour are ignored, pieces of one car split by its windows count as one, and a car-sized thing always wins from specks. Without a measured view it goes by the size seen while learning.
- **Names are yours:** what the camera sees only tells which car it is. It never changes a car's name or colour. A look it doesn't know goes to the car it can only be, or clearly fits, as an extra look; if several cars could be it, it asks once.
- **Shutter** (5 Tune, 2 ms by default): 2 ms stops the stickers smearing at speed (about 7 cm at 15 km/h with the normal shutter). ISO is raised automatically. In a dark room, where ISO is not enough, the shutter slows to 4 or 8 ms by itself and speeds up again when there is light. A lamp over the line still gives the best picture. Calibrate again after changing it.
- **Light check and test passes** (5 Tune): live shutter, ISO, fps, smear, floor light and grain, plus every pass with how sure the app was. *Record a 15 s test clip* saves a video to your downloads, nothing is uploaded.

## Party race (Mini Mayhem)
A separate race mode with its own name (rename it on the Drive page), trophies, stars and records, kept apart from the normal records.
- Every car drives all the laps. The lowest total time after bonuses and penalties wins.
- Bonus spots appear at random places where the cars drive: ⚡ boost −1 s, 💧 oil +1 s, ❓ mystery box ±1–2 s. The first car over a spot takes it.
- Penalty calls the camera checks: freeze (stop in view at the next pass), stop-and-go and drive-through (need a pit box: Track → Sectors and pit lane → Party pit box) and a slow zone with a speed check. Missed ones add time. Calls come at random, or by voice: "freeze red", "stop and go red", "drive through red", "slow zone".
- Track direction: Normal, Reversed (the whole race runs against the arrow, the grid is mirrored and the line-up order flips) or Surprise flips (the direction flips mid-race; say "reverse" to flip it yourself).
- Spectator: on the race phone tap *Let a spectator join*; on a second phone open Connect → Phones and screens → Spectator and type the code. It shows the live camera; tap a car as it passes to hit it (+1 s, 6 throws per race).

## Second camera: sector times (optional)
With one camera nothing changes. A second phone can watch another part of the track, so each lap is split into sector 1 and sector 2.
- Camera 2 works like camera 1: the phone only films and sends its picture. On the main device: Connect → *Phones and screens* → *Main* → *Show the camera 2 code*. On phone 2: Connect → *Phones and screens* → *Camera 2*, type the code and press *Connect as camera 2*.
- On the main device press *Set up camera 2*: the same three steps as camera 1 (sector line, cars, picture). Camera 2 keeps its own settings on the main device.
- If camera 2 is not connected, or drops out during a session, the app times with one camera as usual.
- Track → *Sectors and pit lane* → *Mark them on the track map* marks the sector line for the TV map.
- Sector times show on the pads and the TV board in F1 colours (purple fastest, green personal best, yellow slower), "waiting" until the car passes camera 2. Results show best sectors and the ideal lap; records keep best sectors per track and tyre type. Not used in the party race.

Camera phones come back by themselves when the main device reloads or updates. *Refresh the phones* (Connect at the top, Track → Cameras, and the camera screens) restarts the app on the phones and connects them again, so nobody has to climb up to them.

## Whole track with 2 cameras (optional)
Instead of a line under each camera, two phones up high (about 2 m, for example on a shelf) can see the whole track together. The app joins both pictures into one map and follows every car around it. Laps, up to 3 sectors and pit stops all come from that map. The normal line timing does not change unless you switch this on: Track → *Whole track*.
- **Demo:** Settings → Demo → *Whole-track demo* (or *See how it works* under Track → Cameras). It first shows the set-up step by step (hang the phones, draw the track, match both cameras, pit lane, empty track, teach the cars), or press *Skip to the race*. Two pretend phones film an invented track. You see both camera pictures with a ring round each car, the live map, and the lap, sector and pit times. The pictures go through the same tracking as real ones.
- **What you need:** your track drawn in the track maker with its real size, finish line and sector lines, camera 1 (this device or its phone) and phone 2 connected as *Camera 2* under Connect. The two pictures should overlap a little, best without a gap anywhere on the track.
- **Set up and test:** for each camera tap a clear spot on the map and then the same spot in the picture, at least 4 spots, spread out; from 6 spots on (40 at most) the app also follows small mistakes in the drawing, so more spots make it more exact. Light, brightness and shutter are set here for each camera. Under *Lines* you drag the finish line and the sector lines along the map. A blue outline shows how the app sees your track in the picture. Then learn the empty track, put the cars down one at a time, tap the name and drive that car 2 laps alone: the app then knows how it looks in every part of the track (under a lamp, near a window, far away) for both cameras. The map turns green where it has seen the car. *Drive* shows both pictures, the map and the times without a race.
- **Pit lane:** tap where it starts, the middle of 1 to 3 boxes and where it ends. Stops lock, score and count down with the same rules as the pit lane under one camera. From 2 m high the box score is a bit rougher.
- **How a camera films:** under each camera's picture the main device shows its zoom, picture size and lens (0 is the main one on Android), with a button back to 1× when it is zoomed in.
- **Find the track:** one click on the main device takes a still from every connected phone, finds the round foam barriers in it, works out where each phone hangs from how thick they look, and lays the drawn track over them (`match.js`). Where the drawing is a few cm off, the real barriers are followed. Check that the blue outline lies on the barriers; tapping and dragging spots stays possible, on the still or the live picture. When it isn't sure it changes nothing. The stills stay in the browser of the main device; *Save the stills* downloads them. In simulation places are about 0.5 cm off (95% within 1 to 4 cm, depending on how good the drawing is).
- **Fix the drawing:** when the drawing itself differs from the real track, tap a few corners in both stills and press this. The app follows the lane between the real barriers in the stills, works out its shape, width and lengths from how thick the foam looks, and corrects the drawing. Lines, loose barriers, the pit lane and the spots move along. The old drawing stays under Saved, and a new one that doesn't fit the stills is not kept. A drawing that is already within 8 cm is left alone. **Save the stills** offers them to the page around the app first (event `rclt-stills`) and downloads them otherwise; a drawing corrected elsewhere can be offered under Saved (`__rclt.map.offer`).
- **Saved:** save the matching spots, lines and pit lane of a track and restore them later, for example after hanging the phones up again. After restoring, drag one spot to its place and the others move along; 2 to 4 corrected spots are enough. Saved set-ups stay in this browser (and in a backup file from Settings, if you make one).
- **Race:** at the top of the Track page choose *Whole track* or *Finish line*; the Drive page shows which one times the laps. Whole track is chosen by itself once both cameras are matched. The race screen shows both pictures, and the TV map shows only where each car really is (a car out of sight stays, faded, at its last place; the finish line system keeps its estimated map). When nothing is counted, the camera panel says why. No track on the floor yet? *Open floor* on the Drive screen follows the cars everywhere on the drawing and makes the lines longer. That screen shows every line crossing and sector time right away, or why it doesn't count. If camera 2 drops out, the part camera 1 sees keeps working. The line-up screen, "count both directions" and Mini Mayhem still use the line under camera 1.
- The app works out by itself how much later the picture of phone 2 arrives. It looks at a full HD picture, or a smaller one on a slower device.
- **Phones that look themselves:** a phone used as camera 1 or 2 finds the cars in its own picture and sends only their places, with the moment each picture was taken on one shared clock. That arrives much sooner than video, uses every picture and isn't blurred by video compression. The video is still sent to watch. When a phone sends no places (an older version, a slow phone), its video is used as before. Nothing to set up.
- The video may change size with the Wi-Fi: the learned empty track stays. A phone that is turned (upright or lying) after its spots were tapped is reported, and its places are not used.
- Tested in simulation only (up to 6 cars, two cameras 2 m high, also in the dark): not yet measured with real cars.

## A projector on the track (optional)
With the whole track on 2 cameras, a projector can shine pick-ups and the pit boxes on the real floor. It may stand at a slant and only has to cover a part of the track.
1. Connect the projector to the main computer as a second screen. Set up > Projector > Open the projector window, move that window to the projector and click in it.
2. Take the cars off the track and press Line it up. White dots appear one by one; both phones see where each one lands, which takes about 20 seconds. After that everything is drawn in cm on the floor. By hand also works: the picture on the floor shows the numbers 1 to 4 in its corners; drag the same numbers on the map to where they lie on the floor.
3. The phones learn each picture once (about 3 seconds), so a picture is never taken for a car. Every phone needs the same app version.
4. Try it: a picture a car drives over goes out and comes back after 3 seconds. Pick-ups can be dragged on the map.
5. In a race every pit box in the light has its own frame: white when it is free, yellow while the car has to wait, green to go, with the seconds left beside it in the colour of the car.

Only tried with a pretend projector so far. A real one can flicker for a camera with a very short shutter (the app then says it cannot learn the pictures), and in a bright room its pictures are faint.

## Pit lane on camera 1, 2 or 3 (optional)
Any camera can hold the pit lane: camera 2 or 3 (*Track → Sectors and pit lane → Pit lane on camera 2 / 3*) or the finish camera (*Track → Set up the camera → More → Pit lane*). 1, 2 or 3 pit boxes (*Pit boxes*).
The pit lane can also be in the finish camera's picture (*Track → Set up the camera → More → Pit lane*), for example a pit right behind the finish seen by one phone up high. Cars in the pit lane never count as finish crossings.

A lane under camera 2 with 2 or 3 printed pit boxes (*Pit boxes* 2 / 3; printing makes as many A4 pages as needed). Set it up in *Track → Sectors and pit lane*: drag the pit entry and exit lines across the lane, print the boxes at 100% (*Print the boxes*), tape them down and tap each box's 4 thick black corner marks (the outer square, not the dashed car outline). The app draws the car outline it expects on the picture so you can check it lines up; drag a dot or the middle, or use Turn, to adjust lines and boxes.
- Overshooting is fine: the stop only counts once the car has stood still for half a second inside a box, so a driver can overshoot and reverse in (it just costs time). After that each correction adds 0.5 s and the fit is scored again where the car settles; leaving the box before GO is the early-release penalty.
- The moment a car stops in a box its fit is scored (how central and straight it sits). 95% or better is a perfect stop (2 s by default); a worse fit adds up to 3 s, moving in the box adds 0.5 s, leaving before GO costs the time still owed plus 2 s.
- A clunk when the car is locked in, a tick each second and a GO tone; the pit card on the race screen and TV shows the fit meter, countdown and result.
- Pit lane time from entry to exit, and the top speed in the lane (real km/h, measured with the printed box as the ruler). The pit limit is a share of each car's top speed (Cars → Name, photo and size → Top speed, 15 km/h if not set); the default 25% makes it 3.8 km/h, like F1's 80 of about 330. The limit shows in the intro, on the pit card and on a printed PIT sign; the live lane speed turns red when over, with a voice warning and an optional time penalty.
- Works with a high camera too (about 95 cm with the wide lens, cars about 32 × 13 px): distances use the nearest box's corners, so lens bending stays small, and half a pixel of the camera's own blur is not counted against the stop. A car's pit state clears when it leaves, is lost, after 15 s without news or when camera 2 drops.
- The split line may also sit just after the pit exit, where the pit lane joins the track: a car driving out of the pit then gets its split time once, even 10 cm after the exit.
- Cars in the lane never trigger the sector line, so the other cars keep their sector times. The demo has a "With a pit lane" option, and Settings → Demo → *Pit lane demo* is a guided lesson in 8 short scenes: entry, the speed limit and speeding, a perfect stop, overshooting and reversing, a messy fit, moving in the box, leaving before GO and two cars at once.

## Live map for someone else (optional)
Somebody in another house can follow a race: the track from above with every car on it, the order, the lap times and the gaps. On the device that runs the race: Connect (at the top) → *Live map for someone else* → *Start sharing*, then send the link. It opens in any browser, nothing to install. The places need the whole track with 2 cameras; with a finish line there are only lap times.
- No camera picture, sound, driver names, track name or room furniture is sent, only the names and colours of the cars. A viewer can't change anything: what a viewer sends is never read.
- The link holds a long random code and works for 12 hours, also after a reload. *Stop sharing* ends it for good. At most 8 people at once.
- `watch.html` is that page. It connects to the race device directly, so as with any video call the two devices can see each other's internet address. If a direct connection fails it goes, still encrypted, through a relay of the pairing service.

## Privacy and safety
- No accounts, no cookies, no tracking. Fonts and all code are served from this site; the app talks to nothing else except the pairing service below.
- The camera picture is processed on the phone and never recorded or uploaded. It only leaves the phone when you choose to: to a spectator (during a party race) or to your own laptop in "phone as the camera" mode.
- Pairing uses the public PeerJS service only to introduce the two devices; the video and data then go directly between them, encrypted (WebRTC).
- Spectator codes are new every time and the race phone can stop spectators at any moment. When a phone reconnects to its laptop by itself, the laptop must first prove it is the same one the code was typed on.
- A link can fill in a pairing code but never connects by itself. The live map link does, but it can only receive.
- Camera phone battery: shown on the main device and the paired screen as 📷1 🔋64%, red with a spoken warning from 20%. A web page can't read a phone's temperature; "slow, hot?" only means the picture has stayed much slower than before.
- Voice commands use the browser's speech recognition. In Chrome this sends microphone audio to Google while listening; turn voice commands off when you don't need them.
