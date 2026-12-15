import type { ReactNode } from "react";
import type { HandbookBlock } from "../../lib/handbook";

function handbookInline(text:string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part,index) => part.startsWith("**") && part.endsWith("**")
    ? <strong key={index}>{part.slice(2,-2)}</strong> : part);
}

export function HandbookContent({blocks}:{blocks:HandbookBlock[]}) {
  return blocks.map((block,index) => {
    if (block.kind === "heading") {
      const Heading = block.level === 1 ? "h2" : block.level === 2 ? "h3" : "h4";
      return <Heading key={block.id} id={block.id} tabIndex={-1}>{block.text}</Heading>;
    }
    if (block.kind === "list") {
      const items = block.items.map((text,item) => <li key={item}>{handbookInline(text)}</li>);
      return block.start === null ? <ul key={index}>{items}</ul> : <ol key={index} start={block.start}>{items}</ol>;
    }
    return <p key={index}>{handbookInline(block.text)}</p>;
  });
}
