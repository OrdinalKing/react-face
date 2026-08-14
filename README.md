# React Face Recognition

Live, in-browser face recognition: the webcam feed is drawn with bounding boxes
and 68-point landmarks, and every enrolled face is issued a **stable hex ID**
(`A1B2-C3D4-E5F6`) that stays the same for that person across sessions. Intended
as the identity step for a booking flow. No video ever leaves the machine —
inference runs locally on WebGL via TensorFlow.js.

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
| [src/lib/faceRegistry.js](src/lib/faceRegistry.js) | Hex ID derivation, descriptor matching, localStorage |
| [src/lib/draw.js](src/lib/draw.js) | Canvas overlay — boxes, hex ID chips, landmark dots |
| [src/hooks/useWebcam.js](src/hooks/useWebcam.js) | `getUserMedia` lifecycle, guaranteed track teardown |
| [src/components/WebcamDetector.jsx](src/components/WebcamDetector.jsx) | The detect → match → draw loop, and enrolment capture |
| [src/components/FacePanel.jsx](src/components/FacePanel.jsx) | Live IDs in view, enrolled-face list, naming |
| [src/components/Controls.jsx](src/components/Controls.jsx) | Camera, enrolment, thresholds, toggles |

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

Six weight files in [public/models/](public/models/), ~7 MB total, fetched once
at startup and cached by the browser:

| Model | Purpose |
| --- | --- |
| `tiny_face_detector_model` | Bounding boxes (fast, ~190 KB) |
| `face_landmark_68_model` | 68 facial landmarks (~350 KB) |
| `face_recognition_model` | 128-d identity descriptor (~6.4 MB) |

The recognition net dominates that download. It is only needed when the
**Recognise faces** toggle is on; detection alone works without it.

Both are served from `/models`, set by `MODEL_URL` in
[src/lib/faceapi.js](src/lib/faceapi.js).

---

## Controls

| Control | Effect |
| --- | --- |
| Enrol this face | Captures 10 frames of the largest face in view and issues its hex ID. |
| Recognise faces | Turns identity matching on. Off = detection only, and the 6.4 MB net is unused. |
| Match strictness | Max descriptor distance still counted as the same person. See the threshold notes above. |
| Confidence threshold | Minimum detector score, 0.10–0.90. Lower finds more faces and more false positives. |
| Detector input size | 160–512 px. Larger resolves small or distant faces better, at real cost to FPS. |
| Show landmarks | Toggles the 68-point overlay. Turning it off skips the landmark net and is noticeably faster. |
| Mirror preview | Flips the preview like a mirror. Cosmetic only — detection runs on the unflipped frame. |

## How the hex face ID works

**A face cannot be hashed into a stable code.** The recognition net turns a face
into 128 floating-point numbers, and those numbers shift slightly on every
frame with lighting, angle and expression. Hashing is exact — one changed bit
gives a completely different digest — so hashing a live descriptor produces a
new code every frame. That approach cannot work, and no amount of rounding
fixes it reliably: any quantisation has boundaries, and a face sitting near one
will flip between two codes.

What this app does instead is **enrol once, then match**:

```
enrol   descriptor ──average 10 frames──> SHA-256 ──first 12 hex──> A1B2-C3D4-E5F6
                                                                          │
                                                              stored with descriptor
                                                                          │
live    descriptor ──euclidean distance──> nearest stored entry ──────> same ID
                                            (if distance <= 0.5)
```

The hex is still *derived from the face* — it is a digest of the enrolment
descriptor, in [`deriveFaceId`](src/lib/faceRegistry.js). But stability comes
from the matching step, not the hash: everyone within 0.5 of that stored
descriptor is served the same stored code.

Two details that matter:

- **Enrolment averages 10 frames.** A single frame carries its own jitter;
  averaging lands nearer the centre of that person's cluster and measurably
  improves matching.
- **Re-enrolling a known face returns the existing code** rather than minting a
  second one, so one person cannot end up with two IDs.

### Choosing the threshold

Measured across five different people (all 10 pairs), the distance between
*different* faces ranged **0.512 – 0.719**. The closest pair sat only 0.012
above the 0.5 default, so:

- **0.5 is a sensible default** and is what ships.
- **Do not raise it above ~0.55** — you start merging distinct people, which in
  a booking system means one person opening another's booking.
- Lowering it makes the system stricter: more "UNKNOWN", fewer false matches.
  For booking, failing closed is the safer direction.

## Authentication system

The **Authentication** tab is a full face-login system backed by MySQL. It uses
**1:1 verification**: you state who you are, and your face is checked against
*your own* stored template only.

That distinction is the whole design. Searching a face against every user (1:N)
collapses quickly — the nearest stranger among 1,000,000 enrolled sits around
distance 0.32, closer than a genuine user on a bad day. Comparing against one
template keeps accuracy and cost **independent of how many users exist**, so a
million accounts behave exactly like five.

```
register   browser: camera -> 5 descriptors -> average -> POST /api/auth/register
                                                             |
                                                    MySQL face_templates
                                                             |
login      browser: POST /api/auth/challenge  -> single-use nonce
           browser: camera -> 3 descriptors -> average
                    POST /api/auth/login {username, challengeId, descriptor}
                                                             |
                              server: euclidean distance vs THIS user's template
                                      distance <= 0.45 ?  -> JWT
```

