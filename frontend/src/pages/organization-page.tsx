import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, ChartColumn, CheckCircle2, ChevronDown, Download, Factory, Landmark, Package, Pencil, Plus, Search, Star, Users, Wrench, X } from "lucide-react";
import { useState } from "react";
import { getOrganization, type Organization } from "../api/rrhh";
import { saveOrganization } from "../api/organization";
import { Button } from "../components/ui/button";

export function OrganizationPage() {
  const client = useQueryClient();
  const result = useQuery({ queryKey: ["organization"], queryFn: () => getOrganization() });
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<Organization | null>(null);
  const save = useMutation({ mutationFn: saveOrganization, onSuccess: () => {
    setDraft(null); void client.invalidateQueries({ queryKey: ["organization"] });
  } });
  const data = draft ?? result.data;
  const change = (edit: (value: Organization) => void) => {
    if (!draft) return;
    const next = structuredClone(draft); edit(next); setDraft(next);
  };
  if (result.isPending) return <p role="status">Cargando estructura…</p>;
  if (result.isError) return <p role="alert">{result.error.message}</p>;
  if (!data) return null;
  const editing = Boolean(draft);
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();
  const matchingAreas = data.areas.filter(area => !query || normalize([area.name, area.manager.name, area.manager.title, ...area.teams.flatMap(team => [team.title, ...team.members])].join(" ")).includes(normalize(query)));
  const areaIcon = (icon: string) => {
    if (icon.includes("cash") || icon.includes("bank")) return Landmark;
    if (icon.includes("bar-chart") || icon.includes("graph")) return ChartColumn;
    if (icon.includes("box") || icon.includes("truck")) return Package;
    if (icon.includes("gear") || icon.includes("tools")) return Wrench;
    if (icon.includes("building")) return Factory;
    return Users;
  };
  if (!editing) return <section className="organization-module space-y-6">
    <header className="page-heading flex flex-wrap items-start justify-between gap-4"><div><span className="eyebrow">NUESTRA ORGANIZACIÓN</span><h1>Estructura organizacional</h1><p className="mt-2">Una vista clara de los equipos, responsables y líneas de trabajo de Talca.</p></div><div className="flex flex-wrap items-center gap-2"><span className="org-source"><CheckCircle2 size={13}/> {new Date(data.updated_at).toLocaleDateString("es-AR", {timeZone:"UTC"})}</span>{data.can_edit && <><Button variant="outline" asChild><a href="/api/v1/organization/pdf"><Download className="size-4"/>Descargar PDF</a></Button><Button disabled={!data.editor_ready} onClick={() => { setQuery(""); setDraft(structuredClone(data)); save.reset(); }}><Pencil className="size-4"/>Editar estructura</Button></>}</div></header>
    {data.can_edit && !data.editor_ready && <p role="status" className="rounded-xl bg-amber-50 p-4 text-amber-900">Falta aplicar la migración de versiones del organigrama. La consulta y el PDF siguen disponibles.</p>}
    <div className="org-chart-search"><Search size={18}/><input type="search" aria-label="Buscar persona, cargo o área" placeholder="Buscar una persona, cargo o área" value={query} onChange={event => { setQuery(event.target.value); }}/>{query && <button type="button" aria-label="Limpiar búsqueda" onClick={() => { setQuery(""); }}><X size={16}/></button>}</div>
    {!query && <section className="org-leadership" aria-label="Dirección">{data.leadership.map((person,index) => <div key={person.title + String(index)}>{index > 0 && <span className="org-connector"/>}<article className={`org-leader ${index === 0 ? "primary" : "secondary"}`}><span className="org-avatar">{person.name.slice(0,1)}</span><div><small>{person.title}</small><strong>{person.name}</strong></div><span className="org-level">{index === 0 ? "DIRECCIÓN" : "OPERACIONES"}</span></article></div>)}</section>}
    <div className="org-chart-heading"><div><span/><h2>Áreas y equipos</h2></div><p>{data.total_people} personas representadas en el organigrama</p></div>
    <div className="org-chart-grid">{matchingAreas.map((area,index) => {const Icon=areaIcon(area.icon);return <details key={area.name + String(index)} className={`org-area org-${area.color}`} open={index < 3 || Boolean(query)}><summary><span className="org-area-icon"><Icon size={21}/></span><span className="org-area-title"><small>ÁREA</small><strong>{area.name}</strong></span><span className="org-area-count">{area.teams.length} equipos</span><ChevronDown className="org-chevron" size={15}/></summary><div className="org-area-body"><div className="org-responsible"><span>{area.manager.name.slice(0,1)}</span><div><small>{area.manager.title}</small><strong>{area.manager.name}</strong></div><Star size={13} fill="currentColor"/></div><div className="org-team-list">{area.teams.map((team,ti) => <section key={team.title+String(ti)} className="org-team"><header><span/><h3>{team.title}</h3>{team.members.length > 0 && <em>{team.members.length}</em>}</header><div>{team.members.map((name,ni) => <span key={name+String(ni)} className="org-member">{name}</span>)}</div></section>)}</div></div></details>;})}</div>
    {matchingAreas.length === 0 && <div className="module-empty"><Building2/><strong>No encontramos coincidencias</strong><p>Probá con otro nombre, cargo o área.</p><Button variant="outline" onClick={() => { setQuery(""); }}>Ver organigrama completo</Button></div>}
  </section>;
  const field = (label: string, value: string, update: (value: string) => void) =>
    <label className="block text-sm font-semibold">{label}<input required maxLength={150} value={value} onChange={e => { update(e.target.value); }} className="mt-1 w-full rounded-xl border bg-white p-3"/></label>;
  return <section className="mx-auto max-w-7xl space-y-6">
    <header><span className="eyebrow">NUESTRA ORGANIZACIÓN</span><h1>Editar estructura organizacional</h1><p className="mt-2 text-neutral-500">Revisá la nueva versión antes de publicarla.</p></header>
    <p className="rounded-xl border p-4 text-sm">Estos cambios actualizan el organigrama visible; no reasignan supervisores ni permisos. Se conserva el historial.</p>
    <form className="space-y-6" onSubmit={e => { e.preventDefault(); if (draft && window.confirm("¿Publicar esta nueva versión del organigrama?")) save.mutate(draft); }}>
      <div className="grid gap-4 md:grid-cols-2">{data.leadership.map((person,index) => <article key={index} className="space-y-3 rounded-2xl border bg-white p-6">{field("Cargo",person.title,value => {change(next => {const target=next.leadership[index];if(target)target.title=value;});})}{field("Nombre",person.name,value => {change(next => {const target=next.leadership[index];if(target)target.name=value;});})}</article>)}</div>
      <h2 className="text-xl font-bold">Áreas y equipos</h2>
      <div className="grid items-start gap-5 lg:grid-cols-2">{data.areas.map((area,ai) => <article key={ai} className="space-y-5 rounded-2xl border bg-white p-5">
        <div className="space-y-3">{field("Área",area.name,value => {change(next => {const target=next.areas[ai];if(target)target.name=value;});})}{field("Cargo del responsable",area.manager.title,value => {change(next => {const target=next.areas[ai];if(target)target.manager.title=value;});})}{field("Responsable",area.manager.name,value => {change(next => {const target=next.areas[ai];if(target)target.manager.name=value;});})}<Button type="button" variant="outline" onClick={() => {if(window.confirm("¿Quitar esta área de la nueva versión?"))change(next => {next.areas.splice(ai,1);});}}>Quitar área</Button></div>
        {area.teams.map((team,ti) => <div key={ti} className="space-y-2 border-t pt-4">{field("Equipo",team.title,value => {change(next => {const target=next.areas[ai]?.teams[ti];if(target)target.title=value;});})}<label className="block text-sm font-semibold">Integrantes (uno por línea)<textarea rows={5} value={team.members.join("\n")} onChange={e => {const value=e.target.value.split("\n");change(next => {const target=next.areas[ai]?.teams[ti];if(target)target.members=value;});}} className="mt-1 w-full rounded-xl border p-3"/></label><Button type="button" variant="outline" onClick={() => {if(window.confirm("¿Quitar este equipo?"))change(next => {next.areas[ai]?.teams.splice(ti,1);});}}>Quitar equipo</Button></div>)}
        <Button type="button" variant="outline" onClick={() => {change(next => {next.areas[ai]?.teams.push({title:"",members:[]});});}}><Plus className="size-4"/>Agregar equipo</Button>
      </article>)}</div>
      <Button type="button" variant="outline" onClick={() => {change(next => {next.areas.push({name:"",color:"red",icon:"bi-people",manager:{title:"",name:""},teams:[]});});}}><Plus className="size-4"/>Agregar área</Button>
      {save.isError && <p role="alert">{save.error.message}</p>}
      <div className="flex gap-3"><Button disabled={save.isPending}>{save.isPending?"Publicando…":"Publicar cambios"}</Button><Button type="button" variant="outline" disabled={save.isPending} onClick={() => {setDraft(null);}}>Cancelar</Button></div>
    </form>
  </section>;
}

