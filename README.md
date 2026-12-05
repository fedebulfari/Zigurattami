# Zigurattami 🧶

A **phone-first, calm, zero-distraction Studyplace web app** where friends can check in and out to show who is physically studying together while passively weaving an infinitely growing **Studyplace Ziggurat** with Mochi the calico kitten and Fagiolino the bean.

---

## Features

### 1. Studyplace Check-In & Check-Out (`🏠 Studyplace`)
- **Opens straight into the Studyplace**: Connects to `Main Studyplace` (`zg_studyplace_main`) by default, with a **Circles** sheet to share invite links or create/join custom `?room=` studyplaces.
- **1-Tap Presence**: First-time visitors set their name, mascot avatar, and yarn color in a quick bottom sheet; returning visitors check in or out with a single tap.
- **Calm Mood & Note**: Set a 1-tap mood chip (`📚 Studying`, `☕ Coffee break`, `🎧 Deep focus`, `💬 Open to chat`) and an optional short study note.
- **Who's Here Now & Stale Guard**:
  - Displays everyone currently checked in without competitive leaderboards or noisy notifications.
  - Members inactive for over 6 hours are gently marked **`Likely left`** so anyone can check them out if they forgot.
  - Includes a collapsible **Recently checked out** drawer and an 8-hour self-reminder banner.
- **Atomic Real-Time Sync**: Uses Firebase Firestore (`updateDoc`, `arrayUnion`, `increment`) so concurrent check-ins and patch commits never overwrite each other (with a `localStorage` fallback when offline).

### 2. Multiplayer Living Loom & Infinite Ziggurat (`🧶 Loom`)
- **Multiplayer Rug**: Mochi and Fagiolino sit alongside **mini mascot knitters for everyone currently checked in**, complete with animated yarn strands feeding into the active patch.
- **Purely Passive Knitting (Phone-Down Friendly)**: Every **15 minutes** spent checked in automatically weaves 1 shared patch onto the Ziggurat using wall-clock timestamps (capped at 1 hour / 4 patches per wake-up), so you can lock your phone right after checking in.
- **Infinite Stepped Ziggurat & Sky Themes**: Climbs infinitely stage-by-stage and unlocks atmospheric sky themes as patches accumulate:
  - **Cozy Cottage** (`0+` patches)
  - **Cloudy Daydream** (`15+` patches)
  - **Starlight Study** (`35+` patches)
  - **Golden Aurora** (`60+` patches)
- **Knitter Style Studio & Patch Inspector**: Pick from 6 mascots, 6 yarn colors, and 4 SVG stitch textures (`V-Knit`, `Ribbed`, `Cable`, `Seed`). Tap any knitted patch to see who knitted it, their study note, and when.

### 3. Secondary Independent Pomodoro (`⏱️ Focus`)
- **Completely Independent**: Tracks your own personal focus sessions, streak, and minutes without affecting Studyplace check-in or the shared Ziggurat.
- **Full Timer Toolkit**: `Focus` / `Tea Break` / `Nap` modes, `+5/-5/+1/-1` minute adjusters, customizable duration presets, **Strict Focus** (tab-switch protection with mobile screen-lock awareness), **Study Patterns** task queue, and a **Floating Mini Pomodoro Pill** when running on other tabs.

### 4. Calm, Zero-Distraction & Phone-First UX
- 3-tab mobile bottom navigation (`Studyplace`, `Loom`, `Focus`) with `46px+` tap targets, `touch-action: manipulation`, safe-area insets, and slide-up bottom sheets.
- Silent remote updates (no alert sounds or toast spam when others arrive or knit patches) and full `prefers-reduced-motion` support.

---

## Project Structure

Zero-build static site ready for instant hosting:

- [index.html](./index.html) — Semantic HTML shell, Tailwind CSS CDN config, 3-tab views, and slide-up bottom sheets
- [styles.css](./styles.css) — Phone-first ergonomics, sky themes, bottom-sheet transitions, and calm ambient animations
- [app.js](./app.js) — Application state, atomic Firebase Firestore sync, passive knitting engine, infinite Ziggurat renderer, and independent Pomodoro timer
- [netlify.toml](./netlify.toml) — Netlify static publish configuration (`publish = "."`)

---

## Running Locally & Deploying

Because Zigurattami uses native ES modules (`<script type="module" src="./app.js">`), serve the directory over a local HTTP server:

```bash
python -m http.server 8080
```

Then open `http://localhost:8080` on your computer or phone on the same network.

To deploy, publish the repository root directly on **Netlify** (no build step required, configured via [netlify.toml](./netlify.toml)).

## AI Usage

100%
