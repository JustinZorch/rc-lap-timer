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
- **lens**: the typed height is remembered per camera and resolution and follows the zoom.
- **model**: picking a car model fills in its details and data sheet.
- **battery**: a camera phone's battery shows on the main device, with one warning when low.
- **setup**: More > Setup shows the right choice and connect box for each setup.
- **features**: every control id the app had before the 3.40 clean-up still exists (`ids.json`).
- **demo**: race (sectors, pit lane), practice and party demos time laps without errors.
- **remote**: phone = main, laptop = screen; the laptop opens the phone camera setup and moves the finish line. Starts a local PeerJS server on 127.0.0.1:9000.
