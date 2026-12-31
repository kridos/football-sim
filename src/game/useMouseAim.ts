import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

/**
 * Mouse look for Play mode, using the browser's pointer lock.
 *
 * While the mouse is captured the browser reports raw movement forever, so the
 * view never stops because the cursor hit the edge of the screen. The click
 * that captures the mouse is not passed on as a throw. If the browser has no
 * pointer lock (or refuses it), plain mouse movement over the field is used.
 */

export const MIN_SENSITIVITY = 0.2;
export const MAX_SENSITIVITY = 3;
const STORAGE_KEY = 'gridiron-studio:mouse-sensitivity';

export function clampSensitivity(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_SENSITIVITY, Math.max(MIN_SENSITIVITY, Math.round(value * 20) / 20));
}

function loadSensitivity(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === null ? 1 : clampSensitivity(Number(raw));
  } catch {
    return 1;
  }
}

interface MouseAimHandlers {
  /** Mouse travel in pixels, already scaled by the sensitivity. */
  onAim: (dx: number, dy: number) => void;
  onPress: () => void;
}

export function useMouseAim(surfaceRef: RefObject<HTMLElement | null>, handlers: MouseAimHandlers) {
  const [mode, setMode] = useState<'off' | 'locked' | 'free'>('off');
  const [sensitivity, setSensitivityState] = useState(loadSensitivity);
  const live = useRef({ handlers, mode, sensitivity });
  live.current = { handlers, mode, sensitivity };
  const everLocked = useRef(false);

  const setSensitivity = useCallback((value: number) => {
    const next = clampSensitivity(value);
    setSensitivityState(next);
    try {
      localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
      // Private browsing: the setting lasts until the page closes.
    }
  }, []);

  const capture = useCallback(() => {
    const surface = surfaceRef.current;
    if (!surface || document.pointerLockElement === surface) return;
    // Chrome refuses a new lock for about a second after Esc. That is not a missing feature,
    // so only a browser that has never locked falls back to free movement.
    const failed = () => {
      if (!everLocked.current) setMode('free');
    };
    if (!surface.requestPointerLock) {
      failed();
      return;
    }
    // unadjustedMovement turns off the system's mouse acceleration, so the same hand
    // movement always turns the view by the same angle. Not every system supports it.
    Promise.resolve(surface.requestPointerLock({ unadjustedMovement: true }))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'NotSupportedError') return surface.requestPointerLock();
        throw error;
      })
      .catch(failed);
  }, [surfaceRef]);

  useEffect(() => {
    const surface = surfaceRef.current;
    if (!surface) return;

    const onLockChange = () => {
      const locked = document.pointerLockElement === surface;
      if (locked) everLocked.current = true;
      setMode(locked ? 'locked' : 'off');
    };
    const onMove = (event: MouseEvent) => {
      if (live.current.mode === 'off') return;
      const k = live.current.sensitivity;
      live.current.handlers.onAim(event.movementX * k, event.movementY * k);
    };
    const onDown = (event: MouseEvent) => {
      if (event.button !== 0) return;
      if (live.current.mode === 'off') capture();
      else live.current.handlers.onPress();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.code === 'BracketLeft') setSensitivity(live.current.sensitivity - 0.1);
      else if (event.code === 'BracketRight') setSensitivity(live.current.sensitivity + 0.1);
      else if (event.code === 'Escape' && live.current.mode === 'free') setMode('off');
    };
    const onMenu = (event: MouseEvent) => event.preventDefault();

    document.addEventListener('pointerlockchange', onLockChange);
    surface.addEventListener('mousemove', onMove);
    surface.addEventListener('mousedown', onDown);
    surface.addEventListener('contextmenu', onMenu);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerlockchange', onLockChange);
      surface.removeEventListener('mousemove', onMove);
      surface.removeEventListener('mousedown', onDown);
      surface.removeEventListener('contextmenu', onMenu);
      window.removeEventListener('keydown', onKey);
      if (document.pointerLockElement === surface) document.exitPointerLock();
    };
  }, [surfaceRef, capture, setSensitivity]);

  return { active: mode !== 'off', sensitivity, setSensitivity, capture };
}
