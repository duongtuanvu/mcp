import { mascotOf } from '../game/character/mascots';
import { CapybaraArt } from './CapybaraArt';
import { useId } from 'react';

/** Resolution-independent, original cartoon artwork; no runtime asset downloads. */
export function MascotArt({ index, className }: { index: number; className?: string }) {
  const { id, fur, muzzle, dark, title } = mascotOf(index);
  const rabbit = id === 'rabbit';
  const owl = id === 'owl';
  const dino = id === 'dino' || id === 'dragon';
  const capy = id === 'capybara';
  const pointed = id === 'fox' || id === 'unicorn';
  const uid = useId().replace(/:/g, '');
  const furFill = 'url(#' + uid + 'fur)';
  if (capy) return <CapybaraArt className={className} />;
  return (
    <svg className={className} viewBox="0 0 220 232" role="img" aria-label={title} focusable="false">
      <defs><linearGradient id={uid+'fur'} x2=".35" y2="1"><stop stopColor="#fff7d8"/><stop offset=".32" stopColor={fur}/><stop offset="1" stopColor={fur}/></linearGradient></defs>
      <ellipse cx="110" cy="216" rx="73" ry="9" fill="#372153" opacity=".16"/>
      <g stroke="#35243a" strokeWidth="4.5" strokeLinejoin="round" strokeLinecap="round">
        {dino && <path d="M145 176Q190 198 204 153Q211 205 151 207Z" fill={furFill}/>}
        {rabbit && <circle cx="166" cy="183" r="20" fill="#fff8f2"/>}
        <path d="M62 131Q25 130 28 177L45 193 75 183" fill="#a86b3d"/>
        <path d="M52 142L42 180M34 165L53 171" stroke="#f6c57a" fill="none"/>
        <ellipse cx="83" cy="204" rx="23" ry="12" fill={dark}/>
        <ellipse cx="143" cy="204" rx="23" ry="12" fill={dark}/>
        <path d="M57 131Q75 116 112 119Q152 119 165 143Q182 182 157 198Q109 212 63 194Q40 180 57 131Z" fill={furFill}/>
        <ellipse cx="112" cy="168" rx="38" ry="31" fill={capy ? '#ffc98c' : muzzle} stroke="none"/>
        {dino && <path d="M87 153H137M84 165H141M91 180H135" stroke="#d6b974" strokeWidth="2.5"/>}
        <path d="M67 122Q106 140 150 121L156 144Q115 156 64 142Z" fill="var(--buddy-scarf, #ed5148)"/>
        <path d="M73 140L52 166 80 157 91 143" fill="#d93c43"/>
        <circle cx="118" cy="147" r="14" fill="#ffd24b"/>
        <path d="M111 147h14m-7-7v14" stroke="#fff8cd" strokeWidth="4"/>
        {id === 'lion' && <circle cx="110" cy="83" r="67" fill={dark}/>}
        {rabbit ? (
          <g><ellipse cx="78" cy="41" rx="17" ry="36" fill={furFill} transform="rotate(-12 78 41)"/><ellipse cx="140" cy="41" rx="17" ry="36" fill={furFill} transform="rotate(12 140 41)"/><ellipse cx="78" cy="39" rx="7" ry="24" fill="#f7a4b8" stroke="none"/><ellipse cx="140" cy="39" rx="7" ry="24" fill="#f7a4b8" stroke="none"/></g>
        ) : pointed || owl ? (
          <g><path d="M56 69L48 24 87 49Z" fill={furFill}/><path d="M164 69L172 24 133 49Z" fill={furFill}/><path d="M57 39L65 58 77 50M163 39L155 58 143 50" fill={dark} stroke="none"/></g>
        ) : dino ? (
          <g><path d="M71 43L85 20 101 40 121 15 135 42 157 26 164 64Z" fill={dark}/></g>
        ) : (
          <g><circle cx="58" cy="48" r="17" fill={id === 'panda' ? dark : fur}/><circle cx="151" cy="44" r="16" fill={id === 'panda' ? dark : fur}/><circle cx="58" cy="48" r="8" fill={dark} stroke="none"/><circle cx="151" cy="44" r="7" fill={dark} stroke="none"/></g>
        )}
        <path d={capy ? 'M55 52Q92 32 145 39Q184 46 187 84Q192 122 155 133Q100 145 60 123Q36 109 39 83Q41 64 55 52Z' : 'M59 53Q109 31 156 53Q180 68 180 97Q180 137 110 140Q41 138 41 97Q41 68 59 53Z'} fill={furFill}/>
        <path d="M54 65Q78 45 112 46" fill="none" stroke="#fff8ee" opacity=".55" strokeWidth="5"/>
        {id === 'unicorn' && <path d="M98 48L110 12 124 48Z" fill="#ffda58"/>}
        {owl && <g fill={muzzle}><ellipse cx="83" cy="90" rx="31" ry="34"/><ellipse cx="136" cy="90" rx="31" ry="34"/></g>}
        {id === 'panda' && <g fill={dark} stroke="none"><ellipse cx="80" cy="91" rx="20" ry="24" transform="rotate(15 80 91)"/><ellipse cx="140" cy="91" rx="20" ry="24" transform="rotate(-15 140 91)"/></g>}
        {capy ? <path d="M133 47Q186 43 188 86Q189 118 158 130Q129 126 121 96Q114 62 133 47Z" fill={muzzle} stroke="none"/> : !owl && <ellipse cx="110" cy="113" rx={dino ? 50 : 35} ry="21" fill={muzzle} stroke="none"/>}
        {id === 'tiger' && <path d="M106 47L115 67 123 47M54 72L73 79 51 84M166 72L147 79 169 84" fill={dark} stroke="none"/>}
        {owl ? <g fill="#fff"><circle cx="83" cy="88" r="20"/><circle cx="136" cy="88" r="20"/></g> : null}
        <g stroke={id === 'panda' ? '#fff' : '#35243a'} fill="none" strokeWidth="5">
          <path d={capy ? 'M68 79Q76 66 85 79M137 71Q145 62 151 73' : 'M72 89Q82 75 92 89M128 89Q138 75 148 89'}/>
        </g>
        <g fill="#f37f82" stroke="none" opacity=".8"><ellipse cx={capy ? 71 : 66} cy="101" rx="11" ry="6"/><ellipse cx="153" cy="105" rx="10" ry="6"/></g>
        {owl ? <path d="M101 101L119 101 110 114Z" fill="#f6ad3e"/> : (
          <g><ellipse cx={capy ? 166 : 110} cy={capy ? 76 : 103} rx="5.5" ry="4" fill="#35243a" stroke="none"/><path d={capy ? 'M166 79L165 94Q153 104 145 94Q147 118 165 113Q178 108 175 96Q170 98 165 94' : 'M110 107v4Q100 118 94 112Q99 130 111 126Q123 123 126 112Q117 119 110 111'} fill="#663841"/><path d={capy ? 'M151 108Q158 103 168 108' : 'M102 122Q110 118 118 122'} stroke="#ff9d9f" strokeWidth="4" fill="none"/></g>
        )}
        <path d="M57 154Q40 160 53 178Q66 186 83 170" fill={furFill}/>
        <path d="M159 152Q177 150 182 129L188 116Q196 110 204 120Q213 135 201 151Q183 178 166 171" fill={furFill}/>
        <g transform="rotate(-10 77 177)"><rect x="53" y="157" width="48" height="50" rx="7" fill="var(--buddy-suit, #4879d5)"/><path d="M61 201H94" stroke="#fff1cd"/><path d="M65 173h12m-6-6v12m13 7h9m-22 5 7-7m-7 0 7 7" stroke="#fff" strokeWidth="3"/></g>
        <ellipse cx="61" cy="177" rx="11" ry="9" fill={furFill}/>
      </g>
      <g fill="#ffce3a" stroke="#fff8de" strokeWidth="3" strokeLinejoin="round"><path d="M198 70l4 10 10 2-8 7 1 10-9-5-9 5 2-10-8-7 11-2Z"/><path d="M20 108l3 7 8 1-6 5 1 8-6-4-7 4 1-8-6-5 8-1Z"/></g>
    </svg>
  );
}
