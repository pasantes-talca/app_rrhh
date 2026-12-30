import { hasRole, roleLabel } from "../../lib/roles";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, BookOpen, Building2, CalendarDays, CalendarX2, ChevronDown, Clock3, FileText, HeartHandshake, LayoutDashboard, LogOut, Megaphone, Menu, Moon, ReceiptText, Settings, ShieldAlert, ShieldCheck, Sun, UserRound, Users, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BackButton } from './back-button';
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { cn } from "../../lib/utils";
import { getCurrentUser, logout } from "../../api/rrhh";
import { NotificationsBell } from './notifications-bell';
import "../../original-portal.css";
import "../../portal-modules.css";

export function AppLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [menuOpen, setMenuOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const userDropdown=useRef<HTMLDivElement>(null);
  const userTrigger=useRef<HTMLButtonElement>(null);
  const openedByHover=useRef(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const session = useQuery({ queryKey: ["session"], queryFn: getCurrentUser, retry: false });
  const closeSession = useMutation({ mutationFn: logout, onSuccess: () => { queryClient.clear(); void navigate("/login", { replace: true }); } });
  const role = roleLabel(session.data);
  const management = hasRole(session.data, "administrador", "recursos_humanos");
  const canFilterCompany = !session.data?.must_change_password && hasRole(session.data, "gerencia");
  const links = [
    { to: "/", label: "Inicio", icon: LayoutDashboard },
    { to: "/estructura", label: "Estructura organizacional", icon: Building2 },
    { to: "/manual-del-trabajador", label: "Manual del trabajador", icon: BookOpen },
    { to: "/nomina", label: "Nómina", icon: Users },
    { to: "/licencias", label: "Licencias", icon: CalendarDays },
    { to: "/vacaciones", label: "Vacaciones", icon: Sun },
    { to: "/valores", label: "Valores", icon: HeartHandshake },
    ...(hasRole(session.data, "administrador", "gerencia") ? [{ to: "/indicadores", label: "Indicadores", icon: Activity }] : []),
    ...(hasRole(session.data, "administrador", "recursos_humanos", "gerencia") ? [{ to: "/ausentismo", label: "Ausentismo", icon: CalendarX2 }] : []),
    ...(management ? [
      { to: "/horas-extra", label: "Horas extra", icon: Clock3 },
      { to: "/sanciones", label: "Sanciones", icon: ShieldAlert },
      { to: "/noticias", label: "Noticias", icon: Megaphone },
      { to: "/documentos", label: "Legajos digitales", icon: FileText },
      { to: "/documentos?vista=privado", label: "Archivo privado", icon: ShieldCheck },
      { to: "/recibos", label: "Recibos de sueldo", icon: ReceiptText },
    ] : [
      ...(session.data?.can_request_overtime || session.data?.can_review_overtime ? [{ to: "/horas-extra", label: session.data.can_request_overtime ? "Mis horas extra" : "Revisión de horas extra", icon: Clock3 }] : []),
      { to: "/noticias", label: "Noticias", icon: Megaphone },
      { to: "/documentos", label: "Mis documentos", icon: FileText },
      { to: "/recibos", label: "Mis recibos", icon: ReceiptText },
    ]),
    ...(hasRole(session.data, "administrador") ? [{ to: "/administracion", label: "Administración", icon: Settings }] : []),
  ].sort((left,right)=>{
    if(left.to==='/')return right.to==='/'?0:-1;
    if(right.to==='/')return 1;
    return left.label.localeCompare(right.label,'es',{sensitivity:'base'});
  });
  const [darkMode, setDarkMode] = useState(() => {
    const stored = window.localStorage.getItem("talca-theme");
    return stored ? stored === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  });
  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
    window.localStorage.setItem("talca-theme", darkMode ? "dark" : "light");
    return () => { document.documentElement.classList.remove("dark"); };
  }, [darkMode]);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setMenuOpen(false); };
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("keydown", close); };
  }, [menuOpen]);
  useEffect(()=>{
    if(!userOpen)return;
    const outside=(event:PointerEvent)=>{if(!userDropdown.current?.contains(event.target as Node))setUserOpen(false);};
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){setUserOpen(false);userTrigger.current?.focus();}};
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',escape);
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
  },[userOpen]);
  return <div className="original-portal app-shell" data-theme={darkMode ? "dark" : "light"}>
    <div className="talca-app-bubbles" aria-hidden="true"><i/><i/><i/><i/></div>
    {menuOpen && <button className="native-overlay" aria-label="Cerrar menú" onClick={() => { setMenuOpen(false); }}/>}
    <aside className={cn("sidebar offcanvas-lg offcanvas-start", menuOpen && "show")} id="appSidebar">
      <button className="native-close-menu" aria-label="Cerrar menú lateral" onClick={() => { setMenuOpen(false); }}><X size={20}/></button>
      <div className="sidebar-inner">
        <NavLink to="/" className="brand" aria-label="Talca Capital Humano"><img src="/logo-talca.png" className="brand-logo" alt="Talca"/><span className="brand-copy"><small>Capital Humano</small></span></NavLink>
        <span className="nav-caption">MENÚ PRINCIPAL</span>
        <nav className="nav flex-column" aria-label="Menú principal">
          {links.map(({to, label, icon: Icon}) => <NavLink key={to} to={to} end={to === "/" || to.startsWith("/documentos")} onClick={() => { setMenuOpen(false); }} className={({isActive}) => cn("nav-link", (isActive || to === "/nomina" && (location.pathname === "/empleados" || location.pathname.startsWith("/empleados/"))) && !to.includes("?") && "active")}><Icon/><span>{label}</span></NavLink>)}
        </nav>
        <div className="sidebar-footer">
          <NavLink to="/perfil" className="nav-link" onClick={() => { setMenuOpen(false); }}><UserRound size={16}/><span>Mi perfil</span></NavLink>
          <button className="nav-link" onClick={() => { closeSession.mutate(); }} disabled={closeSession.isPending}><LogOut size={16}/><span>Cerrar sesión</span></button>
        </div>
      </div>
    </aside>
    <div className="app-main">
      <header className="topbar">
        <button className="btn menu-toggle native-menu-toggle" aria-label="Abrir menú" aria-controls="appSidebar" aria-expanded={menuOpen} onClick={() => { setMenuOpen(true); }}><Menu size={24}/></button>
        <BackButton/>
        <div className="topbar-spacer"/>
        <NotificationsBell open={notificationsOpen} onOpenChange={value=>{setNotificationsOpen(value);if(value)setUserOpen(false);}}/>
        <div ref={userDropdown} className="native-dropdown account-dropdown" onPointerEnter={event=>{if(event.pointerType==='mouse'){openedByHover.current=!userOpen;setUserOpen(true);setNotificationsOpen(false);}}} onPointerLeave={event=>{openedByHover.current=false;if(event.pointerType==='mouse'&&!userDropdown.current?.contains(document.activeElement))setUserOpen(false);}} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setUserOpen(false);}}>
          <button ref={userTrigger} type="button" className="user-menu" aria-label="Menú de usuario" aria-controls="account-actions" aria-expanded={userOpen} onClick={event => { setUserOpen(event.detail>0&&openedByHover.current?true:!userOpen);openedByHover.current=false;setNotificationsOpen(false); }}><span className="user-avatar">{(session.data?.display_name ?? session.data?.username ?? "U").slice(0,1).toUpperCase()}</span><span className="user-copy"><strong>{session.data?.display_name ?? session.data?.username}</strong><small>{role}</small></span><ChevronDown size={12}/></button>
          {userOpen && <div id="account-actions" className="native-popover account-actions"><NavLink to="/perfil" onClick={() => { setUserOpen(false); }}>Mi perfil</NavLink><button type="button" disabled={closeSession.isPending} onClick={() => { closeSession.mutate(); }}>{closeSession.isPending?'Cerrando sesión…':'Cerrar sesión'}</button>{closeSession.isError&&<p role="alert">No se pudo cerrar la sesión. Intentá nuevamente.</p>}</div>}
        </div>
        <button type="button" className="theme-toggle topbar-theme-toggle" aria-label={darkMode ? "Activar modo claro" : "Activar modo oscuro"} aria-pressed={darkMode} onClick={() => { setDarkMode(!darkMode); }}>{darkMode ? <Sun size={16}/> : <Moon size={16}/>}<span>{darkMode ? "Modo claro" : "Modo oscuro"}</span></button>
      </header>
      <main className={cn("main-content original-native-page", location.pathname !== "/" && "portal-module")} data-section={location.pathname.split("/")[1]}><Outlet context={{darkMode, canFilterCompany}}/></main>
    </div>
  </div>;
}

