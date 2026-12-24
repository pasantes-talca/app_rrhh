import type { NewsOccasion, NewsTemplate } from '../../lib/news-design';

/** Editable HTML remains the content; these native vectors are only decoration. */
export function PosterDecoration({ template, occasion }: { template: NewsTemplate; occasion: NewsOccasion }) {
  return <svg className="news-poster-art" viewBox="0 0 360 640" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    {template === 'nacimiento' && <>
      <g fill="#b7dfe9" stroke="#729bbb" strokeWidth="2" strokeDasharray="3 2"><path d="M282 50c-20-25-50-4-43 15-35 4-31 38-6 43 11 26 41 17 46 3 26 17 48 0 43-18 27-14 10-46-9-42-5-25-27-24-31-1Z"/></g>
      <g fill="#294056"><circle cx="268" cy="77" r="2.5"/><circle cx="292" cy="77" r="2.5"/><path d="M277 83q4 5 8 0" stroke="#294056" strokeWidth="2" fill="none"/></g>
      <g fill="#b7dfe9" opacity=".9"><ellipse cx="38" cy="153" rx="42" ry="23"/><ellipse cx="10" cy="139" rx="33" ry="29"/><ellipse cx="47" cy="141" rx="20" ry="20"/></g>
      <g fill="#acd8e2" transform="translate(265 615)"><ellipse rx="11" ry="33" transform="rotate(-15) translate(0 -21)"/><ellipse rx="11" ry="33" transform="rotate(60) translate(0 -21)"/><ellipse rx="11" ry="33" transform="rotate(130) translate(0 -21)"/><ellipse rx="11" ry="33" transform="rotate(205) translate(0 -21)"/><ellipse rx="11" ry="33" transform="rotate(275) translate(0 -21)"/></g>
    </>}
    {template === 'cumpleanos' && <>
      <path d="M-15 20Q105 96 272-8" fill="none" stroke="#13245e" strokeWidth="2"/>
      <path d="m5 32 32 13-8 39-10-17-17 6Z" fill="#f7cd36"/><path d="m60 50 34 2-1 40-15-14-17 13Z" fill="#e72438"/>
      <path d="m119 48 32-9 10 38-19-10-12 18Z" fill="#80bd45"/><path d="m177 29 31-16 20 34-21-5-9 20Z" fill="#f7cd36"/>
      <path d="M0 601q120-25 360 0v39H0Z" fill="#e72039"/>
      <g stroke="#fff" strokeWidth="3" strokeLinecap="round"><path d="m328 166 10-7m-9 21 13 2m-17 10 9 9"/></g>
    </>}
    {['evento', 'aniversario'].includes(template) && <>
      <path d="M-20 540Q160 656 380 551v100H-20Z" fill="#0753d2"/><path d="M-20 570Q170 650 380 565v90H-20Z" fill="#052eaa"/>
      <path d="M-20 604Q160 644 380 590v65H-20Z" fill="#061f78"/><path d="M-20 620Q160 650 380 609" fill="none" stroke="#2679e5" strokeWidth="6"/>
    </>}
    {template === 'valor' && <g fill="#e93227">
      <path d="m26 83 5 14 15-4-10 12 8 13-15-6-10 12 2-17-14-6 16-3Z"/><path d="m327 118 2 12 13 1-11 7 3 12-10-8-10 8 4-13-11-7 14 1Z"/>
      <path d="m319 69 11-13q6-2 5 4l-11 13q-7 4-5-4m13 9 10-4q7 0 3 6l-10 3q-7 0-3-5"/>
    </g>}
    {occasion === 'patria' && <>
      <path d="M-20-8Q90 0 190 45t190 28v36Q278 100 167 65T-20 27Z" fill="#fffdf4"/><path d="M-20 545Q80 600 184 572t196 35v37Q280 583 183 612T-20 580Z" fill="#fffdf4"/>
    </>}
    {template === 'bienvenida' && <path d="m314 153 5 16 15-9-7 16 17 4-17 5 7 17-16-11-6 17-4-18-17 8 11-15-17-5 18-3-8-16 15 10Z" fill="#f13730"/>}
  </svg>;
}
