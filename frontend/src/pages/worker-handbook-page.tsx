import { useQuery } from "@tanstack/react-query";
import { BookOpen, List, RefreshCw } from "lucide-react";
import { useMemo, useRef } from "react";
import { getWorkerHandbook } from "../api/handbook";
import { Button } from "../components/ui/button";
import { handbookBlocks } from "../lib/handbook";
import { HandbookContent } from "../components/common/handbook-content";

export function WorkerHandbookPage() {
  const query = useQuery({queryKey:["worker-handbook"],queryFn:getWorkerHandbook});
  const reader = useRef<HTMLDivElement>(null);
  const blocks = useMemo(() => handbookBlocks(query.data?.content ?? ""),[query.data?.content]);
  const chapters = blocks.filter(block => block.kind === "heading" && block.level === 1);
  return <section className="worker-handbook-module space-y-6">
    <header className="page-heading"><span className="eyebrow">INFORMACIÓN PARA EL PERSONAL</span><h1>Manual del trabajador</h1><p className="mt-2">Consultá el documento completo y sus normas de convivencia y trabajo.</p></header>
    {query.isPending ? <p role="status">Cargando manual del trabajador…</p> : query.isError ? <div role="alert"><p>{query.error.message}</p><Button variant="outline" onClick={() => { void query.refetch(); }} className="mt-3"><RefreshCw size={16}/>Reintentar</Button></div> : <div className="worker-handbook-layout">
      <aside className="worker-handbook-index rounded-2xl border bg-white"><header><List size={18}/><h2>Contenido</h2><span>{chapters.length} capítulos</span></header><nav aria-label="Contenido del manual">{chapters.map(chapter => chapter.kind === "heading" && <a key={chapter.id} href={`#${chapter.id}`} onClick={event => {
        const target = document.getElementById(chapter.id);
        if (target && reader.current) {
          event.preventDefault();
          reader.current.scrollTop = target.offsetTop - 20;
          target.focus({preventScroll:true});
        }
      }}>{chapter.text}</a>)}</nav></aside>
      <article className="worker-handbook-document rounded-2xl border bg-white" aria-label="Manual completo del trabajador"><header><span className="worker-handbook-icon"><BookOpen size={22}/></span><div><h2>Manual completo</h2><p>Documento de consulta · Texto original</p></div></header><div ref={reader} className="worker-handbook-reader" tabIndex={0} role="region" aria-label="Lectura del manual"><HandbookContent blocks={blocks}/></div></article>
    </div>}
  </section>;
}
