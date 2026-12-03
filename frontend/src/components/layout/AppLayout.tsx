import { hasRole, roleLabel } from "../../lib/roles";
import { CompanyFilter } from "../common/company-filter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Bell, Building2, CalendarDays, CalendarX2, ChevronDown, Clock3, FileText, LayoutDashboard, LogOut, Megaphone, Menu, Moon, ReceiptText, Send, Settings, ShieldAlert, ShieldCheck, Sun, UserRound, Users, X } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { cn } from "../../lib/utils";
import { getCurrentUser, getNotifications, logout } from "../../api/rrhh";
import "../../original-portal.css";
import "../../portal-modules.css";

export function AppLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [menuOpen, setMenuOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const session = useQuery({ queryKey: ["session"], queryFn: getCurrentUser, retry: false });
  const notifications = useQuery({ queryKey: ["notifications"], queryFn: getNotifications, refetchInterval: 60_000 });
  const unread = notifications.data?.filter(item => !item.read).length ?? 0;
  const closeSession = useMutation({ mutationFn: logout, onSuccess: () => { queryClient.clear(); void navigate("/login", { replace: true }); } });
  const role = roleLabel(session.data);
  const management = hasRole(session.data, "administrador", "recursos_humanos");
  const canFilterCompany = !session.data?.must_change_password && hasRole(session.data, "administrador", "recursos_humanos", "gerencia");
  const links = [
    { to: "/", label: "Inicio", icon: LayoutDashboard },
    { to: "/estructura", label: "Estructura organizacional", icon: Building2 },
    { to: "/vacaciones", label: management || hasRole(session.data, "gerencia") ? "Vacaciones" : "Mis vacaciones", icon: Sun },
    ...(hasRole(session.data, "administrador", "gerencia") ? [{ to: "/indicadores", label: "Indicadores", icon: Activity }] : []),
    ...(hasRole(session.data, "administrador", "recursos_humanos", "gerencia") ? [{ to: "/ausentismo", label: "Ausentismo", icon: CalendarX2 }] : []),
    ...(management ? [
      { to: "/empleados", label: "Empleados", icon: Users },
      { to: "/licencias", label: "Licencias", icon: CalendarDays },
      { to: "/horas-extra", label: "Horas extra", icon: Clock3 },
      { to: "/sanciones", label: "Sanciones", icon: ShieldAlert },
      { to: "/noticias", label: "Noticias", icon: Megaphone },
      { to: "/fechas-importantes", label: "Fechas importantes", icon: CalendarDays },
      { to: "/documentos", label: "Legajos digitales", icon: FileText },
      { to: "/documentos?vista=privado", label: "Archivo privado", icon: ShieldCheck },
      { to: "/recibos", label: "Recibos de sueldo", icon: ReceiptText },
    ] : [
      { to: "/licencias", label: "Mis licencias", icon: CalendarDays },
      { to: "/horas-extra", label: "Mis horas extra", icon: Clock3 },
      { to: "/noticias", label: "Noticias", icon: Megaphone },
      { to: "/documentos", label: "Mis documentos", icon: FileText },
      { to: "/recibos", label: "Mis recibos", icon: ReceiptText },
      { to: "/documentos?enviar=1", label: "Enviar a RR. HH.", icon: Send },
    ]),
    ...(hasRole(session.data, "administrador") ? [{ to: "/administracion", label: "Administración", icon: Settings }] : []),
  ];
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
  return <div className="original-portal app-shell" data-theme={darkMode ? "dark" : "light"}>
    <div className="talca-app-bubbles" aria-hidden="true"><i/><i/><i/><i/></div>
    {menuOpen && <button className="native-overlay" aria-label="Cerrar menú" onClick={() => { setMenuOpen(false); }}/>}
    <aside className={cn("sidebar offcanvas-lg offcanvas-start", menuOpen && "show")} id="appSidebar">
      <button className="native-close-menu" aria-label="Cerrar menú lateral" onClick={() => { setMenuOpen(false); }}><X size={20}/></button>
      <div className="sidebar-inner">
        <NavLink to="/" className="brand"><img src="/logo-talca.png" className="brand-logo" alt="Talca"/><span className="brand-copy"><small>Personas · Siempre con vos</small></span></NavLink>
        <span className="nav-caption">MENÚ PRINCIPAL</span>
        <nav className="nav flex-column">
          {links.map(({to, label, icon: Icon}) => <NavLink key={to} to={to} end={to === "/" || to.startsWith("/documentos")} onClick={() => { setMenuOpen(false); }} className={({isActive}) => cn("nav-link", isActive && !to.includes("?") && "active")}><Icon/><span>{label}</span></NavLink>)}
        </nav>
        <div className="sidebar-footer">
          <NavLink to="/perfil" className="nav-link"><UserRound size={16}/><span>Mi perfil</span></NavLink>
          <button className="nav-link" onClick={() => { closeSession.mutate(); }} disabled={closeSession.isPending}><LogOut size={16}/><span>Cerrar sesión</span></button>
        </div>
      </div>
    </aside>
    <div className="app-main">
      <header className="topbar">
        <button className="btn menu-toggle native-menu-toggle" aria-label="Abrir menú" aria-controls="appSidebar" aria-expanded={menuOpen} onClick={() => { setMenuOpen(true); }}><Menu size={24}/></button>
        <div className="topbar-spacer"/>
        <div className="native-dropdown">
          <button className="notification-button" aria-label={`Notificaciones: ${String(unread)} sin leer`} aria-expanded={notificationsOpen} onClick={() => { setNotificationsOpen(!notificationsOpen); setUserOpen(false); }}><Bell size={18}/>{unread > 0 && <span>{unread < 100 ? unread : "99+"}</span>}</button>
          {notificationsOpen && <div className="native-popover notification-dropdown"><div className="notification-dropdown-head"><div><strong>Notificaciones</strong><small>{unread} sin leer</small></div><NavLink to="/notificaciones" onClick={() => { setNotificationsOpen(false); }}>Ver todas</NavLink></div>{notifications.data?.slice(0,5).map(item => <NavLink key={item.id} to="/notificaciones" onClick={() => { setNotificationsOpen(false); }}><strong>{item.title}</strong><small className="block">{item.message}</small></NavLink>)}{!notifications.data?.length && <p className="p-4 text-sm">No tenés notificaciones nuevas.</p>}</div>}
        </div>
        <div className="native-dropdown">
          <button className="user-menu" aria-label="Menú de usuario" aria-expanded={userOpen} onClick={() => { setUserOpen(!userOpen); setNotificationsOpen(false); }}><span className="user-avatar">{(session.data?.display_name ?? session.data?.username ?? "U").slice(0,1).toUpperCase()}</span><span className="user-copy"><strong>{session.data?.display_name ?? session.data?.username}</strong><small>{role}</small></span><ChevronDown size={12}/></button>
          {userOpen && <div className="native-popover"><NavLink to="/perfil" onClick={() => { setUserOpen(false); }}>Mi perfil</NavLink><button onClick={() => { closeSession.mutate(); }}>Cerrar sesión</button></div>}
        </div>
        <button type="button" className="theme-toggle topbar-theme-toggle" aria-label={darkMode ? "Activar modo claro" : "Activar modo oscuro"} aria-pressed={darkMode} onClick={() => { setDarkMode(!darkMode); }}>{darkMode ? <Sun size={16}/> : <Moon size={16}/>}<span>{darkMode ? "Modo claro" : "Modo oscuro"}</span></button>
      </header>
      <main className={cn("main-content original-native-page", location.pathname !== "/" && "portal-module")} data-section={location.pathname.split("/")[1]}>{canFilterCompany && [ "/empleados", "/vacaciones", "/licencias", "/ausentismo", "/indicadores", "/horas-extra", "/sanciones", "/documentos", "/recibos"].includes(location.pathname) && <CompanyFilter/>}<Outlet context={{darkMode, canFilterCompany}}/></main>
    </div>
  </div>;
}

