# RepRepo Product

## Vision

RepRepo is a browser-only AI workout coach for the Kiroween 2026 Frankenstein track. It combines three core technologies:

1. **MediaPipe Pose Tracking** (Vision Engine, Affan) — real-time skeleton detection from your webcam
2. **Browser Speech** — the coach talks to you during and after your workout
3. **Git Version History** — your session records are auto-saved and committed, building a personal training log

## Privacy First

- **Never store or upload video or images.** The app analyzes pose in-browser only. Only numerical data leaves the client.
- **Session data is numbers only.** Each session record stores exercise type, rep count, form mistakes, score, timestamp, and duration. No video, no audio, no images.
- **Local storage, then commit.** Session records are saved to the local filesystem and committed to Git. The user owns the data.

## User Experience

**Start a Session:**
- Choose an exercise (squat, pushup, curl, etc.)
- Allow camera access and MediaPipe loads
- 3-second countdown

**Live Coaching:**
- Skeleton overlay shows your form in real-time
- The coach gives you voice cues: "Go deeper," "Slow down," etc.
- Rep counter, elapsed time, and live form metrics on screen

**Session End:**
- Summary shows reps completed, form mistakes, and score
- Record is auto-saved and committed (Progress Memory, Tracy)
- Start a new session or review your history

## Success Metrics

- 10+ reps detected per session, with zero false counts
- Mistake detection catches 80%+ of common form breaks (shallow reps, too fast)
- Zero video/image data leaves the app
- Session records are human-readable JSON in the repo
