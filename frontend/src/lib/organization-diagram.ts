import type { Organization, OrganizationTeam } from '../api/rrhh';

export type Diagram = NonNullable<Organization['diagram']>;
export type DiagramNode = Diagram['nodes'][number];

/** Published revisions use their actual branches, never an outdated source image. */
export function organizationDiagram(data: Organization): Diagram {
  if (data.diagram) return data.diagram;
  const nodes: Diagram['nodes'] = [];
  const edges: Diagram['edges'] = [];
  const addNode = (id: string, title: string, members: string[], x: number, y: number, width = 240) => {
    const height = Math.max(92, 38 + Math.ceil(title.length / 25) * 20 + members.reduce((sum, name) => sum + Math.ceil(name.length / 25) * 20, 0));
    const node = {id, title, members, x, y, width, height};
    nodes.push(node);
    return node;
  };
  const edge = (source: DiagramNode, target: DiagramNode, dashed = false, bus?: number) => {
    const start: [number, number] = [source.x + source.width / 2, source.y + source.height];
    const end: [number, number] = [target.x + target.width / 2, target.y];
    const level = bus ?? (start[1] + end[1]) / 2;
    edges.push({id: `${source.id}:${target.id}:${String(edges.length)}`, source: source.id, target: target.id,
      points: [start, [start[0], level], [end[0], level], end], dashed, arrow: !dashed});
  };
  const depths = (teams: OrganizationTeam[], level = 0): number => Math.max(level, ...teams.map(team => depths(team.children ?? [], level + 1)));
  const columns = data.areas.map(area => 300 + depths(area.teams) * 32);
  const width = Math.max(900, columns.reduce((sum, value) => sum + value, 100));
  const direction = addNode('direction', data.leadership[0]?.title ?? 'Dirección', [data.leadership[0]?.name ?? ''], width / 2 - 120, 30);
  const operations = addNode('operations', data.leadership[1]?.title ?? 'Operaciones', [data.leadership[1]?.name ?? ''], width / 2 - 120, direction.y + direction.height + 75);
  edge(direction, operations);
  const top = operations.y + operations.height + 100;
  let left = 50;
  data.areas.forEach((area, ai) => {
    const manager = addNode(`area-${String(ai)}`, `${area.name} · ${area.manager.title}`, [area.manager.name], left, top);
    edge(area.reports_to === 'direccion' ? direction : operations, manager, area.reporting_style === 'funcional',
      area.reports_to === 'direccion' ? direction.y + direction.height + 30 : top - 45);
    let y = manager.y + manager.height + 45;
    const branches = (teams: OrganizationTeam[], parent: DiagramNode, depth: number, prefix: number[]) => {
      teams.forEach((team, ti) => {
        const path = [...prefix, ti];
        const current = addNode(`area-${String(ai)}-team-${path.join('-')}`, team.title, team.members, left + depth * 32, y);
        y += current.height + 35;
        // Side rails keep sibling links outside the intervening boxes.
        const rail = left + (depth - 1) * 32 - 12;
        edges.push({id: `${parent.id}:${current.id}`, source: parent.id, target: current.id, dashed: false, arrow: true,
          points: [[parent.x, parent.y + parent.height / 2], [rail, parent.y + parent.height / 2], [rail, current.y - 16], [current.x + current.width / 2, current.y - 16], [current.x + current.width / 2, current.y]]});
        if (area.operations_link?.join('.') === path.join('.')) edge(operations, current, true, top - 65);
        branches(team.children ?? [], current, depth + 1, path);
      });
    };
    branches(area.teams, manager, 1, []);
    left += columns[ai] ?? 300;
  });
  return {source: 'Versión actual del organigrama', sha256: '', width,
    height: Math.max(650, ...nodes.map(node => node.y + node.height + 50)), focus_id: direction.id, nodes, edges};
}

export const normalizeDiagramText = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
