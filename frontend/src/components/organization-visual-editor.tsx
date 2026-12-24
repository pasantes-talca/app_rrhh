import {useEffect,useId,useMemo,useRef,useState,type PointerEvent as ReactPointerEvent} from 'react';
import {ArrowDownRight,Check,Hand,MousePointer2,Plus,Redo2,Save,Search,Trash2,Undo2,ZoomIn,ZoomOut} from 'lucide-react';
import type {Organization} from '../api/rrhh';
import {previewOrganization} from '../api/organization';
import {connectEntry,editorEntries,editorScene,initialScene,removeEntry,type EditorEntry,type Rectangle} from '../lib/organization-editor';
import {normalizeDiagramText,type DiagramNode} from '../lib/organization-diagram';
import {branchOptions,teamList} from '../lib/organization-tree';
import {Button} from './ui/button';
import {SearchableSelect} from './ui/searchable-select';
import './organization-visual-editor.css';

type Props={value:Organization;onChange:(next:Organization)=>void;onPublish:()=>void;onCancel:()=>void;onForms:()=>void;saving:boolean;saveError?:string|undefined};
type Interaction={pointer:number;mode:'move'|'resize';id:string;startX:number;startY:number;rect:Rectangle}|{pointer:number;mode:'pan';startX:number;startY:number;left:number;top:number}|{pointer:number;mode:'connect';parent:string};
const rectangle=(node:DiagramNode):Rectangle=>({x:node.x,y:node.y,width:node.width,height:node.height});

