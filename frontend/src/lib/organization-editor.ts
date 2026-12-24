import type {Organization,OrganizationTeam} from '../api/rrhh';
import {organizationDiagram,type Diagram,type DiagramNode} from './organization-diagram';
import {moveBranch,preserveReportingLinks,teamList} from './organization-tree';

export type Rectangle=Pick<DiagramNode,'x'|'y'|'width'|'height'>;
export type EditorEntry={key:string;label:string;parent:string|null;depth:number;diagramId:string}&(
  {kind:'leader';leader:number}|{kind:'area';area:number}|{kind:'team';area:number;path:number[]}
);
export type EditorScene={diagram:Diagram;bindings:Record<string,string[]>;captions?:Record<string,{title:string;members:string[]}>};

export function editorDraft(value:Organization):Organization{
  const result=structuredClone(value);
  const visit=(teams:OrganizationTeam[])=>{for(const team of teams){team.layout_id??=`new-${crypto.randomUUID()}`;visit(team.children??[]);}};
  result.areas.forEach(area=>{area.layout_id??=`new-${crypto.randomUUID()}`;visit(area.teams);});
  // IDs del esquema generado sólo como compatibilidad con fixtures/servidores anteriores.
  return result;
}

export function editorEntries(value:Organization):EditorEntry[]{
  const entries:EditorEntry[]=value.leadership.map((person,index)=>({key:index===0?'direction':'operations',
    diagramId:index===0?'direction':'operations',label:person.title,parent:index===0?null:'direction',depth:index,kind:'leader',leader:index}));
  value.areas.forEach((area,ai)=>{
    const key=area.layout_id??`area-${String(ai)}`;
    entries.push({key,label:area.name,parent:area.reports_to==='direccion'?'direction':'operations',depth:2,kind:'area',area:ai,diagramId:`area-${String(ai)}`});
    const visit=(teams:OrganizationTeam[],path:number[],parent:string)=>{teams.forEach((team,index)=>{
      const next=[...path,index],id=team.layout_id??`area-${String(ai)}-team-${next.join('-')}`;
      entries.push({key:id,label:team.title,parent,depth:2+next.length,kind:'team',area:ai,path:next,diagramId:`area-${String(ai)}-team-${next.join('-')}`});
      visit(team.children??[],next,id);
    });};
    visit(area.teams,[],key);
  });
  return entries;
}

export function initialScene(value:Organization):EditorScene{
  const diagram=structuredClone(value.layout_diagram??organizationDiagram(value));
  const bindings=structuredClone(value.layout_bindings??{});
  for(const entry of editorEntries(value)){
    if(!bindings[entry.key]){
      const node=diagram.nodes.find(item=>item.id===entry.diagramId);
      if(node)bindings[entry.key]=[node.id];
    }
  }
  return {diagram,bindings,captions:Object.fromEntries(editorEntries(value).map(entry=>[entry.key,caption(value,entry)]))};
}

function caption(value:Organization,entry:EditorEntry):{title:string;members:string[]}{
  if(entry.kind==='leader'){const person=value.leadership[entry.leader];return {title:person?.title??'',members:[person?.name??'']};}
  const area=value.areas[entry.area];
  if(entry.kind==='area')return {title:`${area?.name??''} · ${area?.manager.title??''}`,members:[area?.manager.name??'']};
  const team=teamList(value,entry.area,entry.path.slice(0,-1))[entry.path.at(-1)??0];
  return {title:team?.title??'',members:team?.members??[]};
}

export function simpleConnector(source:DiagramNode,target:DiagramNode):[number,number][]{
  const x=source.x+source.width/2,y=source.y+source.height;
  const tx=target.x+target.width/2,ty=target.y;
  const bus=ty>y?(y+ty)/2:y+30;
  return [[x,y],[x,bus],[tx,bus],[tx,ty]];
}

