// Scenes 13 styles scoped to the vertical player's shadow root.
export const portraitStyle=`
:host{display:block;width:min(100%,720px);height:100%;margin:auto;padding:14px 0;box-sizing:border-box;color-scheme:dark;--dim:#99a5b9;--a:#87e8da;--gold:#ffbf68;color:#f2f1f4;font:15px/1.5 system-ui,sans-serif}
*{box-sizing:border-box}
button,select{font:inherit;color:inherit}
button{border:0;background:none;cursor:pointer}
button:disabled{opacity:.35;cursor:default}
[hidden]{display:none!important}
.frame{display:flex;flex-direction:column;background:radial-gradient(ellipse at 50% 40%,#1b2433,transparent 71%),#10151f;height:100%;overflow:hidden;border:1px solid #ffffff14;border-radius:22px;position:relative;user-select:none}
.frame header,.row,.rail,.tabs,.tools,.pager{display:flex;align-items:center}
.frame header{justify-content:space-between;gap:6px}
button,select{touch-action:manipulation;-webkit-tap-highlight-color:transparent}
button:hover{color:white;background:#ffffff0b}
.name{margin:0;font-weight:600;letter-spacing:-.03em;font-size:clamp(17px,4vw,23px);text-align:left;padding:0;line-height:1.2}

select{max-width:40%;text-overflow:ellipsis;border:none;border-radius:10px;padding:8px;font-size:12px;background:#ffffff09;color:#c0ccdf}option{background:#161c28}
.stage{flex:1;position:relative;min-height:0;touch-action:pan-y}
.stage canvas{width:100%;height:100%;position:absolute;inset:0;cursor:grab}
.stage.active{touch-action:none;box-shadow:inset 0 0 0 1px #87e8da55}
.rail{position:absolute;right:16px;bottom:10px;flex-direction:column;gap:10px}
.rail button,nav button{width:46px;height:46px;border-radius:50%;background:#242d3be8;border:1px solid #ffffff18;display:grid;place-items:center;font:italic 21px Georgia;color:#dee8fa}
.rail svg{width:23px;fill:none;stroke:currentColor;stroke-width:1.6}
.rail button:hover,nav button:hover,.tabs button.on,.tools button.on,.rail button.on{background:#204446;color:var(--a)}
.tools,.tabs{gap:6px;overflow:auto;scrollbar-width:none;padding:0 16px}
.tools{position:absolute;left:0;top:8px;right:0}
.tools button,.tabs button{border-radius:24px;padding:7px 12px;color:#a8b5ca;font-size:13px;white-space:nowrap;background:#ffffff08}
.tools select{margin-left:auto}
.legend{position:absolute;left:22px;bottom:16px;display:flex;gap:15px;font-size:12px;pointer-events:none}
.drawer{position:relative;background:#141b27;border-radius:20px 20px 0 0;border-top:1px solid #ffffff12;touch-action:none}
.drawer:not(.closed){animation:appear .18s ease-out}
@keyframes appear{from{opacity:.5;transform:translateY(7px)}}
.drawer.closed{background:transparent;border:0;touch-action:pan-y}
.handle{display:block;width:100%;height:25px;padding:0}
.handle:before{content:'';display:block;margin:auto;width:42px;height:4px;background:#697585;border-radius:9px}
.pager{justify-content:space-between;text-align:center;min-height:62px}
.arrow{width:42px;flex:none;height:44px;font:26px system-ui;color:var(--dim)}
.equations{flex:1;display:flex;align-items:center;justify-content:space-evenly;flex-wrap:wrap;font:italic clamp(18px,3vw,23px) Georgia;gap:5px 16px;padding:8px 0}
.details{max-height:34dvh;overflow:auto;touch-action:pan-y;padding:0 20px}
.detail{border-bottom:1px solid #ffffff12;padding:10px 0;font:italic 22px Georgia}
.detail small{display:block;font:13px/1.5 system-ui;color:#b5c3d6;margin-top:3px}
.graph .pager{min-height:38px}.graph .arrow{height:38px}
.values{font-variant-numeric:tabular-nums;font-size:14px}
.function-chart{height:clamp(88px,19dvh,190px)}
.chart-svg{display:block;width:100%;height:100%;font:11px system-ui;fill:#9caabe}
.row{height:56px;position:relative;padding:0 20px 0 0;gap:9px;background:#141b27}
.row:has(.track){justify-content:space-between}
.play{width:46px;align-self:stretch;color:var(--gold)}
.track{position:absolute;left:46px;right:20px;top:-16px;height:32px;cursor:pointer;touch-action:none;outline-offset:-6px}
.track:before,.progress{content:'';position:absolute;left:0;right:0;height:3px;top:14.5px;background:#475061;border-radius:3px}
.progress{background:var(--gold);right:auto}
.progress:after{content:'';position:absolute;right:-6px;top:-4.5px;width:12px;height:12px;border-radius:50%;background:var(--gold);box-shadow:0 0 10px #ffbf6850}
.time{color:#bdc9da;font:13px system-ui;font-variant-numeric:tabular-nums}
nav{position:fixed;top:50%;left:calc(50% + 380px);display:grid;gap:10px;transform:translateY(-50%)}
nav button{font:20px system-ui}
dialog{background:#171f2b;color:white;border:1px solid #ffffff16;border-radius:20px;width:min(92vw,400px);padding:12px}
dialog::backdrop{background:#0009}
dialog button{display:block;width:100%;padding:12px;text-align:left;border-radius:10px}dialog .on{color:var(--a)}
@media(max-width:875px){nav{display:none}}
@media(max-width:730px){:host{padding:0}.frame{border:0;border-radius:0;padding-top:env(safe-area-inset-top)}.frame{padding-bottom:env(safe-area-inset-bottom)}.tabs button{font-size:12px;padding:8px 10px}}
@media(max-height:520px){.row{height:38px}.function-chart{height:70px}.rail{flex-direction:row}.rail button{width:36px;height:36px}.details{max-height:24dvh}.legend{bottom:4px}.pager{min-height:42px}}
.frame header .scene-select{flex:0 1 auto;max-width:42%;background:#ffffff07;border:0}.tabs{touch-action:pan-x pan-y}.drawer.laws .details{overscroll-behavior:contain}.drawer.closed .pager{padding-bottom:10px}.drawer.closed .arrow:disabled{visibility:hidden}.drawer.graph{animation:none}.stage.active canvas{touch-action:none}.graph .values span{margin-left:8px}
.drawer.graph{touch-action:auto}
.drawer.graph .handle,.function-chart{touch-action:none}
.strip{display:flex;position:relative;overflow-x:auto;gap:7px;align-items:flex-start;height:78px;scrollbar-width:none;touch-action:pan-x;padding:0 14px}
.chip{flex:none;padding:9px 14px;border:1px solid #ffffff0f;border-radius:14px;background:#ffffff06;font:italic 17px Georgia;min-height:42px}
.chip.picked{background:#21383f;border-color:#72dacc77;color:#d9fffa;min-width:106px;padding:5px 10px}
.values{font:500 13px/18px system-ui;font-variant-numeric:tabular-nums;display:grid;padding-top:3px}
.graph .values span{margin:0}
.function-chart{position:relative;height:clamp(170px,25dvh,245px)}
.function-chart .play{position:absolute;bottom:0;left:0;height:36px;width:36px}
.row{height:46px;background:transparent}
.row .track{top:9px}
.row .play{height:46px}
.play:before{content:'';display:block;width:0;height:0;margin:auto;border:7px solid transparent;border-left:12px solid currentColor;border-right:0}
.play.playing:before{width:5px;height:14px;border:solid currentColor;border-width:0 3px}
.time{position:absolute;top:-11px;transform:translateX(-50%);white-space:nowrap;color:var(--gold);font-size:12px;background:#141b27ed;border-radius:7px;padding:2px 6px;pointer-events:none}
.function-chart .time{top:20px}
.function-chart .track:before,.function-chart .progress{height:2px;top:15px}
.chart-svg text{paint-order:stroke;stroke:#141b27;stroke-width:3px}
@media(max-height:580px){.function-chart{height:132px}.strip{height:64px}.chip.picked{padding:2px 8px}.values{line-height:15px}.drawer.graph .handle{height:16px}}
.tools button,.tools select{background:#1c2635}.legend{background:#10151fc9;border-radius:8px;padding:3px 6px}.function-chart .time{z-index:1}.function-chart .track{z-index:2}
.tabs .on.secondary{background:#203036;color:#8ab9be}.tabs .on.primary{background:#204446;color:#aefff0}.tabs button{flex:none}.tabs{touch-action:pan-x pan-y}
.stage,.stage.active,.drawer,.drawer.closed,.drawer.laws{touch-action:auto}
.stage canvas,.handle,.equations,.camera-key,.track,.function-chart{touch-action:none;user-select:none;-webkit-touch-callout:none}
.stage canvas{cursor:pointer}
.stage.active canvas{cursor:grab}
.stage.active canvas:active{cursor:grabbing}
.tabs,.strip,.tools{touch-action:pan-x;overscroll-behavior:contain;overflow-y:hidden}
.details,dialog{touch-action:pan-y;overscroll-behavior:contain}
.stage{isolation:isolate;overflow:hidden}
.stage:before{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at center,#47ddc412,transparent 58%,#04091265);opacity:0;transition:opacity .2s}
.stage.active:before{opacity:1}
.stage.active canvas{filter:drop-shadow(0 2px 6px #65e9ce22)}
.frame:has(.stage.active) header,.stage.active .legend{opacity:.74}
.stage.active .tools{animation:appear .18s ease-out}
.rail{right:max(16px,env(safe-area-inset-right));z-index:2}
.rail{--lift:0px;--shift:0px;--stretch:0px;--key:46px;--space:0px;--spring:.31s cubic-bezier(.22,1.42,.42,1);transition:bottom .22s ease}
.rail .camera-key{position:relative;z-index:1;transform:translateY(var(--shift));transition:transform var(--spring),background .18s}
.rail .camera-key.on{box-shadow:0 0 0 1px #7ce6ce80;background:#17433f}
.rail:has(.camera-key.on){bottom:62px;--space:20px;flex-direction:column}
.rail.first:has(.camera-key.on){bottom:23px}
.rail button:not(.camera-key){transform:translateY(calc(var(--lift) - var(--space)));transition:transform var(--spring)}
.exit-lane{pointer-events:none;position:absolute;left:50%;width:2px;margin-left:-1px;bottom:calc(var(--key) / 2 - 35px - var(--stretch));height:calc(70px - var(--lift) + var(--stretch));background:#b4c7cf69;border-radius:2px;transition:height var(--spring),bottom var(--spring),background .16s}
.exit-lane:before,.exit-lane:after{content:"";position:absolute;left:-3px;width:6px;height:6px;border:solid #c5d6ddaa;border-width:1.5px 1.5px 0 0;transform:rotate(-45deg);top:0}
.exit-lane:after{top:auto;bottom:0;transform:rotate(135deg)}
.first .exit-lane{clip-path:inset(-5px -5px calc(35px + var(--stretch)) -5px)}
.ready .exit-lane{background:#96e0cb}
.rail.sliding>*,.drawer.pulling{transition:none}
.stage.active canvas{animation:scene-focus .32s ease-out}
@keyframes scene-focus{from{filter:brightness(1)}38%{filter:brightness(1.23)}to{filter:brightness(1)}}
.drawer{transition:transform .24s ease-out}
.handle{cursor:grab;min-height:26px}
.handle:before{transition:background .16s,width .16s}
.handle:hover:before,.pulling .handle:before{background:#86edd5;width:54px}
@media(max-height:520px){.rail{--key:36px}.rail:has(.camera-key.on){flex-direction:row}.rail:has(.camera-key.on) .exit-lane{left:auto;right:17px}.rail button:not(.camera-key){transform:none}}
@media(prefers-reduced-motion:reduce){.stage.active canvas{animation:none}.stage.active .tools,.drawer:not(.closed){animation:none}.rail,.rail>*,.drawer,.stage:before,.handle:before{transition:none!important}}
.stage.active .tools{z-index:1}
.stage canvas:focus:not(:focus-visible){outline:none}
@media(max-width:480px){.tools{padding:0 10px;gap:4px}.tools button{padding:8px 10px}.tools select{min-width:72px}}
.name{flex:1;min-width:0;overflow-wrap:anywhere}
.frame header .scene-select{min-width:0;max-width:36%}
/* The same dimensions and insets are inherited by the construction header. */
.frame header{flex:none;height:var(--etude-header-height,64px);padding:0 max(var(--etude-header-inset,16px),env(safe-area-inset-right)) 0 max(var(--etude-header-inset,16px),env(safe-area-inset-left))}
.name{font-size:var(--etude-title-size,clamp(16px,3.8vw,22px));line-height:1.2;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.equations{min-width:0;overflow:hidden;font:14px system-ui}
.details{user-select:text;padding:0 12px}
.frame :focus-visible{outline:2px solid var(--a);outline-offset:-2px}
.legend:empty{display:none}
.strip.many{height:104px}.strip{height:86px}.chip{white-space:nowrap}.chip .values{column-gap:9px;font-size:12px}.chip.picked{max-width:85vw;overflow:auto}.legend{max-width:75%;flex-wrap:wrap;gap:6px}
.chart-svg{font:11px system-ui}
.tools button,.tabs button{flex:none}
@media(max-width:420px){.frame header .scene-select{max-width:32%}}
/* Scene coordinates no longer follow the number or height of formulas.
   The collapsed footer reserves a constant area. Expanded descriptions cover
   the bottom of the stage without resizing its canvas; graph mode has its own
   fixed-height layout. */
.frame{--tabs-height:44px;--formula-height:112px;--summary-height:calc(var(--tabs-height) + var(--formula-height));--timeline-height:46px;--law-height:clamp(150px,40dvh,350px);--handle-height:26px;--law-sheet-height:calc(var(--handle-height) + var(--tabs-height) + var(--law-height))}
.name{cursor:default}
.drawer.closed,.drawer.laws{flex:none;height:var(--summary-height)}
/* Compact tiles have their own bounded row above the formulas. */
.tabs{display:grid;grid-template-columns:repeat(var(--context-count,4),minmax(0,1fr));grid-template-rows:minmax(0,1fr);height:var(--tabs-height);min-height:0;align-items:stretch;gap:6px;padding:5px 10px;overflow:hidden;touch-action:manipulation}
.tabs button{display:grid;place-items:center;min-width:0;min-height:0;height:100%;white-space:normal;overflow-wrap:anywhere;font-size:clamp(11px,2.7vw,13px);line-height:1.15;padding:2px 4px;border-radius:12px}
.tabs button.on.primary{background:#204446;color:#aefff0}
.tabs button.context-hint,.tabs button.on.context-hint{box-shadow:inset 0 0 0 2px var(--a)}
@media(any-hover:hover){.frame :is(.tabs button,.chip,.arrow,.equations,.tools button,.rail button,.play):not(:disabled):hover{background:#204446;color:var(--a)}}
/* The reserved formula band never follows the intrinsic math height. */
.drawer.closed{display:grid;grid-template-rows:var(--tabs-height) var(--formula-height)}
.drawer.closed .pager{height:var(--formula-height);min-height:0;padding:0 0 8px}
.drawer.closed .equations{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr);height:100%;min-height:0;padding:4px 0;overflow:visible}
/* Expand over the stage, but keep the same net flex footprint.
   Normal-flow grid rows prevent context buttons from entering the list. */
.drawer.laws{height:var(--law-sheet-height);margin-top:calc(var(--summary-height) - var(--law-sheet-height));display:grid;grid-template-rows:var(--handle-height) var(--tabs-height) minmax(0,1fr);animation:none;background:#141b27;border:0;overflow:hidden;z-index:3}
.drawer.laws .details{min-height:0;max-height:none;padding:8px 12px;overflow-x:hidden;overflow-y:auto}
.drawer.laws .handle{height:100%;min-height:0}
.frame:has(.drawer.laws) .rail{bottom:max(10px,calc(var(--law-sheet-height) + 6px - var(--summary-height)))}
.frame:has(.drawer.laws) .rail:has(.camera-key.on){bottom:max(62px,calc(var(--law-sheet-height) + 58px - var(--summary-height)))}
.drawer.graph .strip,.drawer.graph .strip.many{height:104px;flex:none}
.row{flex:none;height:var(--timeline-height);z-index:4}
@media(max-height:580px){.frame{--law-height:clamp(104px,34dvh,190px)}.drawer.graph .strip,.drawer.graph .strip.many{height:78px}}
`;
