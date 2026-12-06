import { useId } from 'react';

/** A drawn mascot, not a low-poly model. Local gradients are scoped per SVG instance. */
export function CapybaraVectorFallback({ className }: { className?: string }) {
  const uid = useId().replace(/:/g, '');
  const g = (name: string) => 'url(#' + uid + name + ')';
  return (
    <svg viewBox="0 0 270 278" className={className} role="img" aria-label="Capybara Thám Hiểm" focusable="false">
      <defs>
        <linearGradient id={uid+'fur'} x2=".3" y2="1"><stop stopColor="#ffd08f"/><stop offset=".58" stopColor="#f8b372"/><stop offset="1" stopColor="#e89a5e"/></linearGradient>
        <linearGradient id={uid+'snout'} x2=".6" y2="1"><stop stopColor="#c88e61"/><stop offset="1" stopColor="#9c5d40"/></linearGradient>
        <linearGradient id={uid+'belly'} x2=".4" y2="1"><stop stopColor="#fff0b9"/><stop offset="1" stopColor="#ffd18d"/></linearGradient>
        <linearGradient id={uid+'bag'} x2=".3" y2="1"><stop stopColor="#d9974b"/><stop offset="1" stopColor="#905231"/></linearGradient>
        <linearGradient id={uid+'book'} x2=".3" y2="1"><stop stopColor="#78b4ff"/><stop offset="1" stopColor="var(--buddy-suit, #3966c7)"/></linearGradient>
        <linearGradient id={uid+'scarf'} x2=".2" y2="1"><stop stopColor="var(--buddy-scarf, #ff7560)"/><stop offset="1" stopColor="#b72d43"/></linearGradient>
      </defs>
      <ellipse cx="139" cy="260" rx="86" ry="11" fill="#6f4d63" opacity=".22"/>
      <g stroke="#382634" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
        {/* backpack and bedroll */}
        <path d="M66 134Q30 127 26 160L24 207Q32 232 63 226L88 202 89 153Z" fill={g('bag')}/>
        <path d="M28 177Q48 164 68 176L66 209Q46 224 28 207Z" fill="#b67740"/>
        <path d="M37 178V207M54 174V208" stroke="#f0b76a" strokeWidth="5"/>
        <rect x="42" y="187" width="13" height="17" rx="3" fill="#ffce66" strokeWidth="3"/>
        <path d="M27 137Q25 119 44 111L78 106Q99 111 100 129L94 145 53 156Z" fill="#f6d59f"/>
        <ellipse cx="44" cy="134" rx="19" ry="21" transform="rotate(-18 44 134)" fill="#ffe9b7"/>
        <path d="M43 124Q57 125 52 139Q45 148 36 138Q31 130 39 127" fill="none" stroke="#b97c48" strokeWidth="3.5"/>
        {/* feet and body */}
        <path d="M82 230Q64 239 64 251Q67 263 104 258L114 247 106 230Z" fill="#865139"/>
        <path d="M165 228Q187 227 199 246Q207 261 177 260L152 257 151 242Z" fill="#865139"/>
        <path d="M77 249L76 257M87 247L88 258M179 248L180 258M190 248L192 257" strokeWidth="3"/>
        <path d="M86 131Q135 111 175 134Q201 158 201 200Q198 238 172 249Q133 263 90 248Q60 239 60 207Q58 160 86 131Z" fill={g('fur')}/>
        <path d="M108 156Q147 144 177 167Q190 199 174 227Q145 252 108 237Q80 218 87 187Q93 167 108 156Z" fill={g('belly')} stroke="none"/>
        <path d="M177 222Q159 245 123 246Q97 248 81 238" fill="none" stroke="#df8b56" strokeWidth="5"/>
        {/* raised arm with little fingers */}
        <path d="M176 158Q197 160 207 139L216 120Q208 110 215 103Q220 97 227 103Q231 93 239 99Q248 97 250 109Q260 115 254 128Q245 149 231 161Q210 186 185 177" fill={g('fur')}/>
        <path d="M228 105L235 114M240 104L246 114M218 117Q224 114 229 122" fill="none" strokeWidth="3.3"/>
        <path d="M198 165Q219 160 232 145" stroke="#df925b" strokeWidth="4" fill="none"/>
        {/* small oval ears, behind a long, broad capybara head */}
        <path d="M69 65Q43 58 46 37Q51 15 72 25Q91 32 88 53Z" fill="#b87550"/>
        <path d="M60 43Q56 33 66 35Q77 37 77 49Z" fill="#f6a198" strokeWidth="3"/>
        <path d="M127 40Q116 13 136 9Q156 10 159 33Z" fill="#ac6b49"/>
        <path d="M132 30Q130 17 139 19Q146 21 148 31" fill="#ef9c8b" strokeWidth="3"/>
        <path d="M75 41Q103 22 147 27Q186 30 211 52Q229 73 228 105Q228 130 201 145Q170 161 127 153Q77 150 54 125Q34 100 45 74Q54 52 75 41Z" fill={g('fur')}/>
        <path d="M72 48Q105 30 144 36" fill="none" stroke="#ffe4ac" strokeWidth="7"/>
        <path d="M159 39Q194 41 211 60Q228 84 225 109Q219 132 195 142Q166 142 151 115Q138 87 145 62Q149 45 159 39Z" fill={g('snout')} stroke="none"/>
        <path d="M52 112Q63 136 100 143Q131 153 160 148" fill="none" stroke="#e59a63" strokeWidth="5"/>
        {/* expression matches the approved reference: tiny eyes, happy closed eye, wide snout */}
        <path d="M79 81Q86 62 98 76" fill="none" strokeWidth="5.5"/>
        <path d="M166 59L174 63M196 57L199 63" strokeWidth="5"/>
        <path d="M190 72Q193 91 186 103Q175 111 168 101Q168 122 184 128Q202 130 207 110Q196 116 186 103" fill="#542d36" strokeWidth="4"/>
        <path d="M176 120Q185 111 196 119Q192 128 184 126Z" fill="#ff939e" stroke="none"/>
        <g fill="#ef7a79" stroke="none" transform="rotate(15 78 103)"><rect x="66" y="95" width="6" height="14" rx="3"/><rect x="76" y="95" width="6" height="14" rx="3"/><rect x="86" y="96" width="6" height="12" rx="3"/></g>
        {/* red bandana and gold badge */}
        <path d="M62 137Q99 150 140 148Q168 147 194 139L192 157Q161 181 111 171Q80 164 62 153Z" fill={g('scarf')}/>
        <path d="M78 154L53 177 75 175 90 163M93 162L78 188 110 176 120 168" fill="#d33d4d"/>
        <path d="M77 144Q125 161 174 147" fill="none" stroke="#ffab8e" strokeWidth="4"/>
        <circle cx="154" cy="165" r="18" fill="#e5a12f"/><circle cx="154" cy="164" r="14" fill="#ffdb55" stroke="#ffef99" strokeWidth="3"/>
        <path d="M146 164H162M154 156V172" stroke="#fff8c9" strokeWidth="5"/>
        {/* mathematics book and holding arm */}
        <g transform="rotate(-13 103 204)"><rect x="67" y="175" width="69" height="72" rx="9" fill="#e7e1d5"/><rect x="64" y="170" width="69" height="71" rx="9" fill={g('book')}/><path d="M73 178V232" stroke="#b4d4ff" strokeWidth="4"/><path d="M85 190H101M93 182V198M111 193H122M84 216L96 228M96 216L84 228M109 222H122" stroke="#fff" strokeWidth="4.5"/><path d="M77 243H123" stroke="#fff8e4" strokeWidth="3"/></g>
        <path d="M68 166Q51 166 47 185Q44 204 63 212Q76 214 83 205Q90 193 78 188L66 187" fill={g('fur')}/>
        <path d="M74 191L80 197M70 198L77 204" strokeWidth="3"/>
      </g>
      <g fill="#ffdc4e" stroke="#fff9dc" strokeWidth="3" strokeLinejoin="round"><path d="M239 66l5 11 13 1-10 8 3 13-11-7-11 7 3-13-10-8 13-1Z"/><path d="M22 90l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1Z"/></g>
    </svg>
  );
}
