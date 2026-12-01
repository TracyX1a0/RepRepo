/**
 * src/memory/useMemory.js
 *
 * React hook that manages the save-state machine and coordinates with store.js.
 * Owns the LightningFS instance and the repo context (opened once on mount).
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import LightningFS from '@isomorphic-git/lightning-fs'
import { openRepo, saveSession as storeSave, loadHistory, compareSessions } from './store.js'

// ---------------------------------------------------------------------------
// Error formatting
// ---------------------------------------------------------------------------

function friendlyMessage(err) {
  if (err.message === 'conflict') {
    return 'A different session was already saved at this timestamp.'
  }
  return 'Could not save the session. Check your browser storage and try again.'
}

// ---------------------------------------------------------------------------
// useMemory hook
// ---------------------------------------------------------------------------

/**
 * Manages Progress Memory state for a React component tree.
 *
 * @returns {{
 *   saveState: 'idle'|'saving'|'saved'|'error',
 *   saveError: string|null,
 *   comparison: { prev: object, repDelta: number, scoreDelta: number }|null,
 *   saveSession: (record: object) => void,
 *   retry: () => void,
 * }}
 */
export function useMemory() {
  const [saveState, setSaveState] = useState('idle')
  const [saveError, setSaveError] = useState(null)
  const [comparison, setComparison] = useState(null)

  // Repo context is created once and reused across the component lifecycle.
  const ctxRef = useRef(null)
  // The last submitted record is cached so retry can replay it.
  const lastRecordRef = useRef(null)

  // Open (or create) the repository once on mount.
  useEffect(() => {
    const fs = new LightningFS('reprepo')
    openRepo(fs, '/').then((ctx) => {
      ctxRef.current = ctx
    }).catch((err) => {
      console.error('[memory] Failed to open repository:', err)
    })
    // No cleanup needed: LightningFS keeps its IndexedDB connection open.
  }, [])

  // -------------------------------------------------------------------------
  // Internal save logic (shared by saveSession and retry)
  // -------------------------------------------------------------------------

  const runSave = useCallback(async (record) => {
    const ctx = ctxRef.current
    if (!ctx) {
      setSaveState('error')
      setSaveError('Storage is not ready. Please try again in a moment.')
      return
    }

    try {
      // Read history before writing so comparison includes previous sessions only.
      const history = await loadHistory(ctx)
      const comp = compareSessions(record, history)
      setComparison(comp)

      await storeSave(ctx, record)
      setSaveState('saved')
    } catch (err) {
      console.error('[memory] Save failed:', err)
      setSaveState('error')
      setSaveError(friendlyMessage(err))
    }
  }, [])

  // -------------------------------------------------------------------------
  // saveSession — called by App.jsx on session end (fire-and-forget)
  // -------------------------------------------------------------------------

  const saveSession = useCallback((record) => {
    lastRecordRef.current = record
    setSaveState('saving')
    setSaveError(null)
    // Defer async work to avoid blocking the React render that shows 'saving'.
    Promise.resolve().then(() => runSave(record))
  }, [runSave])

  // -------------------------------------------------------------------------
  // retry — re-attempts the commit for the cached record
  // -------------------------------------------------------------------------

  const retry = useCallback(() => {
    const record = lastRecordRef.current
    if (!record) return
    setSaveState('saving')
    setSaveError(null)
    Promise.resolve().then(() => runSave(record))
  }, [runSave])

  return { saveState, saveError, comparison, saveSession, retry }
}
