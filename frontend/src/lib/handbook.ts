export type HandbookBlock =
  | {kind:"heading";level:number;text:string;id:string}
  | {kind:"paragraph";text:string}
  | {kind:"list";start:number | null;items:string[]};

/** Subconjunto del documento original: sin HTML, ejecución ni dependencias externas. */
export function handbookBlocks(content:string): HandbookBlock[] {
  return content.replace(/\r\n?/g,"\n").split(/\n[\t ]*\n/).filter(part => part.trim()).map((part,index) => {
    const heading = /^(#{1,3}) (.+)$/.exec(part);
    if (heading) return {kind:"heading",level:heading[1]?.length ?? 1,text:heading[2] ?? "",id:`manual-section-${String(index)}`};
    const lines = part.split("\n");
    if (lines.every(line => /^- /.test(line))) return {kind:"list",start:null,items:lines.map(line => line.slice(2))};
    const numbered = /^(\d+)\. (.+)$/s.exec(part);
    if (numbered) return {kind:"list",start:Number(numbered[1]),items:[numbered[2] ?? ""]};
    return {kind:"paragraph",text:part};
  });
}
