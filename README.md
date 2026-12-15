# RC lap timer

A phone web app that times laps for small RC cars. The phone looks down at the start/finish line, recognises each car by its colour and calls out lap times by voice.

**Open it:** the GitHub Pages link for this repository. Then in Chrome tap ⋮ → *Add to Home screen* so it works offline.

## Setup
1. Mount the phone above the track, camera pointing down, so it sees roughly 50–60 cm of track in the direction the cars travel.
2. **Set the finish line:** drag the start/finish line across the track and use *Flip direction* so the yellow arrow points the way the cars drive.
3. **Cars** are found automatically the first time they cross the line and named by colour. You can also teach them by driving past, tapping them, or from a photo. Bold, matte, clearly different colours work best.
4. **Tune:** drive over the line. Tune *Colour match*, *Motion needed* and *Min car size* until every pass is logged once.

## Notes
- All data (cars, tracks, records, history) stays in the phone's browser. Use *Export* / *Import* for backups.
- You can still tap a car's pad during a race if the camera misses a lap, and *Undo* removes the last lap.
- Timing is interpolated between camera frames, so it is finer than the frame rate.