export function OrganizationVisualEditor({value,onChange,onPublish,onCancel,onForms,saving,saveError}:Props){
  const [base,setBase]=useState(()=>initialScene(value));
  const [selected,setSelected]=useState('direction');
  const [cardId,setCardId]=useState<string>();
  const [past,setPast]=useState<Organization[]>([]),[future,setFuture]=useState<Organization[]>([]);
  const [error,setError]=useState(''),[previewError,setPreviewError]=useState(''),[checking,setChecking]=useState(false);
  const [zoom,setZoom]=useState(1),[snap,setSnap]=useState(true),[tool,setTool]=useState<'select'|'pan'|'connect'>('select');
  const [pendingParent,setPendingParent]=useState<string|null>(null),[query,setQuery]=useState('');
  const [live,setLive]=useState<{id:string;rect:Rectangle}|null>(null),[line,setLine]=useState<{x:number;y:number}|null>(null);
  const interaction=useRef<Interaction|null>(null),viewport=useRef<HTMLDivElement>(null),inspector=useRef<HTMLElement>(null);
  const firstFocus=useRef(false),marker=useId().replace(/:/g,'');
  const focusNew=useRef<string|null>(null);
  const entries=useMemo(()=>editorEntries(value),[value]);
  const scene=useMemo(()=>editorScene(value,base,live),[value,base,live]);
  const entry=entries.find(item=>item.key===selected);
  const selectedId=cardId&&scene.bindings[selected]?.includes(cardId)?cardId:scene.bindings[selected]?.[0];
  const node=scene.diagram.nodes.find(item=>item.id===selectedId);
  useEffect(()=>{
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      void previewOrganization(value,controller.signal).then(response=>{
        if(controller.signal.aborted)return;
        setBase(initialScene(response));setPreviewError('');setChecking(false);
      }).catch((reason:unknown)=>{if(!controller.signal.aborted){setPreviewError(reason instanceof Error?reason.message:'No se pudo validar el borrador.');setChecking(false);}});
    },400);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[value]);
  useEffect(()=>{
    if(firstFocus.current||!viewport.current)return;
    firstFocus.current=true;
    const canvas=viewport.current,root=scene.diagram.nodes.find(item=>item.id===scene.diagram.focus_id);
    if(root){canvas.scrollLeft=(root.x+root.width/2)-canvas.clientWidth/2;canvas.scrollTop=Math.max(0,root.y-50);}
  },[scene]);
  useEffect(()=>{
    const canvas=viewport.current;if(!canvas||typeof ResizeObserver==='undefined')return;
    let previousWidth=canvas.clientWidth;
    const observer=new ResizeObserver(()=>{const width=canvas.clientWidth;if(width!==previousWidth)canvas.scrollLeft+=(previousWidth-width)/2;previousWidth=width;});
    observer.observe(canvas);return ()=>{observer.disconnect();};
  },[]);
  useEffect(()=>{
    if(!focusNew.current||focusNew.current!==selected||!node||!viewport.current)return;
    const canvas=viewport.current;
    canvas.scrollLeft=(node.x+node.width/2)*zoom-canvas.clientWidth/2;
    canvas.scrollTop=Math.max(0,node.y*zoom-60);
    focusNew.current=null;
  },[selected,node,zoom]);

  const commit=(edit:(next:Organization)=>void)=>{
    try{
      const next=structuredClone(value);edit(next);
      const active=new Set(editorEntries(next).map(item=>item.key));
      const cards=new Set(Object.entries(scene.bindings).filter(([key])=>active.has(key)).flatMap(([,ids])=>ids));
      for(const key of active)cards.add(`layout-node-${key}`);
      if(next.layout_overrides)next.layout_overrides=Object.fromEntries(Object.entries(next.layout_overrides).filter(([id])=>cards.has(id)));
      setPast([...past.slice(-49),value]);setFuture([]);setChecking(true);setError('');onChange(next);
    }catch(reason){setError(reason instanceof Error?reason.message:'No se pudo realizar ese cambio.');}
  };
  const undo=()=>{const previous=past.at(-1);if(previous){setFuture([value,...future]);setPast(past.slice(0,-1));setChecking(true);onChange(previous);setError('');}};
  const redo=()=>{const next=future[0];if(next){setPast([...past,value]);setFuture(future.slice(1));setChecking(true);onChange(next);setError('');}};
  const choose=(item:EditorEntry,id=scene.bindings[item.key]?.[0],focus=false)=>{
    setSelected(item.key);setCardId(id);
    if(focus){const target=scene.diagram.nodes.find(n=>n.id===id),canvas=viewport.current;if(target&&canvas){canvas.scrollLeft=(target.x+target.width/2)*zoom-canvas.clientWidth/2;canvas.scrollTop=Math.max(0,target.y*zoom-60);}}
  };
  const changeZoom=(next:number)=>{
    const scale=Math.max(.025,Math.min(2,next)),canvas=viewport.current;
    const left=canvas?(canvas.scrollLeft+canvas.clientWidth/2)/zoom:0,top=canvas?(canvas.scrollTop+canvas.clientHeight/2)/zoom:0;
    setZoom(scale);requestAnimationFrame(()=>{if(canvas){canvas.scrollLeft=left*scale-canvas.clientWidth/2;canvas.scrollTop=top*scale-canvas.clientHeight/2;}});
  };
  const keyFor=(id:string)=>Object.entries(scene.bindings).find(([,ids])=>ids.includes(id))?.[0];
  const begin=(event:ReactPointerEvent<HTMLElement>,target:DiagramNode,mode:'move'|'resize')=>{
    event.stopPropagation();if(event.button!==0||saving)return;
    const key=keyFor(target.id),item=entries.find(item=>item.key===key);if(!item)return;
    if(tool==='connect'&&mode==='move'){
      if(pendingParent){commit(next=>{connectEntry(next,item.key,pendingParent);});setPendingParent(null);setTool('select');}else setPendingParent(item.key);
      choose(item,target.id);return;
    }
    choose(item,target.id);
    if(tool==='pan'&&mode==='move'){startPan(event);return;}
    event.preventDefault();interaction.current={pointer:event.pointerId,mode,id:target.id,startX:event.clientX,startY:event.clientY,rect:rectangle(target)};
    viewport.current?.setPointerCapture(event.pointerId);
  };
  const startPan=(event:ReactPointerEvent<HTMLElement>)=>{
    const canvas=viewport.current;if(!canvas||event.button!==0)return;
    interaction.current={pointer:event.pointerId,mode:'pan',startX:event.clientX,startY:event.clientY,left:canvas.scrollLeft,top:canvas.scrollTop};canvas.setPointerCapture(event.pointerId);
  };
  const finish=(event:ReactPointerEvent<HTMLDivElement>,cancel=false)=>{
    const drag=interaction.current;if(!drag)return;interaction.current=null;
    if(!cancel&&(drag.mode==='move'||drag.mode==='resize')&&live){
      const rect=live.rect;if(JSON.stringify(rect)!==JSON.stringify(drag.rect))commit(next=>{next.layout_overrides={...next.layout_overrides,[drag.id]:rect};});
    }
    if(!cancel&&drag.mode==='connect'){
      const target=document.elementFromPoint(event.clientX,event.clientY)?.closest<HTMLElement>('[data-editor-node]');
      const child=target?.dataset.editorNode?keyFor(target.dataset.editorNode):undefined;
      if(child)commit(next=>{connectEntry(next,child,drag.parent);});else setError('Soltá la conexión sobre el cuadro que depende del origen.');
    }
    setLive(null);setLine(null);if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const addArea=()=>{const id=`new-${crypto.randomUUID()}`;focusNew.current=id;commit(next=>{next.areas.push({layout_id:id,name:'Nueva área',color:'red',icon:'bi-people',manager:{title:'Responsable',name:'Por definir'},teams:[]});});setSelected(id);setCardId(undefined);};
  const addChild=()=>{
    if(!entry||entry.kind==='leader'){addArea();return;}
    const id=`new-${crypto.randomUUID()}`;
    focusNew.current=id;
    commit(next=>{const list=entry.kind==='area'?next.areas[entry.area]?.teams:teamList(next,entry.area,entry.path);list?.push({layout_id:id,title:'Nuevo equipo',members:[]});});setSelected(id);setCardId(undefined);
  };
  const remove=()=>{if(entry&&window.confirm('¿Quitar este cuadro y sus subramas del borrador? Podés deshacerlo antes de publicar.')){commit(next=>{removeEntry(next,entry.key);});setSelected('direction');setCardId(undefined);}};
  const editFields=(edit:(next:Organization,item:EditorEntry)=>void)=>{if(entry)commit(next=>{const target=editorEntries(next).find(item=>item.key===entry.key);if(target)edit(next,target);});};
  const field=(label:string,text:string,update:(text:string)=>void)=><label>{label}<input value={text} maxLength={150} onChange={event=>{update(event.target.value);}}/></label>;
  const area=entry&&entry.kind!=='leader'?value.areas[entry.area]:undefined;
  const team=entry?.kind==='team'?teamList(value,entry.area,entry.path.slice(0,-1))[entry.path.at(-1)??0]:undefined;
  const parentOptions=entry?.kind==='area'?entries.filter(item=>item.kind==='leader'):entry?.kind==='team'?entries.filter(item=>item.kind!=='leader'&&item.key!==entry.key):[];
  return <section className="org-visual-editor" onKeyDown={event=>{
    if(event.target instanceof HTMLElement&&event.target.closest('input,textarea,select,[role="combobox"]'))return;
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z'){event.preventDefault();if(event.shiftKey)redo();else undo();}
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='y'){event.preventDefault();redo();}
  }}>
    <header className="org-visual-heading"><div><span className="eyebrow">EDITOR VISUAL · {value.site_label.toLocaleUpperCase()}</span><h1>Editar estructura organizacional</h1><p>Seleccioná un cuadro, arrastralo y editá sus datos. Nada cambia para los empleados hasta publicar.</p></div><div><Button variant="outline" onClick={onForms} disabled={saving}>Edición con formularios</Button><Button variant="outline" onClick={()=>{if(!past.length||window.confirm('¿Salir sin publicar los cambios del borrador?'))onCancel();}} disabled={saving}>Salir sin publicar</Button><Button onClick={()=>{if(window.confirm(`¿Publicar esta nueva versión del organigrama de ${value.site_label}?`))onPublish();}} disabled={saving||checking||!!previewError}><Save size={16}/>{saving?'Publicando…':'Publicar cambios'}</Button></div></header>
    <div className="org-visual-toolbar" role="toolbar" aria-label="Herramientas del editor">
      <Button variant={tool==='select'?'default':'outline'} aria-label="Seleccionar y mover cuadros" aria-pressed={tool==='select'} onClick={()=>{setTool('select');setPendingParent(null);}}><MousePointer2 size={17}/></Button>
      <Button variant={tool==='pan'?'default':'outline'} aria-label="Mover el lienzo" aria-pressed={tool==='pan'} onClick={()=>{setTool('pan');setPendingParent(null);}}><Hand size={17}/></Button>
      <Button variant={tool==='connect'?'default':'outline'} aria-pressed={tool==='connect'} onClick={()=>{setTool(tool==='connect'?'select':'connect');setPendingParent(null);}}><ArrowDownRight size={17}/>Conectar cuadros</Button>
      <Button variant="outline" aria-label="Deshacer cambio" disabled={!past.length||saving} onClick={undo}><Undo2 size={17}/></Button>
      <Button variant="outline" aria-label="Rehacer cambio" disabled={!future.length||saving} onClick={redo}><Redo2 size={17}/></Button>
      <Button variant="outline" onClick={addArea} disabled={saving}><Plus size={16}/>Área</Button><Button variant="outline" onClick={addChild} disabled={saving||entry?.kind==='team'&&entry.path.length>=8}><Plus size={16}/>Equipo / subrama</Button>
      <Button variant="outline" aria-label="Alejar lienzo" onClick={()=>{changeZoom(zoom-.1);}}><ZoomOut size={17}/></Button><output aria-label="Zoom del editor">{Math.round(zoom*100)}%</output><Button variant="outline" aria-label="Acercar lienzo" onClick={()=>{changeZoom(zoom+.1);}}><ZoomIn size={17}/></Button>
      <Button variant="outline" onClick={()=>{if(viewport.current)changeZoom(Math.min((viewport.current.clientWidth-40)/scene.diagram.width,(viewport.current.clientHeight-40)/scene.diagram.height));}}>Ver todo</Button>
      <label className="org-visual-snap"><input type="checkbox" checked={snap} onChange={event=>{setSnap(event.target.checked);}}/>Ajustar a cuadrícula</label>
    </div>
    <p className="org-visual-hint" role="status">{tool==='connect'?(pendingParent?'Ahora elegí el cuadro que depende del origen.':'Elegí primero el responsable y después su dependiente, o arrastrá el punto inferior de un cuadro.'):'Arrastrar una caja cambia su ubicación, no su dependencia. El tirador de la esquina cambia su tamaño.'}</p>
    {(error||previewError||saveError)&&<p className="org-visual-error" role="alert">{error||previewError||saveError}</p>}
    <div className="org-visual-workspace">
      <aside className="org-visual-outline" aria-label="Cuadros del organigrama"><label><Search size={15}/><input type="search" aria-label="Buscar cuadros" value={query} onChange={event=>{setQuery(event.target.value);}} placeholder="Buscar cuadro…"/></label><div>{entries.filter(item=>normalizeDiagramText(item.label).includes(normalizeDiagramText(query))).map(item=><button key={item.key} type="button" aria-pressed={selected===item.key} style={{paddingLeft:10+Math.min(item.depth,5)*10}} onClick={()=>{choose(item,undefined,true);}}>{item.label||'Sin título'}</button>)}</div></aside>
      <div className={`org-visual-canvas org-scheme-viewport${tool==='pan'?' is-panning':''}`} ref={viewport} tabIndex={0} role="region" aria-label="Lienzo editable del organigrama" onPointerDown={event=>{if(event.target===event.currentTarget||event.target instanceof HTMLElement&&(event.target.classList.contains('org-visual-space')||event.target.classList.contains('org-visual-stage')))startPan(event);}} onPointerMove={event=>{
        const drag=interaction.current;if(!drag||drag.pointer!==event.pointerId)return;
        if(drag.mode==='pan'){event.currentTarget.scrollLeft=drag.left-(event.clientX-drag.startX);event.currentTarget.scrollTop=drag.top-(event.clientY-drag.startY);return;}
        if(drag.mode==='connect'){const rect=event.currentTarget.getBoundingClientRect();setLine({x:(event.clientX-rect.left+event.currentTarget.scrollLeft)/zoom,y:(event.clientY-rect.top+event.currentTarget.scrollTop)/zoom});return;}
        const dx=(event.clientX-drag.startX)/zoom,dy=(event.clientY-drag.startY)/zoom;
        const round=(number:number)=>snap?Math.round(number/10)*10:Math.round(number);
        const rect=drag.mode==='move'?{...drag.rect,x:Math.max(0,Math.min(100000,round(drag.rect.x+dx))),y:Math.max(0,Math.min(100000,round(drag.rect.y+dy)))}:{...drag.rect,width:Math.max(40,Math.min(10000,round(drag.rect.width+dx))),height:Math.max(32,Math.min(20000,round(drag.rect.height+dy)))};
        setLive({id:drag.id,rect});
      }} onPointerUp={event=>{finish(event);}} onPointerCancel={event=>{finish(event,true);}}>
        <div className="org-visual-space" style={{width:scene.diagram.width*zoom,height:scene.diagram.height*zoom}}><div className="org-visual-stage" style={{width:scene.diagram.width,height:scene.diagram.height,transform:`scale(${String(zoom)})`}}>
          <svg className="org-visual-lines" width={scene.diagram.width} height={scene.diagram.height} aria-hidden="true"><defs><marker id={marker} markerWidth="10" markerHeight="8" refX="10" refY="4" orient="auto"><path d="M 0 0 L 10 4 L 0 8 Z" fill="currentColor"/></marker></defs>{scene.diagram.edges.map(edge=><polyline key={edge.id} points={edge.points.map(pair=>pair.join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth={2} strokeDasharray={edge.dashed?'5 6':undefined} markerEnd={edge.arrow?`url(#${marker})`:undefined} className={edge.dashed?'functional':''}/>)}{line&&node&&<polyline points={`${String(node.x+node.width/2)},${String(node.y+node.height)} ${String(line.x)},${String(line.y)}`} fill="none" stroke="var(--primary)" strokeWidth={3}/>}</svg>
          {scene.diagram.nodes.map(card=>{const active=card.id===selectedId;return <div key={card.id} role="button" tabIndex={0} data-editor-node={card.id} aria-label={`Editar cuadro: ${card.title}`} aria-pressed={active} className={`org-visual-node${active?' selected':''}`} style={{left:card.x,top:card.y,width:card.width,height:card.height}} onPointerDown={event=>{begin(event,card,'move');}} onDoubleClick={()=>{inspector.current?.querySelector('input')?.focus();}} onKeyDown={event=>{
            if(event.target!==event.currentTarget)return;
            const key=keyFor(card.id),item=entries.find(item=>item.key===key);if(!item)return;
            if(event.key==='Enter'||event.key===' '){event.preventDefault();choose(item,card.id);inspector.current?.querySelector('input')?.focus();}
            const delta:Record<string,[number,number]>={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,-10],ArrowDown:[0,10]};const move=delta[event.key];if(move){event.preventDefault();choose(item,card.id);commit(next=>{next.layout_overrides={...next.layout_overrides,[card.id]:{...rectangle(card),x:Math.max(0,card.x+move[0]),y:Math.max(0,card.y+move[1])}};});}
          }}><div className="org-visual-node-text"><strong>{card.title}</strong>{card.members.map((name,index)=><span key={index}>{name}</span>)}</div>{active&&<><button type="button" className="org-visual-connect" aria-label="Arrastrar conexión desde este cuadro" style={{width:Math.max(18,12/zoom),height:Math.max(18,12/zoom)}} onPointerDown={event=>{event.stopPropagation();if(!entry)return;interaction.current={pointer:event.pointerId,mode:'connect',parent:entry.key};viewport.current?.setPointerCapture(event.pointerId);}}/><button type="button" className="org-visual-resize" aria-label="Redimensionar cuadro" style={{width:Math.max(18,12/zoom),height:Math.max(18,12/zoom)}} onPointerDown={event=>{begin(event,card,'resize');}}/></>}</div>;})}
        </div></div>
      </div>
      <aside ref={inspector} className="org-visual-inspector" aria-label="Propiedades del cuadro"><h2>Propiedades del cuadro</h2>{!entry?<p>Seleccioná una caja del esquema.</p>:<>
        <p className="org-visual-kind">{entry.kind==='leader'?'Cabecera':entry.kind==='area'?'Área y responsable':'Equipo / rama'}</p>
        {entry.kind==='leader'&&<>{field('Cargo',value.leadership[entry.leader]?.title??'',text=>{editFields((next,item)=>{if(item.kind==='leader'){const leader=next.leadership[item.leader];if(leader)leader.title=text;}});})}{field('Nombre',value.leadership[entry.leader]?.name??'',text=>{editFields((next,item)=>{if(item.kind==='leader'){const leader=next.leadership[item.leader];if(leader)leader.name=text;}});})}</>}
        {area&&entry.kind==='area'&&<>{field('Área',area.name,text=>{editFields((next,item)=>{if(item.kind==='area'){const target=next.areas[item.area];if(target)target.name=text;}});})}{field('Cargo del responsable',area.manager.title,text=>{editFields((next,item)=>{if(item.kind==='area'){const target=next.areas[item.area];if(target)target.manager.title=text;}});})}{field('Responsable',area.manager.name,text=>{editFields((next,item)=>{if(item.kind==='area'){const target=next.areas[item.area];if(target)target.manager.name=text;}});})}<label>Tipo de relación<SearchableSelect value={area.reporting_style??'jerarquica'} onChange={event=>{const style=event.target.value==='funcional'?'funcional':'jerarquica';editFields((next,item)=>{if(item.kind==='area'){const target=next.areas[item.area];if(target)target.reporting_style=style;}});}}><option value="jerarquica">Jerárquica</option><option value="funcional">Funcional (discontinua)</option></SearchableSelect></label><label>Vínculo adicional a Operaciones<SearchableSelect value={area.operations_link?.join('.')??''} onChange={event=>{const path=event.target.value;editFields((next,item)=>{if(item.kind==='area'){const target=next.areas[item.area];if(target){if(path)target.operations_link=path.split('.').map(Number);else delete target.operations_link;}}});}}><option value="">Ninguno</option>{branchOptions(area.teams).map(option=><option key={option.path.join('.')} value={option.path.join('.')}>{option.title}</option>)}</SearchableSelect></label></>}
        {team&&entry.kind==='team'&&<>{field('Equipo / rama',team.title,text=>{editFields((next,item)=>{if(item.kind==='team'){const target=teamList(next,item.area,item.path.slice(0,-1))[item.path.at(-1)??0];if(target)target.title=text;}});})}<label>Integrantes (uno por línea)<textarea value={team.members.join('\n')} rows={6} onChange={event=>{const text=event.target.value;editFields((next,item)=>{if(item.kind==='team'){const target=teamList(next,item.area,item.path.slice(0,-1))[item.path.at(-1)??0];if(target)target.members=text.split('\n');}});}}/></label></>}
        {entry.kind!=='leader'&&<label>Depende de<SearchableSelect value={entry.parent??''} onChange={event=>{const parent=event.target.value;commit(next=>{connectEntry(next,entry.key,parent);});}}>{parentOptions.map(option=><option key={option.key} value={option.key}>{option.label}</option>)}</SearchableSelect></label>}
        {node&&<fieldset><legend>Posición y tamaño</legend><div className="org-visual-dimensions">{(['x','y','width','height'] as const).map(key=><label key={key}>{{x:'X',y:'Y',width:'Ancho',height:'Alto'}[key]}<input type="number" value={node[key]} min={key==='x'||key==='y'?0:key==='width'?40:32} onChange={event=>{const number=Number(event.target.value);if(Number.isFinite(number))commit(next=>{next.layout_overrides={...next.layout_overrides,[node.id]:{...rectangle(node),[key]:number}};});}}/></label>)}</div></fieldset>}
        <Button variant="outline" onClick={addChild} disabled={entry.kind==='team'&&entry.path.length>=8}><Plus size={15}/>Agregar dependiente</Button><Button variant="outline" onClick={remove} disabled={entry.kind==='leader'}><Trash2 size={15}/>Quitar cuadro y subramas</Button>
      </>}</aside>
    </div>
    <footer className="org-visual-status"><span><Check size={14}/>{checking?'Validando vista previa…':previewError?'Revisá el borrador antes de publicar.':'Borrador local · Cambios sin publicar'}</span><span>Deshacer: Ctrl+Z · Rehacer: Ctrl+Mayús+Z · Doble clic: editar datos</span></footer>
    <p className="org-visual-safety">Sólo cambia este organigrama de {value.site_label}; no modifica fichas de empleados, supervisores, plazas ni permisos. Se conserva el historial y el PDF usará la distribución publicada.</p>
  </section>;
}