The **distance comparison happens on the server**, never in the browser. The
client sends a descriptor; it does not get a vote on whether it matched.

### Setup

```bash
cd server
cp .env.example .env          # then set DB_PASSWORD
npm install
npm run migrate               # creates the face_auth database and tables
npm start                     # API on :4000
```

In a second terminal, with Node 12 active:

```bash
npm start                     # frontend on :3000, proxies /api -> :4000
```

`npm run secret` prints a fresh `JWT_SECRET` if you need one.

### API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/register` | `{username, displayName, descriptors[]}` → creates user + template |
| `POST` | `/api/auth/challenge` | `{username}` → single-use nonce, 2 min TTL |
| `POST` | `/api/auth/login` | `{username, challengeId, descriptor}` → JWT |
| `GET` | `/api/auth/me` | Bearer token → profile |
| `GET` | `/api/auth/events` | Bearer token → recent auth events |
| `GET` | `/api/auth/templates` | Bearer token → this user's face templates |
| `POST` | `/api/auth/templates` | `{descriptors[]}` → enrols an **additional** face |
| `DELETE` | `/api/auth/templates/:id` | Removes a template (never the last one) |
| `GET` | `/api/health` | DB connectivity probe |

### Managing faces

Signed-in users get a **My faces** page ([FacesView.jsx](src/views/FacesView.jsx))
to enrol additional templates and remove old ones. One template captured in
office light will not reliably match the same person outdoors or in glasses —
several templates per account is what makes recognition hold up in practice.
Login compares against all of a user's templates and takes the closest.

Two rules are enforced server-side:

- **A new face must match one already on the account.** A valid session is
  deliberately not sufficient. Otherwise anyone who stole a token could enrol
  their own face and gain permanent, first-class access — a far worse outcome
  than the stolen token itself, which at least expires.
- **The last template cannot be deleted.** Removing it would leave nothing to
  verify against and lock the account out for good.

### Schema

| Table | Holds |
| --- | --- |
| `users` | username (unique), display name, status |
| `face_templates` | `VARBINARY(512)` — 128 float32, several rows per user allowed |
| `login_challenges` | single-use nonces with expiry |
| `auth_events` | audit trail including the measured distance |

Descriptors are stored packed rather than as JSON: 512 bytes instead of ~2.5 KB,
fixed width, and no float-to-string rounding.

Recording the distance on every attempt means threshold tuning is
evidence-based — query `auth_events` to see where your real users actually land
before changing `FACE_MATCH_THRESHOLD`.

### What is and isn't protected

Handled:

- **Username enumeration** — `/challenge` answers identically for unknown users,
  and failed logins return one generic message regardless of cause.
- **Replay of a captured login request** — the challenge is claimed with a
  conditional `UPDATE ... WHERE used = 0`, so a second use affects zero rows.
- **Brute force** — 20 login attempts per IP per 5 minutes, 10 registrations
  per hour.
- **Malformed input** — descriptors are validated for length, type, finiteness
  and range before they reach SQL. All queries are parameterised.
- **Bad enrolments** — registration rejects samples that disagree with each
  other, which catches a second person wandering into frame mid-capture.

**Not** handled, and you should know it before deploying:

- **No liveness detection.** A photo held to the camera will authenticate.
  This is the single biggest gap.
- **A stolen descriptor is a permanent skeleton key.** Extraction happens in the
  browser, so anyone who obtains a user's descriptor can `POST /api/auth/login`
  directly, skipping the camera. Closing this needs server-side extraction from
  a signed image plus liveness — which Node 12 cannot run (`tfjs-node` needs 16+).
- **A face cannot be revoked.** If the template table leaks, affected users can
  never "reset" their face. Treat `face_templates` like a password table.
- **Tokens live in `localStorage`**, so any XSS gets the session. `httpOnly`
  cookies plus CSRF protection would be stronger.

You chose face-only login, so this is built as specified. For anything with
money or personal data attached, add a second factor — the descriptor should
confirm identity, not be the sole proof of it.

### Limitations you should know before shipping

- **No liveness detection.** A photo of a face on a phone screen will pass. If
  the booking has any value attached, this must not be the only factor —
  pair it with a PIN, a booking reference, or a real liveness check.
- **Not tested against real-world variation here.** The automated tests in this
  repo drive Chrome's fake camera with a *static image*, so descriptors are
  bit-identical frame to frame and match at distance 0. That verifies the
  enrol → persist → match plumbing, but says nothing about tolerance to
  lighting, angle or glasses. Test that with real people before relying on it.
- **Biometric data is regulated.** Face descriptors are personal data under
  GDPR (and special-category data under Art. 9). Collect consent, tell people
  what you store, and give them a way to be deleted — the **✕** on each
  enrolled face is the local equivalent.
- **Descriptors are not reversible into a photo**, which helps, but they are
  still uniquely identifying and should be treated like passwords, not like
  usernames.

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
