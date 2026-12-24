import { Eye, HeartHandshake, History, Leaf, Shuffle } from 'lucide-react';
import './values-page.css';

const values = [
  {
    id: 'historia',
    title: 'Respeto',
    subtitle: 'por nuestra historia',
    icon: History,
    introduction: 'Frente a un cambio,',
    action: 'valorar los logros alcanzados',
    description: 'y el esfuerzo de quienes construyeron la organización, integrando esa experiencia a las nuevas propuestas.',
  },
  {
    id: 'recursos',
    title: 'Cuidado',
    subtitle: 'de los recursos',
    icon: Leaf,
    action: 'Utilizar correctamente las herramientas,',
    description: 'vehículos, equipos e instalaciones de la empresa, informando cualquier desperfecto de manera inmediata.',
  },
  {
    id: 'transparencia',
    title: 'Transparencia',
    icon: Eye,
    action: 'Actuar de manera coherente',
    description: 'con lo que decimos. Lo que comunicamos es lo que hacemos.',
  },
  {
    id: 'personas',
    title: 'Orientación',
    subtitle: 'a las personas',
    icon: HeartHandshake,
    action: 'Acompañar a los colaboradores',
    description: 'que están teniendo dificultades, escuchándolos y acordando acciones concretas para mejorar su desempeño.',
  },
  {
    id: 'flexibilidad',
    title: 'Flexibilidad',
    icon: Shuffle,
    action: 'Reorganizar rápidamente las tareas del equipo',
    description: 'ante una situación imprevista, asegurando la continuidad de la operación.',
  },
] as const;

export function ValuesPage() {
  return <section className="values-module">
    <header className="values-heading">
      <div>
        <span className="eyebrow">NUESTRA CULTURA</span>
        <h1>Valores</h1>
        <p>Lo que nos guía, todos los días, en nuestra forma de trabajar.</p>
      </div>
      <span className="values-manifesto"><HeartHandshake size={20} aria-hidden="true"/> Manifiesto Talca</span>
    </header>
    <div className="values-grid">
      {values.map(({ id, title, icon: Icon, action, description, ...value }, index) => <article
        key={id}
        className={`value-card value-card--${id}`}
        aria-labelledby={`value-${id}`}
      >
        <div className="value-card-top" aria-hidden="true">
          <span className="value-number">0{index + 1}</span>
          <Icon size={24} strokeWidth={1.6}/>
        </div>
        <h2 id={`value-${id}`} className="value-paper">
          <span>{title}</span>{' '}
          {'subtitle' in value && <small>{value.subtitle}</small>}
        </h2>
        <p className="value-message">
          {'introduction' in value && <span className="value-introduction">{value.introduction} </span>}
          <strong>{action}</strong>{' '}
          <span className="value-description">{description}</span>
        </p>
        <footer className="value-card-footer"><span>Nuestros valores</span><span>Talca</span></footer>
      </article>)}
    </div>
    <p className="values-closing">Nuestra historia nos une. Nuestros valores nos mueven.</p>
  </section>;
}
