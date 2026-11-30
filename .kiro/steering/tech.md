# RepRepo Tech Stack

## Core Stack

- **React 19** — UI framework
- **Vite 8.3.6** — dev server and build tool
- **MediaPipe Tasks Vision 1.2.3** — pose detection and landmark tracking
- **Plain CSS** — no frameworks; use CSS variables from `src/index.css`

## Key Design Principles

### Browser-First, Chrome-First

- Target Chrome as the primary platform (MediaPipe best support, stable Web APIs).
- Keep dependencies minimal to reduce JS bundle size.
- All pose processing happens in the browser; no backend.

### Small, Pure, Testable Functions

- **Keep modules focused.** Each file should have one primary job. If a file mixes concerns (e.g., pose detection + UI), split it.
- **Pure functions over state.** Use plain JS functions, not global state or singletons.
- **Unit-testable.** Every function should be callable with arguments and return deterministic output.

### Styling: CSS Variables Only

- Define all colors, spacing, fonts, and radii in `src/index.css` root variables.
- Example: `var(--bolt)`, `var(--text)`, `var(--radius)`.
- No utility classes; write minimal, semantic CSS scoped to components.

### Module Communication

- Modules talk through **plain JS functions**, not shared state or event emitters.
- Example: Vision Engine returns landmark data to the frame callback; Coach Interface calls `createMistakeDetector()` and passes data to its `update()` method.
- No global singletons; pass context as arguments.

## Build & Deployment

- `npm run dev` — start dev server with hot reload
- `npm run build` — bundle for production in `dist/`
- `npm run lint` — ESLint check
- `npm run preview` — preview production build locally

## Browser APIs Used

- `navigator.mediaDevices.getUserMedia()` — camera access
- `window.speechSynthesis` — speech synthesis (browser's built-in Web Speech API)
- `Canvas 2D` — pose overlay drawing
- `performance.now()` — high-resolution timing for rep detection

## Performance Notes

- **GPU acceleration:** MediaPipe uses GPU when available; falls back to CPU.
- **Frame rate:** pose detection runs at video FPS (~30fps on most devices). UI updates every 4 frames to reduce React re-renders.
- **Memory:** stream cleanup on component unmount prevents leaks.
