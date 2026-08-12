# React Face Recognition

Live, in-browser face detection: webcam feed with bounding boxes and 68-point
facial landmarks drawn on an overlay canvas in real time. No video ever leaves
the machine — inference runs locally on WebGL via TensorFlow.js.

- **React** 18.3.1 (`createRoot`, hooks, `StrictMode`)
- **Node** 12.22.12 / npm 6.14.16
- **Bundler** webpack 4.46
- **Vision** [@vladmandic/face-api](https://github.com/vladmandic/face-api) 1.7.15

---

## Requirements

Node **12.x**. Check with `node -v`.

If you use `nvm-windows` and `nvm install 12.22.12` fails partway through with
`open ...npm-v6.14.16.zip: The system cannot find the file specified`, its npm
download step is broken. Install the runtime by hand instead — the official zip
already has the exact layout nvm expects:

```powershell
Invoke-WebRequest 'https://nodejs.org/dist/v12.22.12/node-v12.22.12-win-x64.zip' -OutFile node12.zip
Expand-Archive node12.zip -DestinationPath .
Copy-Item .\node-v12.22.12-win-x64\* "$env:LOCALAPPDATA\nvm\v12.22.12" -Recurse -Force
```

`nvm list` will then show `12.22.12`.

## Running it

```bash
nvm use 12.22.12
npm install
npm start
```

Open <http://localhost:3000> and click **Start camera**.

`getUserMedia` only works in a secure context. `http://localhost` qualifies; a
LAN address like `http://192.168.1.5:3000` does **not** — browsers will refuse
the camera there unless you put it behind HTTPS.

### Production build

```bash
npm run build   # -> dist/
npm run serve   # static server on http://localhost:5000
```

---

## How it works

| Path | Role |
| --- | --- |
| [src/lib/faceapi.js](src/lib/faceapi.js) | Backend selection, model loading, one detection pass |
| [src/lib/draw.js](src/lib/draw.js) | Canvas overlay — corner-bracket boxes, score chips, landmark dots |
| [src/hooks/useWebcam.js](src/hooks/useWebcam.js) | `getUserMedia` lifecycle, guaranteed track teardown |
| [src/components/WebcamDetector.jsx](src/components/WebcamDetector.jsx) | The detect → draw loop |
| [src/components/Controls.jsx](src/components/Controls.jsx) | Threshold, input size, landmark and mirror toggles |

### The detection loop

`WebcamDetector` runs an async loop that awaits one `requestAnimationFrame`
between passes, rather than scheduling detection *on* every frame. Detection is
slower than 16 ms, so a frame-locked design would queue work faster than it
completes. Awaiting the frame makes the loop self-throttling and it pauses
automatically when the tab is hidden.

Settings live in a ref, not the effect's dependency array — dragging the
threshold slider updates the running loop instead of tearing down and
restarting the camera.

### Two decisions worth knowing about

**1. face-api is not bundled.** It is loaded as a plain `<script>` from
[public/vendor/face-api.js](public/vendor/face-api.js) and mapped onto its
`faceapi` global by webpack `externals`:

```js
externals: { '@vladmandic/face-api': 'faceapi' }
```

The reason is the Node 12 constraint. Node 12 pins you to webpack 4, whose
parser is acorn 6 — it cannot read the optional chaining and nullish
coalescing in the TF.js 4 build that face-api ships, so bundling it fails
outright. Loading the prebuilt IIFE sidesteps the parser entirely. Application
code is unaffected and still writes a normal `import`.

React 18 is bundled normally; its published dist is ES5, which webpack 4 reads
fine.

**2. Mirroring is applied twice, on purpose.** The video element is flipped with
CSS `transform: scaleX(-1)`, but the canvas is not. Instead `draw.js` flips the
x coordinate of every box and landmark. Flipping the canvas with CSS as well
would be simpler, but it would also mirror the score labels and render them
backwards.

### Babel target

`babel.config.json` targets Chrome 70 / Firefox 65 / Safari 12. That is
deliberate, not arbitrary: it is new enough that `async`/`await` stays native
(no regenerator runtime) and old enough that Babel compiles optional chaining
away — which it must, because webpack 4 cannot parse it.

### Models

Four weight files in [public/models/](public/models/), ~550 KB total, fetched
once at startup and cached by the browser:

| Model | Purpose |
| --- | --- |
| `tiny_face_detector_model` | Bounding boxes (fast, ~190 KB) |
| `face_landmark_68_model` | 68 facial landmarks (~350 KB) |

Both are served from `/models`, set by `MODEL_URL` in
[src/lib/faceapi.js](src/lib/faceapi.js).

---

## Controls

| Control | Effect |
| --- | --- |
| Confidence threshold | Minimum detector score, 0.10–0.90. Lower finds more faces and more false positives. |
| Detector input size | 160–512 px. Larger resolves small or distant faces better, at real cost to FPS. |
| Show landmarks | Toggles the 68-point overlay. Turning it off skips the landmark net and is noticeably faster. |
| Mirror preview | Flips the preview like a mirror. Cosmetic only — detection runs on the unflipped frame. |

## Extending to face *recognition*

This build does detection only. Identity matching needs one more model and a
descriptor comparison:

1. Add `face_recognition_model-weights_manifest.json` and
   `face_recognition_model.bin` (~6.2 MB) to `public/models/`, from the
   [face-api model directory](https://github.com/vladmandic/face-api/tree/master/model).
2. Load `faceapi.nets.faceRecognitionNet` alongside the others in `loadModels()`.
3. Chain `.withFaceDescriptors()` after `.withFaceLandmarks()` to get a 128-d
   vector per face.
4. Store labelled descriptors and match with `faceapi.FaceMatcher`, which picks
   the nearest by euclidean distance (~0.6 is the usual threshold).

## Troubleshooting

**"Camera unavailable — permission denied."** Reset the site's camera
permission in the browser and reload. On Windows also check *Settings →
Privacy & security → Camera*.

**Blank page, `faceapi is not defined` in the console.** `public/vendor/face-api.js`
is missing or was not served. It must load *before* the app bundle — it is a
non-deferred `<script>` in `<head>` for exactly that reason.

**Models 404.** In development `webpack-dev-server` serves them via
`contentBase: public`; in production `copy-webpack-plugin` copies them into
`dist/`. If you serve `dist/` from somewhere else, keep `/models` and `/vendor`
next to `index.html`.

**Low FPS.** Turn off landmarks, drop the input size to 224, and confirm the
Backend readout in the header says `webgl` — `cpu` means WebGL was unavailable
and it will be roughly an order of magnitude slower.
