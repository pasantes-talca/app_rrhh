(() => {
  const form = document.getElementById('org-editor-form');
  if (!form) return;
  const chart = JSON.parse(document.getElementById('org-editor-data').textContent);
  const areas = document.getElementById('org-editor-areas');
  const status = document.getElementById('org-editor-status');
  let serial = 0;
  function element(tag, className, text) {
    const el = document.createElement(tag);
    el.className = className;
    if (text) el.textContent = text;
    return el;
  }
  function field(parent, title, value, key, multiline = false) {
    const wrap = element('div', 'mb-3');
    const id = `org-field-${++serial}`;
    const label = element('label', 'form-label', title);
    label.htmlFor = id;
    const input = element(multiline ? 'textarea' : 'input', 'form-control');
    input.id = id;
    input.dataset.field = key;
    input.value = value || '';
    input.maxLength = multiline ? 45000 : 150;
    input.required = !multiline;
    if (multiline) { input.rows = 4; input.placeholder = 'Una persona por línea'; }
    wrap.append(label, input);
    parent.append(wrap);
  }
  function removeButton(container, label) {
    const button = element('button', 'btn btn-outline-danger btn-sm', label);
    button.type = 'button';
    button.addEventListener('click', () => {
      if (window.confirm('¿Quitar este bloque de la versión que estás editando? Los cambios se guardan al publicar.')) container.remove();
    });
    return button;
  }
  function addTeam(parent, title = '', members = []) {
    if (parent.children.length >= 40) { status.textContent = 'Cada área admite hasta 40 equipos.'; return; }
    const team = element('section', 'border rounded p-3 org-editor-team');
    field(team, 'Cargo o nombre del equipo', title, 'title');
    field(team, 'Integrantes (una persona por línea)', members.join('\n'), 'members', true);
    team.append(removeButton(team, 'Quitar equipo'));
    parent.append(team);
  }
  function addArea(area = {nombre:'', responsable:['',''], color:'red', equipos:[]}) {
    if (areas.children.length >= 40) { status.textContent = 'Se admiten hasta 40 áreas.'; return; }
    const card = element('section', 'card org-editor-area');
    card.dataset.color = area.color;
    card.dataset.icon = area.icono || 'bi-people';
    const heading = element('div', 'card-header d-flex flex-wrap align-items-center justify-content-between gap-2');
    heading.append(element('strong', '', 'Área'), removeButton(card, 'Quitar área'));
    const body = element('div', 'card-body');
    field(body, 'Nombre del área', area.nombre, 'area');
    field(body, 'Cargo del responsable', area.responsable[0], 'role');
    field(body, 'Nombre del responsable', area.responsable[1], 'person');
    const teams = element('div', 'd-grid gap-3 org-editor-teams');
    area.equipos.forEach(([title, members]) => addTeam(teams, title, members));
    const add = element('button', 'btn btn-outline-primary mt-3', 'Agregar equipo');
    add.type = 'button';
    add.addEventListener('click', () => addTeam(teams));
    body.append(teams, add);
    card.append(heading, body);
    areas.append(card);
  }
  chart.areas.forEach(addArea);
  document.getElementById('org-add-area').addEventListener('click', () => addArea());
  const value = (container, key) => container.querySelector(`[data-field="${key}"]`).value.trim();
  form.addEventListener('submit', event => {
    if (!areas.children.length) { event.preventDefault(); status.textContent = 'Agregá al menos un área.'; return; }
    if (!window.confirm('¿Publicar esta estructura para todos los usuarios?')) { event.preventDefault(); return; }
    const payload = {areas: []};
    for (const key of ['direccion', 'operaciones']) {
      payload[key] = {cargo: document.getElementById(`${key}-cargo`).value.trim(), nombre: document.getElementById(`${key}-nombre`).value.trim()};
    }
    for (const area of areas.children) {
      payload.areas.push({nombre: value(area, 'area'), responsable: [value(area, 'role'), value(area, 'person')], color: area.dataset.color, icono: area.dataset.icon,
        equipos: [...area.querySelector('.org-editor-teams').children].map(team => [value(team, 'title'), value(team, 'members').split(/\r?\n/).map(s => s.trim()).filter(Boolean)])});
    }
    document.getElementById('organigrama').value = JSON.stringify(payload);
  });
})();
