# Will this fit my wrist?

Preview how a watch looks on **your** wrist. Take a photo of the top of your wrist (and optionally one from the side), pick a watch, and see it rendered to scale: on your photos, in a 3D view you can rotate, or live through your camera.

## Run it

```bash
npm install
npm run dev
```

Open the printed URL. To test on a phone, use the network URL that Vite prints. Camera access needs HTTPS or `localhost`.

`npm run build` writes a static site to `dist/`. It is self-contained: the hand-tracking model and its WASM runtime ship in `public/`, so nothing is fetched from a CDN.

## How it works

| Step | What happens | Code |
|---|---|---|
| Hand detection | MediaPipe Hand Landmarker finds 21 hand landmarks in the photo. | `src/analysis.js` |
| Scale (px → mm) | MediaPipe also returns metric 3D "world" landmarks, based on an average hand size. Comparing their extent, projected onto the image plane, with the pixel extent gives the photo's px/mm. | `pxPerMmFromHand` |
| Wrist edges | A line is placed ~2 cm up the forearm from the wrist landmark. Skin colour is sampled in YCbCr, and we walk outward along the line until the colour stops matching skin. Five parallel scans give a median. The forearm centreline is then re-estimated from a second cross-section, so a bent wrist doesn't produce a slanted, too-wide cut. | `measureWrist` |
| Cross-section | Width (top photo) and thickness (side photo) define a superellipse (n = 2.3), which is flatter on top than an ellipse, like a real wrist. Without a side photo, thickness is taken as 0.7 × width. | `src/geometry.js` |
| Watch model | Built procedurally in Three.js from the catalogue numbers: case diameter, lug-to-lug, thickness and lug width. Lugs stay rigid; the strap leaves the spring bars and drops tangentially onto the wrist surface. | `src/watchModel.js` |
| Compositing | An orthographic camera is fitted so the wrist model lines up exactly with the detected edges in the photo. The wrist itself is drawn invisibly: it only hides the strap behind the arm and catches the watch's shadow. | `src/scene.js`, `src/views.js` |
| Live mode | Landmarks are tracked every frame. The palm normal and the wrist→knuckle axis give a full 3D orientation, so the watch turns with your arm. | `LiveView` |
| Fit verdict | Lug-to-lug is compared with wrist width (overhang, % coverage, flat-top width) and thickness. | `src/fit.js` |

## Accuracy

* The automatic scale relies on MediaPipe's average-hand prior, so expect roughly **±10 %**. For real accuracy, measure your wrist with a tape (or a strip of paper) and type the **circumference** into the app; both dimensions are rescaled to match it.
* If the detected edges are wrong (busy or skin-coloured backgrounds), tick **Adjust wrist edges** and drag the yellow handles.
* Best photos: plain, contrasting background, even light, camera square to the wrist, whole hand in frame.

## Photo poses

* **Top**: back of the hand toward the camera, fingers straight.
* **Side**: forearm resting flat, palm down, camera level with the thumb side. Use **Flip back/palm side** if the watch lands on the wrong edge.

## Adding watches

Add an entry to `src/watches.js`. All dimensions are in millimetres:

```js
{ id: 'my-watch', name: 'My Watch 40', shape: 'round',
  diameter: 40, lugToLug: 47, thickness: 11.5, lugWidth: 20,
  caseColor: 'steel', dial: '#1a2b3c', bezel: null, strap: 'leather', strapColor: '#5b3a24', indices: 'batons' }
```

Or choose **Custom…** in the app and type the numbers in.

## Wrist size, hand and watch photos

* **Wrist size** is the wrist circumference and it stays fixed. Changing width recalculates thickness, and the other way round, so the circumference doesn't change (circumference = width × f(thickness ÷ width) for the superellipse cross-section).
* **3D hand**: the 3D view shows a full hand. *Generic hand* is scaled to your wrist. *My hand* is rebuilt from the 21 landmarks in your top photo.
* **Watch photo**: under *Watch*, add a straight-on photo of the real watch, line the outline up with the case, and turn it so 12 is up. The crop replaces the drawn dial and bezel on that watch.