/** Vista instantánea local; el backend recalcula las líneas evitando los cuadros. */
export function editorScene(value:Organization,base:EditorScene,live?:{id:string;rect:Rectangle}|null):EditorScene{
  const scene=structuredClone(base),entries=editorEntries(value),keys=new Set(entries.map(entry=>entry.key));
  const removed=new Set(Object.entries(scene.bindings).filter(([key])=>!keys.has(key)).flatMap(([,cards])=>cards));
  scene.diagram.nodes=scene.diagram.nodes.filter(node=>!removed.has(node.id));
  const nodes=new Map(scene.diagram.nodes.map(node=>[node.id,node]));
  const changed=new Set<string>();
  for(const entry of entries){
    let cards=(scene.bindings[entry.key]??[]).map(id=>nodes.get(id)).filter((node):node is DiagramNode=>!!node);
    const text=caption(value,entry);
    if(cards.length===0){
      const node={id:`layout-node-${entry.key}`,...text,x:Math.max(0,...scene.diagram.nodes.map(item=>item.x+item.width))+80,y:380,width:260,height:Math.max(110,80+text.members.length*30)};
      scene.bindings[entry.key]=[node.id];scene.diagram.nodes.push(node);nodes.set(node.id,node);cards=[node];
      const parent=nodes.get(scene.bindings[entry.parent??'']?.[0]??'');
      if(parent){node.y=parent.y+parent.height+100;scene.diagram.edges.push({id:`new-link-${entry.key}`,source:parent.id,target:node.id,points:simpleConnector(parent,node),arrow:true,dashed:false});}
    }
    cards.forEach((node,index)=>{
      if(JSON.stringify(text)===JSON.stringify(base.captions?.[entry.key])){/* Conservar los rótulos originales del Draw.io. */}
      else if(cards.length===1){node.title=text.title;node.members=[...text.members];}
      else if(text.title.includes(' · ')){
        if(index===0){const [title,...name]=text.title.split(' · ');node.title=title??'';node.members=[name.join(' · ')];}
        else node.members=[...text.members];
      }else{node.title=text.title;node.members=text.members.slice(index,index===cards.length-1?undefined:index+1);}
      const rect=live?.id===node.id?live.rect:value.layout_overrides?.[node.id];
      if(rect&&(['x','y','width','height'] as const).some(field=>rect[field]!==node[field])){Object.assign(node,rect);changed.add(node.id);}
    });
  }
  scene.diagram.edges=scene.diagram.edges.filter(edge=>!removed.has(edge.source??'')&&!removed.has(edge.target??''));
  for(const edge of scene.diagram.edges){if(!changed.has(edge.source??'')&&!changed.has(edge.target??''))continue;const source=nodes.get(edge.source??''),target=nodes.get(edge.target??'');if(source&&target)edge.points=simpleConnector(source,target);}
  scene.diagram.width=Math.max(scene.diagram.width,...scene.diagram.nodes.map(node=>node.x+node.width+80));
  scene.diagram.height=Math.max(scene.diagram.height,...scene.diagram.nodes.map(node=>node.y+node.height+80));
  return scene;
}

export function connectEntry(value:Organization,childKey:string,parentKey:string){
  if(childKey===parentKey)throw new Error('Un cuadro no puede depender de sí mismo.');
  const entries=editorEntries(value),child=entries.find(e=>e.key===childKey),parent=entries.find(e=>e.key===parentKey);
  if(!child||!parent)throw new Error('Elegí dos cuadros del organigrama.');
  if(child.kind==='leader')throw new Error('La Dirección y Operaciones se mantienen como cabecera del organigrama.');
  if(child.parent===parentKey)return;
  preserveReportingLinks(value,next=>{
    if(child.kind==='area'){
      if(parent.kind!=='leader')throw new Error('Un área debe depender de Dirección u Operaciones. Para anidar equipos, agregá una rama.');
      const area=next.areas[child.area];if(area)area.reports_to=parent.key==='direction'?'direccion':'operaciones';
    }else{
      if(parent.kind==='leader')throw new Error('Elegí un área o equipo como responsable de esta rama.');
      moveBranch(next,child.area,child.path,`${String(parent.area)}:${parent.kind==='team'?parent.path.join('.'):''}`);
    }
  });
}

export function removeEntry(value:Organization,key:string){
  const entry=editorEntries(value).find(e=>e.key===key);
  if(!entry||entry.kind==='leader')throw new Error('No se pueden quitar los cuadros de Dirección u Operaciones.');
  if(entry.kind==='area'&&value.areas.length<=1)throw new Error('Debe quedar al menos un área.');
  preserveReportingLinks(value,next=>{if(entry.kind==='area')next.areas.splice(entry.area,1);else teamList(next,entry.area,entry.path.slice(0,-1)).splice(entry.path.at(-1)??0,1);});
}
