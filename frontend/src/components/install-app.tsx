import { Download, Share, Smartphone, X } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { installSnapshot, isStandalone, requestAppInstall, subscribeInstall } from '../lib/app-install';
import './install-app.css';

export function InstallApp() {
  const state = useSyncExternalStore(subscribeInstall, installSnapshot);
  // Entrada compacta: nunca tapar el ingreso o los formularios con un aviso automático.
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(false);
  const [notice, setNotice] = useState('');
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 767px)').matches || navigator.maxTouchPoints > 0);
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const update = () => { setMobile(media.matches || navigator.maxTouchPoints > 0); };
    media.addEventListener('change', update);
    return () => { media.removeEventListener('change', update); };
  }, []);
  useEffect(() => {
    if (!expanded) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setExpanded(false); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); };
  }, [expanded]);
  if (state.installed || isStandalone() || (!mobile && !state.prompt)) return null;
  const close = () => {
    setExpanded(false);
  };
  const install = async () => {
    if (busy) return;
    setExpanded(true);
    if (!window.isSecureContext || !state.prompt) { setHelp(true); return; }
    setBusy(true);
    setNotice('');
    try {
      const result = await requestAppInstall();
      if (result !== 'accepted') {
        setHelp(true);
        setNotice(result === 'dismissed' ? 'Instalación cancelada. Podés volver a intentarlo desde el menú del navegador.' : 'Usá el menú del navegador para agregarla.');
      }
    } catch {
      setHelp(true);
      setNotice('El navegador no pudo abrir la instalación. Podés agregarla desde su menú.');
    } finally { setBusy(false); }
  };
  return <aside className={`talca-install ${expanded ? '' : 'talca-install-collapsed'}`} aria-label="Instalar Talca Capital Humano">
    {expanded ? <>
      <button type="button" className="talca-install-close" aria-label="Minimizar aviso de instalación" onClick={close}><X size={18}/></button>
      <div className="talca-install-title"><Smartphone size={22}/><strong>Talca Capital Humano en tu celular</strong></div>
      <p>Agregala a tu pantalla de inicio y abrila como una app. Necesita conexión a Internet.</p>
      {!window.isSecureContext ? <p>Para instalarla, abrí el <a href="https://rrhh.talca.com.ar" target="_blank" rel="noopener noreferrer">sitio seguro de TALCA</a>.</p>
        : !ios && <button type="button" className="talca-install-action" disabled={busy} onClick={() => { void install(); }}><Download size={17}/>{busy ? 'Abriendo instalación…' : 'Instalar aplicación'}</button>}
      {window.isSecureContext && (help || ios) && <div className="talca-install-help">
        {ios ? <p><Share size={15} aria-hidden="true"/> En Safari, abrí <strong>Compartir</strong>, elegí <strong>Agregar a pantalla de inicio</strong> y confirmá <strong>Agregar</strong>. Si aparece «Abrir como app web», activalo.</p>
          : <p>Abrí el menú del navegador <strong>⋮</strong> y elegí <strong>Instalar aplicación</strong> o <strong>Agregar a pantalla de inicio</strong>. Si no aparece, probá desde Chrome o el navegador principal del celular.</p>}
      </div>}
      {notice && <p role="status">{notice}</p>}
    </> : <button type="button" className="talca-install-action" onClick={() => { void install(); }}><Download size={17}/>Instalar aplicación</button>}
  </aside>;
}
