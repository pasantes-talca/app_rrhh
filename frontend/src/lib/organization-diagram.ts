import type { Organization, OrganizationTeam } from '../api/rrhh';

export type Diagram = NonNullable<Organization['diagram']>;
export type DiagramNode = Diagram['nodes'][number];

type Branch = {node: DiagramNode; children: Branch[]; width: number};
const CARD_WIDTH = 260;
const SIBLING_GAP = 44;
const LEVEL_GAP = 80;
const AREA_GAP = 88;
const MARGIN = 64;

// Conservative word wrapping for the 14px diagram text. Counting characters
// alone underestimates wrapped titles, so the rendered card can hide its arrow.
function textLines(text: string): number {
  const available = CARD_WIDTH - 32;
  let lines = 1;
  let used = 0;
  for (const word of text.split(/\s+/)) {
    const width = Array.from(word).reduce((sum, letter) => sum + (
      /[MWmw@%]/.test(letter) ? 15 : /[ilI.,:;!'|]/.test(letter) ? 5 : /[A-ZÁÉÍÓÚÜÑ0-9]/.test(letter) ? 11 : 9
    ), 0);
    if (used && used + 5 + width > available) { lines++; used = 0; }
    const total = used + (used ? 5 : 0) + width;
    lines += Math.max(0, Math.ceil(total / available) - 1);
    used = total ? ((total - 1) % available) + 1 : 0;
  }
  return lines;
}

/** Published revisions use their actual branches, never an outdated source image. */
export function organizationDiagram(data: Organization): Diagram {
  if (data.layout_diagram) return data.layout_diagram;
  if (data.diagram) return data.diagram;
  const nodes: Diagram['nodes'] = [];
  const edges: Diagram['edges'] = [];
  const addNode = (id: string, title: string, members: string[]): DiagramNode => {
    const height = Math.max(96, 36 + textLines(title) * 20 + members.reduce((sum, name) => sum + textLines(name) * 20 + 4, 0));
    const node = {id, title, members: [...members], x: 0, y: 0, width: CARD_WIDTH, height};
    nodes.push(node);
    return node;
  };
  const edge = (source: DiagramNode, target: DiagramNode, dashed = false, bus?: number) => {
    const start: [number, number] = [source.x + source.width / 2, source.y + source.height];
    const end: [number, number] = [target.x + target.width / 2, target.y];
    const level = bus ?? (start[1] + end[1]) / 2;
    edges.push({id: `${source.id}:${target.id}`, source: source.id, target: target.id,
      points: [start, [start[0], level], [end[0], level], end], dashed, arrow: !dashed});
  };
  const direction = addNode('direction', data.leadership[0]?.title ?? 'Dirección', [data.leadership[0]?.name ?? '']);
  const operations = addNode('operations', data.leadership[1]?.title ?? 'Operaciones', [data.leadership[1]?.name ?? '']);
  const branch = (node: DiagramNode, children: Branch[]): Branch => ({node, children,
    width: Math.max(CARD_WIDTH, children.reduce((sum, child) => sum + child.width, 0) + Math.max(0, children.length - 1) * SIBLING_GAP)});
  const teams = (items: OrganizationTeam[], prefix: string): Branch[] => items.map((team, index) => {
    const id = `${prefix}-${String(index)}`;
    return branch(addNode(id, team.title, team.members), teams(team.children ?? [], id));
  });
  const areas = data.areas.map((area, index) => {
    const id = `area-${String(index)}`;
    return branch(addNode(id, `${area.name} · ${area.manager.title}`, [area.manager.name]), teams(area.teams, `${id}-team`));
  });

  // Keep the reference's area order. Reserve a leadership corridor between
  // areas so a direct Dirección dependency never runs through Operaciones.
  const contentWidth = areas.reduce((sum, area) => sum + area.width, 0) + Math.max(0, areas.length - 1) * AREA_GAP;
  let split = 0;
  let splitDistance = Infinity;
  let boundary = 0;
  for (let i = 0; i <= areas.length; i++) {
    const distance = Math.abs(boundary - contentWidth / 2);
    if (distance < splitDistance) { split = i; splitDistance = distance; }
    const area = areas[i];
    if (area) boundary += area.width + (i < areas.length - 1 ? AREA_GAP : 0);
  }
  const corridor = CARD_WIDTH + 64;
  let left = MARGIN;
  areas.forEach((area, index) => {
    if (index === split) left += corridor;
    area.node.x = left + (area.width - CARD_WIDTH) / 2;
    left += area.width + AREA_GAP;
  });
  const corridorLeft = MARGIN + areas.slice(0, split).reduce((sum, area) => sum + area.width, 0)
    + Math.min(split, Math.max(0, areas.length - 1)) * AREA_GAP;
  const width = Math.max(900, MARGIN * 2 + contentWidth + corridor);
  direction.x = operations.x = areas.length ? corridorLeft + 32 : (width - CARD_WIDTH) / 2;
  direction.y = 32;
  operations.y = direction.y + direction.height + LEVEL_GAP;
  edge(direction, operations);
  const top = operations.y + operations.height + 112;
  areas.forEach((tree, index) => {
    const area = data.areas[index];
    if (!area) return;
    const heights: number[] = [];
    const measure = (current: Branch, depth: number) => {
      heights[depth] = Math.max(heights[depth] ?? 0, current.node.height);
      current.children.forEach(child => { measure(child, depth + 1); });
    };
    measure(tree, 0);
    const rows = [top];
    heights.forEach((height, depth) => { rows[depth + 1] = (rows[depth] ?? top) + height + LEVEL_GAP; });
    const areaLeft = tree.node.x - (tree.width - CARD_WIDTH) / 2;
    const place = (current: Branch, x: number, depth: number) => {
      current.node.x = x + (current.width - CARD_WIDTH) / 2;
      current.node.y = rows[depth] ?? top;
      const childWidth = current.children.reduce((sum, child) => sum + child.width, 0) + Math.max(0, current.children.length - 1) * SIBLING_GAP;
      let childLeft = x + (current.width - childWidth) / 2;
      for (const child of current.children) {
        place(child, childLeft, depth + 1);
        // Siblings share a horizontal bus, with a separate vertical arrow into
        // each box. A sibling is never drawn as the next sibling's supervisor.
        edge(current.node, child.node, false, child.node.y - LEVEL_GAP / 2);
        childLeft += child.width + SIBLING_GAP;
      }
    };
    place(tree, areaLeft, 0);
    const direct = area.reports_to === 'direccion';
    const source = direct ? direction : operations;
    const functional = area.reporting_style === 'funcional';
    edge(source, tree.node, functional, source.y + source.height + (functional ? 28 : 52));
    if (area.operations_link?.length) {
      const targetId = `area-${String(index)}-team-${area.operations_link.join('-')}`;
      const target = nodes.find(node => node.id === targetId);
      if (target) {
        const start: [number, number] = [operations.x + CARD_WIDTH / 2, operations.y + operations.height];
        const end: [number, number] = [target.x + target.width / 2, target.y];
        const rail = areaLeft - 28;
        edges.push({id: `operations:${target.id}:additional`, source: operations.id, target: target.id, dashed: false, arrow: true,
          points: [start, [start[0], top - 88], [rail, top - 88], [rail, end[1] - 20], [end[0], end[1] - 20], end]});
      }
    }
  });
  return {source: 'Versión actual del organigrama', sha256: '', width,
    height: Math.max(650, ...nodes.map(node => node.y + node.height + 50)), focus_id: direction.id, nodes, edges};
}

export const normalizeDiagramText = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
