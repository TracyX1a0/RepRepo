/**
 * The webcam with the skeleton overlay, plus the overlays the coach draws on
 * top of it: countdown, live cue and framing hint. The video element stays
 * mounted for the whole session because the Vision Engine reads from it.
 */
export function CameraStage({ videoRef, canvasRef, status, countdown, lastCue, isVisible, engine }) {
  const showFramingHint = engine === 'ready' && !isVisible && status !== 'summary'

  return (
    <div className={`stage stage--${status}`}>
      <video ref={videoRef} className="stage__video" autoPlay playsInline muted />
      <canvas ref={canvasRef} className="stage__canvas" />

      {engine === 'loading' && <div className="stage__veil">Warming up the lab…</div>}

      {status === 'countdown' && (
        <div className="stage__countdown" key={countdown} aria-live="assertive">
          {countdown > 0 ? countdown : 'Go'}
        </div>
      )}

      {status === 'active' && lastCue && (
        <div
          key={lastCue.id}
          className={`stage__cue stage__cue--${lastCue.scored ? 'fix' : 'hint'}`}
          role="status"
          aria-live="polite"
        >
          <span className="stage__cue-icon" aria-hidden="true">⚡</span>
          {lastCue.cue}
        </div>
      )}

      {showFramingHint && (
        <div className="stage__frame-hint">
          Step back until your whole side is in view
        </div>
      )}
    </div>
  )
}
