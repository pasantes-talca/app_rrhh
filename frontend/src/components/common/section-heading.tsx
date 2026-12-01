import type { ReactNode } from "react";

export function SectionHeading({eyebrow,title,description,actions}: {eyebrow: string; title: string; description: string; actions?: ReactNode}) {
  return <header className="module-heading flex flex-wrap items-start justify-between gap-4"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="mt-2 text-neutral-500">{description}</p></div>{actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}</header>;
}
