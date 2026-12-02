# RepRepo

An AI workout assistant that uses your camera to check your form, gives real-time voice feedback, and saves each session as a Git commit so you can track and compare your progress.

**Live demo:** https://rep-repo.vercel.app (use desktop Chrome, allow the camera, and turn the sound on)

Built for **Kiroween 2026, Frankenstein track**. RepRepo stitches three unrelated technologies into one app:

| Part | Technology | What it does |
|---|---|---|
| Vision engine | MediaPipe Pose (33 body landmarks, runs in the browser) | Tracks your joints, measures angles, counts reps and times holds |
| Coach | Web Speech API + React | Spots form mistakes, speaks short cues, scores each session |
| Progress memory | isomorphic-git + LightningFS (IndexedDB) | Commits every session to a real Git repo in your browser and compares it with your last one |

## Features

- Six exercises: squats, pushups, bicep curls, lunges, crunches (rep counting) and plank (hold timer).
- Live skeleton overlay, rep counter, depth meter and joint angle.
- Voice cues for common mistakes: shallow reps, moving too fast, hips sagging or piking in a plank, stepping out of frame.
- A score out of 100 for every session.
- Every finished session is saved as a JSON file and committed to a Git repo stored in your browser. The summary compares it with your previous session of the same exercise (reps or hold time, and score).
- Privacy first: video never leaves your device. Only numbers (reps, mistakes, score, duration) are stored.

## Requirements

- Node.js 20 or newer and npm
- A desktop browser with camera support (Chrome recommended)
- Internet access on first load (the MediaPipe model and WASM files are fetched from a CDN)

## Setup

```bash
git clone https://github.com/TracyX1a0/RepRepo.git
cd RepRepo
npm install
npm run dev
```

Open the URL Vite prints (usually http://localhost:5173), allow camera access, pick an exercise and press **Start session**.

The camera only works on `localhost` or over HTTPS.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server with hot reload |
| `npm test` | Run the unit and property-based tests (`node:test` + `fast-check`) |
| `npm run lint` | Run ESLint |
| `npm run build` | Build the production site into `dist/` |
| `npm run preview` | Serve the production build locally |

## How to use it

1. Pick an exercise. Each one shows a tip on where to stand.
2. Step back until your whole body (or the side the tip mentions) is in frame. Side-on works best.
3. Press **Start session**, wait for the countdown, and start moving. The coach speaks when it sees a mistake.
4. Press **Stop** to see your summary. The session is committed to your local Git history automatically.
5. Do the same exercise again later: the summary shows how you changed since last time.

## Deploying

The app is a static Vite site with no backend. Build it with `npm run build` and upload `dist/` to any static host that serves HTTPS (Vercel, Netlify, GitHub Pages and so on). Vercel and Netlify detect Vite automatically.

## Project structure

```
src/
  vision/   Pose detection, joint angles, rep counter, plank hold timer
  coach/    Coach session hook, mistake detection, scoring, voice, UI panels
  memory/   Git-backed session store and history panel
.kiro/
  specs/    Requirements, design and task lists for each feature
  steering/ Product, tech and structure guidance
  hooks/    Agent hooks (lint and test on save)
```

## How we used Kiro

The `.kiro` folder is part of the repo on purpose.

- **Specs:** `coach-interface`, `progress-memory` and `exercise-library` each went through requirements, design and tasks in Kiro before the code was written. The tasks files show what was built and in what order.
- **Steering:** `product.md`, `tech.md` and `structure.md` keep every part consistent (privacy rules, stack choices, folder layout), so three people's code fits together.
- **Hooks:** `coach-quality.json` runs ESLint and the tests whenever a coach file is saved.

## Team

- Affan Akbar: vision engine
- Mingxuan Kang: coach interface and exercise library
- Yuechen Xiao: progress memory

## License

MIT, see [LICENSE](LICENSE).
