import type { ReactNode } from "react";

export function EmptyState({icon,title,description}: {icon: ReactNode; title: string; description: string}) {
  return <div className="module-empty">{icon}<strong>{title}</strong><p>{description}</p></div>;
}
