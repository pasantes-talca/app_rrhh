export interface AppInstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type InstallSnapshot = { prompt: AppInstallEvent | null; installed: boolean };
let state: InstallSnapshot = { prompt: null, installed: false };
const subscribers = new Set<() => void>();
let started = false;

export function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function publish(next: InstallSnapshot) {
  state = next;
  for (const subscriber of subscribers) subscriber();
}

export function startAppInstall() {
  if (started) return () => { /* Ya registrado. */ };
  started = true;
  publish({ prompt: null, installed: isStandalone() });
  const beforeInstall = (event: Event) => {
    // Capturar antes de que React o los módulos diferidos terminen de cargar.
    const candidate = event as AppInstallEvent;
    if (typeof candidate.prompt !== 'function') return;
    event.preventDefault();
    publish({ prompt: candidate, installed: isStandalone() });
  };
  const installed = () => { publish({ prompt: null, installed: true }); };
  const display = window.matchMedia('(display-mode: standalone)');
  const displayChanged = (event: MediaQueryListEvent) => { publish({ prompt: state.prompt, installed: event.matches || isStandalone() }); };
  window.addEventListener('beforeinstallprompt', beforeInstall);
  window.addEventListener('appinstalled', installed);
  display.addEventListener('change', displayChanged);
  return () => {
    window.removeEventListener('beforeinstallprompt', beforeInstall);
    window.removeEventListener('appinstalled', installed);
    display.removeEventListener('change', displayChanged);
    started = false;
    publish({ prompt: null, installed: false });
  };
}

export const installSnapshot = () => state;
export function subscribeInstall(callback: () => void) {
  subscribers.add(callback);
  return () => { subscribers.delete(callback); };
}

export async function requestAppInstall() {
  const pending = state.prompt;
  if (!pending) return 'unavailable' as const;
  // El gesto del usuario debe invocar prompt antes de cualquier await.
  let prompting: Promise<void>;
  try { prompting = pending.prompt(); }
  finally { publish({ ...state, prompt: null }); }
  await prompting;
  const choice = await pending.userChoice;
  if (choice.outcome === 'accepted') publish({ prompt: null, installed: true });
  return choice.outcome;
}
