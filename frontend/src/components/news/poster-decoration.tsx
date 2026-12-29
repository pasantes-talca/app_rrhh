import type { NewsOccasion, NewsTemplate } from '../../lib/news-design';
import { useId } from 'react';

/** Editable HTML remains the content; these native vectors are only decoration. */
export function PosterDecoration({ template, occasion }: { template: NewsTemplate; occasion: NewsOccasion }) {
  const ornament = useId().replace(/:/g, '');
  return <svg className="news-poster-art" viewBox="0 0 360 640" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    {template === 'pausas_activas' && <>
      <g fill="none" stroke="#377517" strokeWidth="3.5" opacity=".65">{['translate(30 25)', 'translate(320 100) rotate(70)', 'translate(35 245) rotate(-30)', 'translate(320 355)', 'translate(25 580)', 'translate(330 580)'].map((transform, index) => <path key={index} transform={transform} d="M0 0c35 20 43-26 8-26-48 0-44 71 8 65 35-4 43-32 34-49"/>)}</g>
      <g fill="none" stroke="#f6cf1a" strokeWidth="2"><path d="m295 212-8-21q-2-7 6-8l4 30 9-20q5-7 11-1l-18 23 22-6q10 0 6 9l-26-2M55 271l-23-7q-7 3 0 10l22 3-21 11q-5 5 2 9l22-15"/></g>
    </>}
    {occasion === 'revolucion_mayo' && <>
      <path d="M-5-10q65 85 25 160t13 145q45 75-1 145T24 650" fill="none" stroke="#133d77" strokeWidth="27"/>
      <path d="M-5-10q65 85 25 160t13 145q45 75-1 145T24 650" fill="none" stroke="#7bb5d5" strokeWidth="17"/>
      <path d="M-5-10q65 85 25 160t13 145q45 75-1 145T24 650" fill="none" stroke="#edf5f4" strokeWidth="7"/>
    </>}
    {occasion === 'bandera' && <>
      <path d="M0 0h360v360q-60-48-134-13T0 300Z" fill="#0874b2"/>
      <path d="M0 83q86 100 187-14T360 0v164q-70-62-155 48T0 205Z" fill="#f3f4f5"/>
      <path d="M0 185q100 95 195-12T360 81v95q-60-41-163 60T0 272Z" fill="#c6dbe4" opacity=".55"/>
      <path d="M-20 10q75 120 165 68T380 45M-20 228q95 125 205 49t195 27" fill="none" stroke="#62b9dd" strokeWidth="18" opacity=".45"/>
      <g transform="translate(216 164)" stroke="#b28b34" fill="#eacb65"><circle r="20"/>{Array.from({ length: 24 }, (_, index) => <path key={index} d="m0-24 2-20-4 0Z" transform={`rotate(${String(index * 15)})`}/>)}</g>
    </>}
    {['trabajador', 'aguas_gaseosas'].includes(occasion) && <g opacity={occasion === 'aguas_gaseosas' ? .28 : .95}>
      <path d="M0 0h360v490H0z" fill="#102f28"/><path d="M0 70 360 10M0 170l360-60M0 365h360M0 454h360" stroke="#667770" strokeWidth="18"/>
      {[25, 106, 187, 268].map((x, index) => <g key={x} transform={`translate(${String(x)} ${String(110 + index * 9)})`}>
        <path d="M17 0h18v38q0 7 12 17 10 9 10 28v160q0 14-15 14H10Q-4 257-4 243V83q0-19 10-28 11-10 11-17Z" fill="#25733e" stroke="#8fc58c" strokeWidth="1.5"/>
        <path d="M4 74v165M18 8v30" stroke="#d3f4cb" strokeWidth="3" opacity=".6"/>
        <path d="M-4 132h61v49H-4z" fill="#91cd17"/><path d="m-4 147 61-11M-4 174l61-10" stroke="#f1df32" strokeWidth="5"/>
      </g>)}
      <path d="M0 337h360v34H0zm145-190h16v343h-16z" fill="#303d35"/><path d="M0 390h360v14H0z" fill="#8b9586"/>
    </g>}
    {occasion === 'navidad' && <>
      <defs><radialGradient id={ornament} cx="30%" cy="22%"><stop offset="0" stopColor="#7090d1"/><stop offset=".35" stopColor="#1b387f"/><stop offset="1" stopColor="#060f37"/></radialGradient></defs>
      {/* A decorative frame only: the message and brand remain editable HTML. */}
      {['translate(-10 5) rotate(-18)', 'translate(370 8) rotate(88)', 'translate(12 636) rotate(-100)', 'translate(348 633) rotate(172)'].map((transform, corner) => <g key={corner} transform={transform}>
        <path d="M0 0Q45 8 112 33M28 10 60 58M60 20 94 2M4 3 6 64" fill="none" stroke="#52603e" strokeWidth="3"/>
        {Array.from({ length: 16 }, (_, i) => <g key={i} transform={`translate(${String(i * 6)} ${String(i * 1.8)}) rotate(14)`}>
          <path d="m0 0-9-18M0 0 1-20M0 0l9-14M0 0-8 14M0 0l1 19M0 0 10 16" stroke={i % 2 ? '#768d63' : '#3b6249'} strokeWidth="2" strokeLinecap="round"/>
          <path d="m0 0 1-19M0 0l1 18" stroke="#b0bba0" strokeWidth=".7"/>
        </g>)}
        <circle cx="57" cy="66" r="15" fill={`url(#${ornament})`}/><path d="M57 50v-7" stroke="#d9dff2" strokeWidth="3"/>
        <circle cx="112" cy="11" r="8" fill="#f9faff"/><circle cx="21" cy="94" r="5" fill="#c6d6ee"/>
      </g>)}
      {['translate(39 79) rotate(-28)', 'translate(312 567) rotate(145)'].map((transform, i) => <g key={i} transform={transform}>
        <path d="M0 55V0a14 14 0 0 1 28 0v5" fill="none" stroke="#edf4ff" strokeWidth="10" strokeLinecap="round"/>
        <path d="M0 55V0a14 14 0 0 1 28 0v5" fill="none" stroke="#293e85" strokeWidth="10" strokeDasharray="8 10"/>
      </g>)}
      {['translate(-4 245) rotate(-13)', 'translate(335 386) rotate(14)'].map((transform, i) => <g key={i} transform={transform}>
        <rect x="-16" y="-19" width="39" height="41" rx="2" fill="#14265e" stroke="#eaf1fc" strokeWidth="1.5"/>
        <path d="m-16-12 39 22M-16 5 8 22m-9-41 24 14" stroke="#dce7fb" strokeWidth="8"/>
        <path d="M4-19v41M-16 1h39" stroke="#fff" strokeWidth="4"/>
        <path d="M4-19q-22-18-15-22 14-7 15 22 3-27 15-22 10 6-15 22Z" fill="none" stroke="#e4eaf5" strokeWidth="3"/>
      </g>)}
      <g fill="#fff" opacity=".65"><circle cx="83" cy="110" r="1.5"/><circle cx="274" cy="86" r="2"/><circle cx="326" cy="195" r="1.5"/><circle cx="28" cy="418" r="2"/><circle cx="298" cy="495" r="1.5"/><circle cx="80" cy="553" r="2"/></g>
    </>}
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
