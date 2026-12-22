import { Check, Search, X } from 'lucide-react';
import { forwardRef, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type SelectHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { matchesOptionSearch } from '../../lib/option-search';
import './searchable-select.css';

type Option = { index: number; value: string; label: string; group: string; disabled: boolean };
type Popup = { options: Option[]; selectedIndex: number; label: string; position: CSSProperties };

function optionsOf(select: HTMLSelectElement): Option[] {
  return Array.from(select.options, (option, index) => {
    const group = option.parentElement instanceof HTMLOptGroupElement ? option.parentElement : null;
    return { index, value: option.value, label: option.label, group: group?.label ?? '',
      disabled: option.disabled || Boolean(group?.disabled) };
  });
}

function labelOf(select: HTMLSelectElement) {
  const explicit = select.getAttribute('aria-label');
  if (explicit) return explicit;
  const labelledBy = select.getAttribute('aria-labelledby');
  if (labelledBy) return labelledBy.split(/\s+/).map(id => document.getElementById(id)?.textContent ?? '').join(' ').trim();
  const label = select.labels[0]?.cloneNode(true);
  if (label instanceof HTMLElement) {
    label.querySelectorAll('select,input,button,svg,textarea').forEach(child => { child.remove(); });
    return label.textContent.trim() || 'la lista';
  }
  return select.name || 'la lista';
}

function positionOf(select: HTMLSelectElement): CSSProperties {
  const rect = select.getBoundingClientRect();
  const viewport = window.visualViewport;
  const viewHeight = viewport?.height ?? window.innerHeight;
  const viewTop = viewport?.offsetTop ?? 0;
  const viewWidth = viewport?.width ?? document.documentElement.clientWidth;
  const width = Math.max(0, Math.min(Math.max(rect.width, 280), viewWidth - 16));
  const below = Math.max(0, viewTop + viewHeight - rect.bottom - 12);
  const above = Math.max(0, rect.top - viewTop - 12);
  const down = below >= Math.min(300, above);
  const height = Math.min(360, Math.max(128, down ? below : above), Math.max(128, viewHeight - 16));
  return { position: 'fixed', width, maxHeight: height,
    left: Math.max(8, Math.min(rect.left, viewWidth - width - 8)),
    top: Math.max(viewTop + 8, Math.min(down ? rect.bottom + 4 : rect.top - height - 4, viewTop + viewHeight - height - 8)) };
}

/** Native select semantics and form submission, enhanced with a searchable popup.
 * Keeping the real select also preserves required/disabled, FormData and existing
 * change handlers: free text never becomes a submitted option value.
 */
export const SearchableSelect = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function SearchableSelect(
  { children, className, onPointerDown, onMouseDown, onClick, onKeyDown, ...props }, forwardedRef,
) {
  const native = useRef<HTMLSelectElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const generatedId = useId();
  const listId = `${generatedId}-options`;
  const [popup, setPopup] = useState<Popup | null>(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const filtered = useMemo(() => popup?.options.filter(option => matchesOptionSearch(option.label, query)) ?? [], [popup, query]);
  const enabled = filtered.filter(option => !option.disabled);
  const active = enabled.find(option => option.index === activeIndex) ?? enabled[0];
  const activeId = active ? `${listId}-${String(active.index)}` : undefined;
  const open = popup !== null;

  useImperativeHandle(forwardedRef, () => {
    if (!native.current) throw new Error('El selector no está disponible.');
    return native.current;
  }, []);

  const close = (restoreFocus = false) => {
    setPopup(null);
    if (restoreFocus) native.current?.focus({ preventScroll: true });
  };
  const show = (initialQuery = '') => {
    const select = native.current;
    if (!select || select.matches(':disabled') || props.multiple || (props.size ?? 0) > 1) return;
    setQuery(initialQuery);
    setActiveIndex(select.selectedIndex);
    setPopup({ options: optionsOf(select), selectedIndex: select.selectedIndex, label: labelOf(select), position: positionOf(select) });
  };
  const choose = (option: Option) => {
    const select = native.current;
    // Check the live option again: a permission/loading update may disable it
    // while the popup is open. Never restore a removed or stale option.
    const current = select?.options.item(option.index);
    if (!select || select.matches(':disabled') || option.disabled || !current || current.value !== option.value || current.disabled ||
      (current.parentElement instanceof HTMLOptGroupElement && current.parentElement.disabled)) return;
    select.selectedIndex = option.index;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    close(true);
  };
  const navigate = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); }
    else if (event.key === 'Tab') close(true);
    else if (event.key === 'Enter') { event.preventDefault(); if (active) choose(active); }
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const index = enabled.findIndex(option => option.index === active?.index);
      const next = enabled[(index + (event.key === 'ArrowDown' ? 1 : -1) + enabled.length) % enabled.length];
      if (next) setActiveIndex(next.index);
    }
  };

  useLayoutEffect(() => { if (open) search.current?.focus({ preventScroll: true }); }, [open]);
  useEffect(() => {
    if (!open || !activeId) return;
    const option = document.getElementById(activeId);
    if (option && typeof option.scrollIntoView === 'function') option.scrollIntoView({ block: 'nearest' });
  }, [open, activeId]);
  useEffect(() => {
    if (!open) return;
    const select = native.current;
    if (!select) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !menu.current?.contains(event.target) && event.target !== select) setPopup(null);
    };
    const reposition = () => { setPopup(previous => previous ? { ...previous, position: positionOf(select) } : null); };
    const observer = new MutationObserver(() => {
      if (select.matches(':disabled')) { setPopup(null); return; }
      setPopup(previous => previous ? { ...previous, options: optionsOf(select), selectedIndex: select.selectedIndex } : null);
    });
    observer.observe(select, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled', 'value', 'label'] });
    const fieldset = select.closest('fieldset');
    if (fieldset) observer.observe(fieldset, { attributes: true, attributeFilter: ['disabled'] });
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    window.visualViewport?.addEventListener('resize', reposition);
    return () => {
      observer.disconnect();
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
      window.visualViewport?.removeEventListener('resize', reposition);
    };
  }, [open]);

  return <>
    <select {...props} ref={native} className={className} aria-expanded={open} aria-controls={open ? listId : undefined}
      aria-hidden={open ? true : props['aria-hidden']}
      onPointerDown={event => { onPointerDown?.(event); if (!event.defaultPrevented && event.button === 0 && !props.multiple && (props.size ?? 0) <= 1) { event.preventDefault(); show(); } }}
      onMouseDown={event => { onMouseDown?.(event); if (!props.multiple && (props.size ?? 0) <= 1) event.preventDefault(); }}
      onClick={event => { onClick?.(event); if (!event.defaultPrevented && !props.multiple && (props.size ?? 0) <= 1) { event.preventDefault(); show(); } }}
      onKeyDown={event => {
        onKeyDown?.(event);
        if (event.defaultPrevented || props.multiple || (props.size ?? 0) > 1 || event.ctrlKey || event.metaKey) return;
        if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) { event.preventDefault(); show(); }
        else if (event.key.length === 1 && !event.altKey) { event.preventDefault(); show(event.key); }
      }}>{children}</select>
    {popup && createPortal(<div ref={menu} className="searchable-select-popup" style={popup.position}>
      <div className="searchable-select-search"><Search size={17} aria-hidden="true"/>
        <input ref={search} role="combobox" type="text" aria-label={`Buscar opciones de ${popup.label}`} aria-expanded="true" aria-autocomplete="list"
          aria-controls={listId} aria-activedescendant={activeId}
          autoComplete="off" autoCorrect="off" spellCheck={false} placeholder="Escribí para buscar…" value={query}
          onChange={event => { setQuery(event.target.value); setActiveIndex(-1); }} onKeyDown={navigate}/>
        <button type="button" className="searchable-select-close" aria-label="Cerrar lista" onClick={() => { close(true); }}><X size={17}/></button>
      </div>
      <div id={listId} role="listbox" aria-label={popup.label} className="searchable-select-options">
        {filtered.map(option => <button type="button" role="option" key={option.index} id={`${listId}-${String(option.index)}`}
          tabIndex={-1} aria-selected={option.index === popup.selectedIndex} aria-disabled={option.disabled}
          className={`searchable-select-option${active?.index === option.index ? ' is-active' : ''}`}
          onPointerDown={event => { event.preventDefault(); }} onMouseEnter={() => { if (!option.disabled) setActiveIndex(option.index); }}
          onClick={() => { choose(option); }}>
          <span>{option.group && <small>{option.group}</small>}{option.label}</span>
          {option.index === popup.selectedIndex && <Check size={16} aria-hidden="true"/>}
        </button>)}
        {!filtered.length && <p className="searchable-select-empty">No hay opciones que coincidan.</p>}
      </div>
      <div role="status" className="searchable-select-status">{filtered.length} {filtered.length === 1 ? 'opción' : 'opciones'} · Elegí una opción de la lista.</div>
    </div>, document.body)}
  </>;
});
