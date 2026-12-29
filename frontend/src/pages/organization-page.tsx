import { SearchableSelect } from '../components/ui/searchable-select';
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, ChartColumn, CheckCircle2, ChevronDown, Download, Factory, Landmark, Package, Pencil, Plus, Search, Star, Users, Wrench, X } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { getOrganization, type Organization } from "../api/rrhh";
import { saveOrganization } from "../api/organization";
import { Button } from "../components/ui/button";
import { BranchEditor, TeamDiagram } from "../components/organization-branches";
import { allTeamText, branchOptions, preserveReportingLinks } from "../lib/organization-tree";
import { OrganizationDiagram } from '../components/organization-diagram';
import {OrganizationVisualEditor} from '../components/organization-visual-editor';
import {editorDraft} from '../lib/organization-editor';

export function OrganizationPage() {
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const requestedSite = params.get("sede");
  const site = requestedSite === "mendoza" || requestedSite === "salta" ? requestedSite : undefined;
  const result = useQuery({ queryKey: ["organization", site ?? "default"], queryFn: () => getOrganization("", site) });
  const [query, setQuery] = useState("");
  const [presentation,setPresentation]=useState<'diagram'|'sections'>('diagram');
  const [schemeLayout,setSchemeLayout]=useState<'source'|'published'>('source');
  const [draft, setDraft] = useState<Organization | null>(null);
  const [editorMode,setEditorMode]=useState<'visual'|'forms'>('visual');
  const [editError,setEditError]=useState('');
  const save = useMutation({ mutationFn: saveOrganization, onSuccess: (published) => {
    client.setQueryData(["organization",site??"default"],published);
    setDraft(null); setPresentation('diagram'); void client.invalidateQueries({ queryKey: ["organization"] });
  } });
  const data = draft ?? result.data;
  const change = (edit: (value: Organization) => void) => {
    if (!draft) return;
    const next = structuredClone(draft);
    try {preserveReportingLinks(next,edit);setDraft(next);setEditError('');}
    catch(error){setEditError(error instanceof Error?error.message:'No fue posible modificar esa dependencia.');}
  };
  if (result.isPending) return <p role="status">Cargando estructura…</p>;
  if (result.isError) return <p role="alert">{result.error.message}</p>;
  if (!data) return null;
  const editing = Boolean(draft);
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();
  const matchingAreas = data.areas.filter(area => !query || normalize([area.name, area.manager.name, area.manager.title, ...allTeamText(area.teams)].join(" ")).includes(normalize(query)));
  const areaIcon = (icon: string) => {
    if (icon.includes("cash") || icon.includes("bank")) return Landmark;
    if (icon.includes("bar-chart") || icon.includes("graph")) return ChartColumn;
    if (icon.includes("box") || icon.includes("truck")) return Package;
    if (icon.includes("gear") || icon.includes("tools")) return Wrench;
    if (icon.includes("building")) return Factory;
    return Users;
  };
  if (!editing) return <section className="organization-module space-y-6">
    <header className="page-heading flex flex-wrap items-start justify-between gap-4"><div><span className="eyebrow">NUESTRA ORGANIZACIÓN · {data.site_label.toLocaleUpperCase()}</span><h1>Estructura organizacional</h1><p className="mt-2">Una vista clara de los equipos, responsables y líneas de trabajo de Talca.</p></div><div className="flex flex-wrap items-center gap-2"><span className="org-source"><CheckCircle2 size={13}/> {new Date(data.updated_at).toLocaleDateString("es-AR", {timeZone:"UTC"})}</span>{data.can_edit && <><Button variant="outline" asChild><a href={`/api/v1/organization/pdf?site=${data.site}${presentation==='diagram'&&!data.layout_diagram&&data.reference_diagram&&schemeLayout==='source'?'&layout=source':''}`}><Download className="size-4"/>Descargar PDF</a></Button><Button disabled={!data.editor_ready} onClick={() => { setQuery(""); setEditorMode('visual'); setDraft(editorDraft(data)); save.reset(); }}><Pencil className="size-4"/>Editar estructura</Button></>}</div></header>
    {data.can_edit && <p className="text-sm text-neutral-500">Descargar PDF guarda el esquema completo de {data.site_label} en una sola hoja horizontal de gran formato, con los mismos cuadros y conexiones. El texto se mantiene nítido al ampliar; al imprimir en A4 se reduce la letra.</p>}
    <div className="rounded-2xl border bg-white p-4"><nav className="flex flex-wrap items-center gap-3" aria-label="Organigramas por sede"><span className="mr-auto flex items-center gap-2 text-sm font-semibold"><Building2 size={18}/>Ver organigrama</span>{data.sites.map(option => <Button key={option.value} type="button" variant={data.site === option.value ? "default" : "outline"} aria-label={`Ver organigrama de ${option.label}`} aria-pressed={data.site === option.value} onClick={() => { setQuery(""); setSchemeLayout('source'); save.reset(); const next = new URLSearchParams(params); next.set("sede",option.value); setParams(next); }}>{option.label}</Button>)}</nav>{data.site === "salta" && <p className="mt-3 text-sm text-neutral-500">Incluye los responsables corporativos de Mendoza que figuran en el organigrama de Salta. Esta vista no cambia la plaza laboral de las personas.</p>}</div>
    {data.can_edit && !data.editor_ready && <p role="status" className="rounded-xl bg-amber-50 p-4 text-amber-900">Falta aplicar la migración de versiones del organigrama. La consulta y el PDF siguen disponibles.</p>}
    <nav className="org-view-options" aria-label="Presentación del organigrama"><Button type="button" variant={presentation==='diagram'?'default':'outline'} aria-pressed={presentation==='diagram'} onClick={()=>{setPresentation('diagram');setQuery('');}}>Esquema jerárquico</Button><Button type="button" variant={presentation==='sections'?'default':'outline'} aria-pressed={presentation==='sections'} onClick={()=>{setPresentation('sections');}}>Secciones y equipos</Button></nav>
    {presentation==='diagram'&&<OrganizationDiagram key={`${data.site}:${data.version}:${schemeLayout}`} data={data} layout={schemeLayout} onLayoutChange={setSchemeLayout}/>}
    {presentation==='sections'&&<div className="org-sections-view">
    <div className="org-chart-search"><Search size={18}/><input type="search" aria-label="Buscar persona, cargo o área" placeholder="Buscar una persona, cargo o área" value={query} onChange={event => { setQuery(event.target.value); }}/>{query && <button type="button" aria-label="Limpiar búsqueda" onClick={() => { setQuery(""); }}><X size={16}/></button>}</div>
    {!query && <section className="org-leadership" aria-label="Dirección">{data.leadership.map((person,index) => <div key={person.title + String(index)}>{index > 0 && <span className="org-connector"/>}<article className={`org-leader ${index === 0 ? "primary" : "secondary"}`}><span className="org-avatar">{person.name.slice(0,1)}</span><div><small>{person.title}</small><strong>{person.name}</strong></div><span className="org-level">{index === 0 ? "DIRECCIÓN" : "OPERACIONES"}</span></article></div>)}</section>}
    <div className="org-chart-heading"><div><span/><h2>Áreas y equipos</h2></div><p>{data.total_people} personas representadas en el organigrama</p></div>
    <div className="org-chart-grid">{matchingAreas.map((area,index) => {const Icon=areaIcon(area.icon);return <details key={area.name + String(index)} className={`org-area org-${area.color}`} open><summary><span className="org-area-icon"><Icon size={21}/></span><span className="org-area-title"><small>ÁREA</small><strong>{area.name}</strong></span><span className="org-area-count">{area.teams.length} equipos</span><ChevronDown className="org-chevron" size={15}/></summary><div className="org-area-body"><p className="org-reporting">{area.reporting_style==='funcional'?'Vínculo funcional':'Depende de'}: {data.leadership[area.reports_to==='direccion'?0:1]?.title}</p><div className="org-responsible"><span>{area.manager.name.slice(0,1)}</span><div><small>{area.manager.title}</small><strong>{area.manager.name}</strong></div><Star size={13} fill="currentColor"/></div><TeamDiagram teams={area.teams} operationsLink={area.operations_link}/></div></details>;})}</div>
    {matchingAreas.length === 0 && <div className="module-empty"><Building2/><strong>No encontramos coincidencias</strong><p>Probá con otro nombre, cargo o área.</p><Button variant="outline" onClick={() => { setQuery(""); }}>Ver organigrama completo</Button></div>}
    </div>}
  </section>;
  if(draft&&editorMode==='visual')return <OrganizationVisualEditor value={draft} onChange={setDraft} onPublish={()=>{save.mutate(draft);}} onCancel={()=>{setDraft(null);}} onForms={()=>{setEditorMode('forms');}} saving={save.isPending} saveError={save.isError?save.error.message:undefined}/>;
  const field = (label: string, value: string, update: (value: string) => void) =>
    <label className="block text-sm font-semibold">{label}<input required maxLength={150} value={value} onChange={e => { update(e.target.value); }} className="mt-1 w-full rounded-xl border bg-white p-3"/></label>;
  return <section className="mx-auto max-w-7xl space-y-6">
    <header><span className="eyebrow">NUESTRA ORGANIZACIÓN · {data.site_label.toLocaleUpperCase()}</span><h1>Editar estructura organizacional</h1><p className="mt-2 text-neutral-500">Revisá la nueva versión de {data.site_label} antes de publicarla. El otro organigrama no se modifica.</p><Button type="button" variant="outline" onClick={()=>{if(draft)setDraft(editorDraft(draft));setEditorMode('visual');}}>Volver al editor visual</Button></header>
    <p className="rounded-xl border p-4 text-sm">Podés agregar áreas, equipos, personas y subramas, cambiar responsables, reordenar o mover ramas entre áreas. El PDF conservará esta jerarquía. Estos cambios no crean fichas de empleados ni reasignan supervisores o permisos; se conserva el historial.</p>
    <form className="space-y-6" onSubmit={e => { e.preventDefault(); if (draft && window.confirm(`¿Publicar esta nueva versión del organigrama de ${draft.site_label}?`)) save.mutate(draft); }}>
      <div className="grid gap-4 md:grid-cols-2">{data.leadership.map((person,index) => <article key={index} className="space-y-3 rounded-2xl border bg-white p-6">{field("Cargo",person.title,value => {change(next => {const target=next.leadership[index];if(target)target.title=value;});})}{field("Nombre",person.name,value => {change(next => {const target=next.leadership[index];if(target)target.name=value;});})}</article>)}</div>
      <h2 className="text-xl font-bold">Áreas y equipos</h2>
      <div className="grid items-start gap-5 lg:grid-cols-2">{data.areas.map((area,ai) => <article key={ai} className="space-y-5 rounded-2xl border bg-white p-5">
        <div className="space-y-3">{field("Área",area.name,value => {change(next => {const target=next.areas[ai];if(target)target.name=value;});})}{field("Cargo del responsable",area.manager.title,value => {change(next => {const target=next.areas[ai];if(target)target.manager.title=value;});})}{field("Responsable",area.manager.name,value => {change(next => {const target=next.areas[ai];if(target)target.manager.name=value;});})}<label className="block text-sm font-semibold">Dependencia del área<SearchableSelect value={area.reports_to??'operaciones'} onChange={event=>{change(next=>{const target=next.areas[ai];if(target)target.reports_to=event.target.value==='direccion'?'direccion':'operaciones';});}} className="mt-1 w-full rounded-xl border bg-white p-3"><option value="direccion">Gerencia General</option><option value="operaciones">Gerencia de Operaciones</option></SearchableSelect></label><label className="block text-sm font-semibold">Tipo de relación<SearchableSelect value={area.reporting_style??'jerarquica'} onChange={event=>{change(next=>{const target=next.areas[ai];if(target)target.reporting_style=event.target.value==='funcional'?'funcional':'jerarquica';});}} className="mt-1 w-full rounded-xl border bg-white p-3"><option value="jerarquica">Jerárquica</option><option value="funcional">Funcional (línea discontinua)</option></SearchableSelect></label><label className="block text-sm font-semibold">Rama con vínculo adicional a Operaciones<SearchableSelect value={area.operations_link?.join('.')??''} onChange={event=>{const path=event.target.value;change(next=>{const target=next.areas[ai];if(!target)return;if(path)target.operations_link=path.split('.').map(Number);else delete target.operations_link;});}} className="mt-1 w-full rounded-xl border bg-white p-3"><option value="">Ninguna</option>{branchOptions(area.teams).map(option=><option key={option.path.join('.')} value={option.path.join('.')}>{option.title||'Nueva rama'}</option>)}</SearchableSelect></label><Button type="button" variant="outline" onClick={() => {if(window.confirm("¿Quitar esta área de la nueva versión?"))change(next => {next.areas.splice(ai,1);});}}>Quitar área</Button></div>
        <div className="flex flex-wrap gap-3"><label className="text-sm font-semibold">Color<SearchableSelect value={area.color} onChange={event=>{change(next=>{const target=next.areas[ai];if(target)target.color=event.target.value;});}} className="ml-2 rounded-lg border bg-white p-2">{["gold","violet","orange","blue","red","slate","pink","green","cyan"].map(color=><option key={color}>{color}</option>)}</SearchableSelect></label><Button type="button" variant="outline" disabled={ai===0} onClick={()=>{change(next=>{const moved=next.areas.splice(ai,1)[0];if(moved)next.areas.splice(ai-1,0,moved);});}}>Subir área</Button><Button type="button" variant="outline" disabled={ai===data.areas.length-1} onClick={()=>{change(next=>{const moved=next.areas.splice(ai,1)[0];if(moved)next.areas.splice(ai+1,0,moved);});}}>Bajar área</Button></div>
        <div className="org-editor-branches">{area.teams.map((_,ti)=><BranchEditor key={ti} value={data} area={ai} path={[ti]} onEdit={change}/>)}</div>
        <Button type="button" variant="outline" onClick={() => {change(next => {next.areas[ai]?.teams.push({title:"",members:[]});});}}><Plus className="size-4"/>Agregar equipo</Button>
      </article>)}</div>
      <Button type="button" variant="outline" onClick={() => {change(next => {next.areas.push({name:"",color:"red",icon:"bi-people",manager:{title:"",name:""},teams:[]});});}}><Plus className="size-4"/>Agregar área</Button>
      {save.isError && <p role="alert">{save.error.message}</p>}
      {editError&&<p role="alert">{editError}</p>}
      <div className="flex gap-3"><Button disabled={save.isPending}>{save.isPending?"Publicando…":"Publicar cambios"}</Button><Button type="button" variant="outline" disabled={save.isPending} onClick={() => {setDraft(null);}}>Cancelar</Button></div>
    </form>
  </section>;
}

