import { PAPER } from './whisper-book-art.js'

/** Aged by noise, not by a picture: it has no address to ask for. */
const grain = (values: string, size: number, frequency: string) =>
  `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'%3E%3Cfilter id='p' x='0' y='0' width='100%25' height='100%25'%3E` +
  `%3CfeTurbulence type='fractalNoise' baseFrequency='${frequency}' numOctaves='5' seed='7' stitchTiles='stitch'/%3E` +
  `%3CfeColorMatrix values='${values}'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23p)'/%3E%3C/svg%3E")`

const HIDE = grain('0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1.5 -.55', 260, '.55')

/** The colors are the ones of tokens.css, which the page cannot read; the test compares them. */
export const WHISPER_PAGE_STYLE = `
:root{--backdrop:#04090a;--ink:#0a1416;--sunken:#100d0b;--leather:#15110e;--bone-bright:#ece2d0;--bone:#d8cbb8;--bone-dim:#a89a86;
--line:#4a3b2c;--line-control:#806a52;--brass:#c0a080;--brass-bright:#d3b594;--brass-dim:#6b5842;--lamp:#e6bd7d;--success:#8fbcae;--danger:#f0c4b4;
--page:#b8a27a;--edge:#6e5836;--text:#1c1009;--faded:#3d2a17;--blood:#5e120d;--wound:#5e120d;--cover:#2c1710;--deep:#140a07;--stain:0;--sheen:1;
--display:'IM Fell English',Georgia,serif;--ease:cubic-bezier(.2,.7,.2,1);color-scheme:dark}
/* With a type, the browser knows how to go from one color of the page to another */
@property --page{syntax:'<color>';inherits:true;initial-value:#b8a27a}
@property --edge{syntax:'<color>';inherits:true;initial-value:#6e5836}
@property --text{syntax:'<color>';inherits:true;initial-value:#1c1009}
@property --faded{syntax:'<color>';inherits:true;initial-value:#3d2a17}
@property --blood{syntax:'<color>';inherits:true;initial-value:#5e120d}
@property --sheen{syntax:'<number>';inherits:true;initial-value:1}
@property --stain{syntax:'<number>';inherits:true;initial-value:0}
:root{transition:--page 1.5s,--edge 1.5s,--text 1.5s,--faded 1.5s,--blood 1.5s,--stain 1.5s,--sheen 1.5s}
*{box-sizing:border-box}
[hidden]{display:none!important}
html{height:100%;background:var(--backdrop);-webkit-text-size-adjust:100%}
body{margin:0;height:100%;height:100dvh;display:flex;flex-direction:column;overflow:hidden;
background:radial-gradient(120% 70% at 50% 40%,var(--ink),var(--backdrop));color:var(--bone);
font:1rem/1.45 'Source Sans 3','Segoe UI',system-ui,sans-serif;touch-action:manipulation}
h1,h2,p{margin:0}
:focus-visible{outline:3px solid var(--lamp);outline-offset:3px}
#state:focus,.page:focus{outline:none}

.tome{position:relative;flex:1;min-height:0;width:100%;max-width:30rem;margin-inline:auto;
padding:max(.75rem,env(safe-area-inset-top)) .75rem .5rem;perspective:1500px}
.leaf,.cover{position:absolute;inset:max(.75rem,env(safe-area-inset-top)) .75rem .5rem}

.leaf{overflow:hidden;border-radius:2px 7px 7px 2px;background:var(--page);color:var(--text);
box-shadow:1px 1px 0 var(--edge),2px 1px 0 var(--bone-dim),3px 2px 0 var(--edge),4px 2px 0 var(--bone-dim),5px 3px 0 var(--edge),8px 5px 0 var(--cover),0 1rem 2.5rem var(--backdrop);}
.leaf::before,.leaf::after{content:'';position:absolute;inset:0;pointer-events:none}
.leaf::before{background:url(data:image/webp;base64,${PAPER}) center/100% 100%;mix-blend-mode:multiply}
/* The sheet rises from the seam, and the candle is above it, to the left */
.leaf::after{background:linear-gradient(90deg,color-mix(in srgb,var(--deep) 62%,transparent),color-mix(in srgb,var(--deep) 22%,transparent) 1.1rem,transparent 2.6rem,color-mix(in srgb,var(--bone-bright) calc(var(--sheen)*13%),transparent) 4rem,transparent 8rem),
radial-gradient(90% 60% at 34% 12%,color-mix(in srgb,var(--lamp) calc(var(--sheen)*15%),transparent),transparent 70%),radial-gradient(120% 90% at 40% 35%,transparent 55%,color-mix(in srgb,var(--deep) 34%,transparent))}
.leaf::after{z-index:0;border-radius:inherit;
box-shadow:inset 0 0 calc(1.1rem + var(--stain)*.6rem) calc(var(--stain)*.3rem) var(--edge),
inset 0 0 calc(var(--stain)*.8rem) calc(var(--stain)*.1rem) var(--deep)}
.page{position:absolute;inset:0;z-index:1;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none;
display:flex;flex-direction:column;align-items:center;gap:.875rem;padding:1.75rem 1.75rem 1.5rem 2rem;text-align:center}
.page>*{flex:none;width:100%}
.page h1{font:400 2rem/1.1 var(--display);overflow-wrap:anywhere;text-wrap:balance}
.player{margin-top:-.75rem;font:italic 1.0625rem/1.3 var(--display);color:var(--faded)}
[data-mood=stressed]{--stain:1}
[data-mood=broken]{--stain:2.2}
[data-mood=night]{--page:#100d0b;--edge:#140a07;--text:#ece2d0;--faded:#a89a86;--blood:#f0c4b4;--stain:2.6;--sheen:.12}

.dial{position:relative;width:min(100%,16.5rem);aspect-ratio:1;margin-block:-.125rem}
.dial svg{display:block;width:100%;height:100%;overflow:visible}
.dial line{stroke:var(--text);stroke-width:1.7;transition:stroke .5s,opacity .5s,stroke-width .3s}
.dial .is-lost{stroke:var(--faded);stroke-width:.8;opacity:.6}
.dial .is-locked{stroke:var(--blood);stroke-width:.8;stroke-dasharray:1.4 1.6;opacity:.9}
.dial .is-doomed{stroke:var(--blood);stroke-width:3.2}
.dial .is-hoped{stroke:var(--text);stroke-width:3.2;opacity:.75}
.dial circle{fill:none;stroke:var(--faded);stroke-width:.6}
.reading{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:var(--display)}
.reading strong{font-size:5rem;font-weight:400;line-height:1.12;font-feature-settings:'lnum'}
.reading span{font-size:1.0625rem;color:var(--faded)}
.dial.is-struck .reading strong{animation:struck .7s var(--ease)}
@keyframes struck{12%{transform:translate(-5px,3px) rotate(-2deg)}30%{transform:translate(6px,-2px) rotate(2deg);color:var(--blood)}52%{transform:translate(-3px,1px)}}

.mind{font:1.375rem/1.25 var(--display);text-wrap:balance}
.mind small{display:block;margin-top:.25rem;font:1rem/1.4 'Source Sans 3','Segoe UI',system-ui,sans-serif;color:var(--faded)}
[data-tone=bout] .mind{font-size:1.875rem;animation:tremble 5s linear infinite}
[data-tone=dying] .dial{animation:beat var(--beat) ease-out infinite}
[data-tone=dying] .dial circle{stroke:var(--blood);stroke-width:1.6}
[data-tone=dying] .reading{color:var(--blood)}
@keyframes beat{0%,46%,100%{transform:none}7%{transform:scale(1.055)}17%{transform:scale(1.01)}25%{transform:scale(1.035)}}
[data-tone=over] .mind{font-style:italic}
@keyframes tremble{0%,91%,100%{transform:none}92%{transform:translate(1px,-1px) skewX(-2deg)}94%{transform:translate(-2px,0)}96%{transform:translate(1px,1px) skewX(3deg)}98%{transform:translate(-1px,0)}}

/* Um para cada entrada da tabela de surtos, pelo número: o jogador lê esta página, e os nomes não podem estar nela */
.omen{position:absolute;inset:0;width:100%;height:100%;opacity:0;pointer-events:none;transition:opacity 1.3s ease-in-out,z-index 0s 1.3s}
:is([data-omen="1"],[data-omen="6"]) .omen{z-index:2}
[data-omen] .omen{opacity:1;transition:opacity 1.6s ease-in-out,z-index 0s}
[data-omen][data-fading] .omen{opacity:0;transition:opacity .7s ease-in-out}
[data-omen] :is(.page h1,.player,.mind,.reading,.word,.hint,.letter,.write :is(label,small)){text-shadow:0 0 .5rem var(--page),0 0 .25rem var(--page)}
[data-omen] .page :is(button,textarea){background:color-mix(in srgb,var(--page) 92%,transparent)}
[data-omen] .page :is(button,textarea):disabled{opacity:1;color:color-mix(in srgb,var(--text) 68%,var(--page))}
.page h1 span{display:inline-block}
.page h1 i{display:inline-block;font-style:normal}
[data-omen]{--faded:#d8cbb8;--stain:.8}
[data-omen="1"]{--page:#d8cbb8;--edge:#a89a86;--text:#1c1009;--faded:#3d2a17;--blood:#5e120d;--stain:0}
[data-omen="1"] .page h1 i{animation:lost 9s ease-in-out infinite;transition:translate .65s cubic-bezier(.5,0,.2,1),rotate .65s ease-in-out}
@keyframes lost{0%,34%,100%{opacity:1;filter:none}50%,72%{opacity:.3;filter:blur(3px)}}
[data-omen="2"] .reading strong{animation:numb 6s ease-in-out infinite}
@keyframes numb{0%,40%,100%{filter:none;transform:none}58%,72%{filter:blur(1.5px);transform:skewX(-9deg)}}
[data-omen="3"]{--page:#ece2d0;--edge:#a89a86;--text:#1c1009;--faded:#3d2a17;--blood:#5e120d;--stain:0}
[data-omen="3"] .page :is(.write :is(label,small),.hint){width:fit-content;padding:.05rem .3rem;border-radius:.5rem;background:var(--page);box-shadow:0 0 .6rem .35rem var(--page)}
[data-omen="4"] #note{color:var(--text)}
[data-omen="6"] .page{animation:sway 8s ease-in-out infinite}
@keyframes sway{0%,100%{transform:none}30%{transform:rotate(-2.6deg) translate(-9px,12px) scale(1.03)}62%{transform:rotate(3deg) translate(8px,-9px) scale(1.05)}}
[data-omen="7"] .mind{animation:rush .64s ease-in-out infinite alternate}
@keyframes rush{from{transform:translateY(-2px) skewX(-7deg)}to{transform:translateY(4px) skewX(-9deg)}}
[data-omen="8"] .page h1 i{animation:giggle .74s ease-in-out infinite}
@keyframes giggle{0%,100%{transform:none}25%{transform:translateY(-4px) rotate(-5deg)}70%{transform:translateY(3px) rotate(6deg)}}
[data-omen="10"] .dial svg{animation:turn 9s linear infinite}

.deed{display:grid;grid-template-columns:1fr 1fr;gap:.625rem}
.deed p{grid-column:1/-1}
.deed>.is-wide{grid-column:1/-1}
.page button{min-height:3rem;padding:.5rem;border:1px solid var(--faded);border-radius:3px;background:transparent;color:inherit;
font:600 1.0625rem/1.2 'Source Sans 3','Segoe UI',system-ui,sans-serif;cursor:pointer}
.page button:active{background:var(--edge)}
.page button:disabled{opacity:.45;cursor:default}
.page button.is-seal{border-color:var(--text);background:var(--text);color:var(--page)}
.page button.is-blood{border-color:var(--blood);background:var(--blood);color:var(--page)}
.page button:focus-visible,.page textarea:focus-visible{outline-color:var(--blood)}
.stepper{grid-column:1/-1;display:grid;grid-template-columns:4rem 1fr 4rem;align-items:center}
.stepper button{min-height:3.5rem;font-size:1.75rem}
.stepper output{font:3rem/1 var(--display);font-feature-settings:'lnum'}

.letter{padding:1rem 0 .25rem;border-top:1px solid var(--faded);text-align:left}
.letter h2,.write label{display:block;font:italic 1.0625rem/1.3 var(--display);color:var(--faded)}
.letter blockquote{margin:.5rem 0 .75rem;font:1.5rem/1.3 var(--display);overflow-wrap:anywhere}
.letter button,.write button{padding-inline:.875rem}
.letter blockquote span{animation:inked 1.1s both}
@keyframes inked{from{opacity:0;filter:blur(5px)}}
.letter.is-fading blockquote{opacity:0;filter:blur(6px);transition:opacity .6s,filter .6s}
.write{display:grid;grid-template-columns:1fr auto;gap:.375rem .625rem;align-items:end;padding-top:1rem;border-top:1px solid var(--faded);text-align:left}
.write label{grid-column:1/-1}
.write textarea{width:100%;min-height:3rem;padding:.6rem .7rem;resize:none;border:1px solid var(--faded);border-radius:3px;background:transparent;color:inherit;
font:1.1875rem/1.3 var(--display)}
.write small{grid-column:1/-1;min-height:1.4rem;font-size:1rem;color:var(--faded)}
.word{min-height:1.4rem;color:var(--blood);font-weight:600}
.hint{margin-top:auto;padding-top:.75rem;font-size:.9375rem;color:var(--faded)}

.cover{z-index:3;display:flex;flex-direction:column;align-items:center;justify-content:space-evenly;gap:1rem;padding:3rem 2.25rem;text-align:center;
border-radius:3px 9px 9px 3px;background:linear-gradient(100deg,var(--deep),var(--cover) 9%,var(--deep) 11%,var(--cover) 15%,var(--cover) 70%,var(--deep));
box-shadow:0 1rem 2.5rem var(--backdrop);transform-origin:left;backface-visibility:hidden;-webkit-backface-visibility:hidden;
transition:transform 1.5s cubic-bezier(.45,.05,.25,1),visibility 0s}
.cover::before{content:'';position:absolute;inset:0;border-radius:inherit;background:${HIDE};background-size:260px;opacity:.55;pointer-events:none}
.frame{position:absolute;inset:.9rem .9rem .9rem 1.6rem;border:2px solid var(--brass-dim);border-radius:3px;pointer-events:none}
.frame::before{content:'';position:absolute;inset:.35rem;border:1px solid var(--brass-dim);border-radius:2px;
clip-path:polygon(0 1.6rem,1.6rem 1.6rem,1.6rem 0,calc(100% - 1.6rem) 0,calc(100% - 1.6rem) 1.6rem,100% 1.6rem,100% calc(100% - 1.6rem),calc(100% - 1.6rem) calc(100% - 1.6rem),calc(100% - 1.6rem) 100%,1.6rem 100%,1.6rem calc(100% - 1.6rem),0 calc(100% - 1.6rem))}
.frame i{position:absolute;width:1.5rem;height:1.5rem;border:1px solid var(--brass);border-radius:50%;background:var(--cover)}
.frame i:nth-child(1){top:-.35rem;left:-.35rem}.frame i:nth-child(2){top:-.35rem;right:-.35rem}
.frame i:nth-child(3){bottom:-.35rem;left:-.35rem}.frame i:nth-child(4){bottom:-.35rem;right:-.35rem}
.emblem{position:relative;width:min(68%,14rem);aspect-ratio:1}
.emblem line{stroke:var(--brass);stroke-width:1.3}
.emblem circle{fill:none;stroke:var(--brass-dim);stroke-width:1}
.emblem .eclipse{fill:var(--deep);stroke:var(--brass-bright);stroke-width:1.4}
.emblem .corona{fill:var(--lamp);opacity:.16;animation:glow 7s ease-in-out infinite}
@keyframes glow{50%{opacity:.34}}
.plate{position:relative;max-width:100%;font:1.875rem/1.15 var(--display);color:var(--brass-bright);overflow-wrap:anywhere;text-wrap:balance}
.intro{position:relative;font:italic 1.125rem/1.35 var(--display);color:var(--bone-dim)}
[data-opened] .cover{transform:rotateY(-112deg);visibility:hidden;transition:transform 1.5s cubic-bezier(.45,.05,.25,1),visibility 0s 1.5s}
.book{position:fixed;inset:0;z-index:3;width:100%;height:100%;pointer-events:none;animation:inked .5s both}
[data-book] .cover,[data-book][data-opened] .cover{opacity:0;transform:none;transition:none}
[data-book]:not([data-lifted]) .leaf{visibility:hidden}
.page>*{transition:opacity 1.2s 0s}
html:not([data-opened]) .page>*{opacity:0}
[data-opened] .page>*{transition-delay:.7s}
[data-opened][data-book] .page>*{transition-delay:1.9s}
[data-state=reconnecting] .page>*,[data-state=connecting][data-opened] .page>*{opacity:.45;transition-delay:0s}

.clasp{position:relative;z-index:4;width:100%;max-width:30rem;margin-inline:auto;padding:.25rem 1rem max(.75rem,env(safe-area-inset-bottom))}
.action button{width:100%;min-height:4.25rem;margin-bottom:.25rem;padding:.75rem 1rem;border:1px solid var(--brass-dim);border-radius:6px;
background:linear-gradient(to bottom,var(--brass-bright),var(--brass) 55%);color:var(--leather);font:inherit;font-size:1.25rem;font-weight:600;cursor:pointer}
.action button:active{background:var(--brass)}
.foot{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center;gap:1rem;min-height:3rem}
html:not([data-opened]) .foot{grid-template-columns:1fr}
html:not([data-opened]) .volume{display:none}
.state{display:flex;align-items:center;gap:.6rem;line-height:1.25}
.mark{flex:none;width:.75rem;height:.75rem;border:2px solid var(--line-control);border-radius:50%}
[data-state=connected] .mark{border-color:var(--success);background:var(--success)}
[data-state=connecting] .mark,[data-state=reconnecting] .mark{border:2px dashed var(--lamp);animation:turn 3s linear infinite}
[data-state=blocked] .mark{border-color:var(--lamp);border-radius:0}
[data-state=blocked] .state{color:var(--lamp)}
[data-state=revoked] .mark,[data-state=unsupported] .mark{height:0;border-width:0 0 2px;border-color:var(--danger);border-radius:0}
[data-state=revoked] .state,[data-state=unsupported] .state{color:var(--danger);font-size:1.125rem}
[data-state=revoked] .intro,[data-state=unsupported] .intro{visibility:hidden}
@keyframes turn{to{transform:rotate(1turn)}}
.volume{display:grid;grid-template-columns:1.25rem 1fr;align-items:center;gap:.6rem}
.volume svg{width:1.25rem;height:1.25rem;fill:none;stroke:var(--bone-dim);stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.volume output,.unseen{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
input{appearance:none;-webkit-appearance:none;width:100%;height:3rem;margin:0;background:transparent;border-radius:6px;cursor:pointer}
input::-webkit-slider-runnable-track{height:.5rem;border:1px solid var(--line-control);border-radius:3px;
background:linear-gradient(to right,var(--brass) var(--fill,60%),var(--sunken) var(--fill,60%))}
input::-webkit-slider-thumb{-webkit-appearance:none;width:1.5rem;height:1.5rem;margin-top:calc(-.5rem - 1px);border:1px solid var(--leather);border-radius:50%;background:var(--brass-bright)}
input::-moz-range-track{height:.5rem;border:1px solid var(--line-control);border-radius:3px;background:var(--sunken)}
input::-moz-range-progress{height:.5rem;border-radius:3px;background:var(--brass)}
input::-moz-range-thumb{width:1.5rem;height:1.5rem;border:1px solid var(--leather);border-radius:50%;background:var(--brass-bright)}
@media (max-height:34rem){.cover{padding-block:1.5rem}.emblem{width:7rem}.dial{width:11rem}.reading strong{font-size:3.25rem}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition-duration:.01s!important;transition-delay:0s!important}}
`
