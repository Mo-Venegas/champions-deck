const CDTheme=(()=>{
  /* 6.7.0 / Meta 2.7.0: looks as options. One copy in pokemon/shared, built into the Deck, the phone and Meta.
     Classic is no attribute at all, so Classic is the app exactly as it was built. Every option is a data-t-<key>
     attribute on <html>; the CSS below only matches when one is set. Saved per browser in localStorage
     'champions.theme', so the three apps on one site share it, and other open tabs follow. */
  const KEY='champions.theme';
  /* palettes: page, top bar, section well, card, raised control, line, strong line, accent, text, muted, dim */
  const PAL={
    classic:{bg:'#091116',bg2:'#0c161d',sec:'#0f1b24',card:'#172632',raise:'#1f3342',line:'#223644',line2:'#314a5b',edge:'#1b2c38'},
    graphite:{bg:'#121315',bg2:'#151618',sec:'#17181a',card:'#1d1e21',raise:'#26282c',line:'#2a2c30',line2:'#3a3d42',edge:'#222326',accent:'#3fb6c2',text:'#eef1f4',muted:'#a4abb3',dim:'#767d85'},
    midnight:{bg:'#070b16',bg2:'#0a1020',sec:'#0d1426',card:'#131c33',raise:'#1a2541',line:'#1e2a45',line2:'#2c3b5c',edge:'#172038',accent:'#4cb9e0',text:'#eef3ff',muted:'#a3b2cf',dim:'#717f9c'},
    forest:{bg:'#09110d',bg2:'#0c1611',sec:'#0f1a14',card:'#15241b',raise:'#1d3125',line:'#203528',line2:'#2f4a38',edge:'#18281e',accent:'#4cc2a4',text:'#effaf3',muted:'#a6c2b1',dim:'#728d7d'},
    ember:{bg:'#130e0c',bg2:'#181210',sec:'#1b1412',card:'#241b18',raise:'#2f2420',line:'#352822',line2:'#4a3830',edge:'#2a1f1b',accent:'#e2a04f',text:'#fbf3ee',muted:'#c9b2a6',dim:'#937c71'},
  };
  const HUES=['#e2b04f','#38b8c7','#e8708a','#8b7cf0','#5bd47b','#5a9bf0','#6f8ea5'];
  const FONTS={
    inter:{name:'Inter',body:"'Inter'",disp:"'Inter'",q:'Inter:wght@400;500;600;700;800'},
    plex:{name:'IBM Plex Sans',body:"'IBM Plex Sans'",disp:"'IBM Plex Sans'",q:'IBM+Plex+Sans:wght@400;500;600;700'},
    atkinson:{name:'Atkinson Hyperlegible Next',body:"'Atkinson Hyperlegible Next'",disp:"'Atkinson Hyperlegible Next'",q:'Atkinson+Hyperlegible+Next:wght@400;500;600;700;800'},
    rubik:{name:'Rubik',body:"'Rubik'",disp:"'Rubik'",q:'Rubik:wght@400;500;600;700;800'},
    grotesk:{name:'Space Grotesk',body:"'Space Grotesk'",disp:"'Space Grotesk'",q:'Space+Grotesk:wght@400;500;600;700'},
    chakra:{name:'Chakra Petch titles',body:"'Plus Jakarta Sans'",disp:"'Chakra Petch'",q:'Chakra+Petch:wght@500;600;700'},
  };
  const OPTS=[
    {k:'pal',name:'Palette',d:'The colours of the page, sections and cards.',v:[['','Classic'],['graphite','Graphite'],['midnight','Midnight'],['forest','Forest'],['ember','Ember']]},
    {k:'surf',name:'Surfaces',d:'Solid: sections sit back, cards come forward, lines are solid. Flat: no fills or shadows.',v:[['','Classic'],['solid','Solid'],['flat','Flat']]},
    {k:'head',name:'Section headers',d:'Classic: a filled strip in the section’s colour, darker under the title. Band: full colour with the title on a dark chip.',v:[['','Classic'],['band','Band'],['tint','Tint'],['rule','Rule'],['plain','Plain']]},
    {k:'hue',name:'Section colour',d:'What colour a header takes: by what the section is about, the accent, or grey.',v:[['','By section'],['one','Accent'],['slate','Grey']]},
    {k:'btn',name:'Buttons',d:'Square: 5 px corners on a solid fill, no pills.',v:[['','Classic'],['square','Square'],['outline','Outline'],['pill','Pill']]},
    {k:'on',name:'On and selected',d:'Glow: a see-through tint of the accent with a fine outline.',v:[['','Classic'],['glow','Glow'],['solid','Solid'],['under','Underline']]},
    {k:'corner',name:'Corners',d:'Sections and cards.',v:[['','Classic'],['square','Square'],['sharp','Sharp'],['round','Round']]},
    {k:'cards',name:'Cards',d:'Tidy: bigger pictures, types in one even row.',v:[['','Classic'],['tidy','Tidy']]},
    {k:'type',name:'Type',d:'Fit: weights stop at 600, Title Case labels, numbers line up.',v:[['','Classic'],['fit','Fit']]},
    {k:'font',name:'Font',d:'Loaded from Google Fonts the first time you pick it.',v:[['','Classic'],...Object.entries(FONTS).map(([k,f])=>[k,f.name])]},
    {k:'bg',name:'Background',d:'Behind everything.',v:[['','Classic'],['plain','Plain'],['spot','Spotlight'],['dots','Dots'],['grid','Grid']]},
  ];
  const PRESETS=[
    {id:'classic',name:'Classic',d:'The apps as built',o:{}},
    {id:'banded',name:'Banded',d:'Filled bands, solid layers, square buttons, the glow',o:{cards:'tidy',surf:'solid',head:'band',btn:'square',on:'glow',corner:'square',type:'fit',bg:'plain'}},
    {id:'night',name:'Night Room',d:'Banded on graphite',o:{cards:'tidy',pal:'graphite',surf:'solid',head:'band',btn:'square',on:'glow',corner:'square',type:'fit',bg:'plain'}},
    {id:'midnight',name:'Midnight',d:'Deep navy, tinted headers, outline buttons',o:{pal:'midnight',surf:'solid',head:'tint',btn:'outline',on:'glow',corner:'square',bg:'spot'}},
    {id:'forest',name:'Forest',d:'Green dark, bands, dotted page',o:{cards:'tidy',pal:'forest',surf:'solid',head:'band',btn:'square',on:'solid',corner:'square',bg:'dots',font:'rubik'}},
    {id:'ember',name:'Ember',d:'Warm dark, rules under titles, Plex',o:{cards:'tidy',pal:'ember',surf:'solid',head:'rule',btn:'square',on:'solid',corner:'square',type:'fit',bg:'plain',font:'plex'}},
    {id:'arcade',name:'Arcade',d:'Sharp corners, grid page, game titles',o:{cards:'tidy',surf:'solid',head:'band',btn:'square',on:'glow',corner:'sharp',bg:'grid',font:'chakra'}},
    {id:'soft',name:'Soft',d:'Round corners, flat, pill buttons',o:{surf:'flat',head:'tint',btn:'pill',on:'glow',corner:'round',bg:'spot',font:'rubik'}},
    {id:'quiet',name:'Quiet',d:'Flat and grey, colour only where it counts',o:{surf:'flat',head:'rule',hue:'slate',btn:'outline',on:'under',type:'fit',bg:'plain',font:'inter'}},
    {id:'clear',name:'Clear',d:'Easiest to read: Atkinson, solid states',o:{cards:'tidy',surf:'solid',head:'band',hue:'slate',btn:'square',on:'solid',corner:'square',type:'fit',bg:'plain',font:'atkinson'}},
  ];
  /* what each app calls its parts */
  const APP={
    desktop:{act:'[data-action]',scroll:'.scrollBox,.deckBody,.rfList,.panelBody,.matchBox>div',layer:'.modalCard',tip:'#dataTip',field:'input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea',head:'th',well:'',sec:'.panel,.deckBox,.modalCard',inset:'',bleed:'.deckHead,.panel>.panelHead:first-child,.panel>.driveHeadV58:first-child,.teamCardPanel>.teamHead',loose:'.panel>.label:first-child',title:'.panelHead>.label,.deckHead>.label,.teamHead>.label,.driveHeadV58>.label',
      card:'.teamSlot,.toolCard,.mvCard,.learnCard,.champTile,.dmgCard,.sectionCard,.statMiniCardV29,.statCard,.checkItem,.miniPanel,.typeScore,.compareSlot',cardImg:'.monCard,.compactCard',
      btn:'.btn,.ftog,.btSegBtn,.btTab,.btSideTab,.nav button,.fTag',chip:'.chip,.tag,.countPill',
      on:'.btn.on,.ftog.on,.btSegBtn.on,.btTab.on,.btSideTab.on,.nav button.on,.suiteApp.here',top:'.topbar',heavy:'.btn,.label,.nav button,.ftog,.btSegBtn,.chip,.tag,h1,h2,h3,b,strong,th',
      brand:'.brandRow h1',nav:'.nav button',navOn:'.nav button.on',panel:''},
    meta:{act:'[data-action]',scroll:'.dpBody,.ovBoxTiles,.panelBody,.tbl,.tileGrid',layer:'.modalCard,.pop',tip:'#tip',field:'input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea',head:'th',well:'.fmStrip',sec:'.panel,.dp,.fam,.fmReg',inset:'',bleed:'.panelHead,.dpHead,.famHead,.fmReg>summary',title:'.panelHead>.label,.dpHead>h3,.famHead>b,.fmRegName',
      card:'.tile,.evCard,.srcCard,.tCard',cardImg:'',
      btn:'.btn,.nav button,.ftog,.btSegBtn,.subBtn,.formBtn,.dpTab,.dataPill,.scopeChip',chip:'.chip',
      on:'.nav button.on,.btn.on,.ftog.on,.btSegBtn.on,.subBtn.on,.formBtn.on,.dpTab.on,.tile.on,.suiteApp.here',top:'.topbar',heavy:'.btn,.label,.nav button,.chip,h1,h2,h3,b,strong,th',
      brand:'.topbar .suiteHere h1',nav:'.nav button',navOn:'.nav button.on',panel:'.panel,.dp'},
    mobile:{field:'input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea',well:'.xsBar',sec:'.card,.hSec',inset:'',bleed:'.band,.hSec>.hHead',title:'.band h2,.hSec>.hHead h2',
      card:'.mon,.tile,.nTile,.pTile,.tBox',cardImg:'',
      btn:'.btn,.pill,.seg button,.scopeSw button,.guideBtn,.cloudBtn,.exTabs button',chip:'.chip,.tp',
      on:'.seg button[aria-pressed=true],.pill.on,.tile.on,.nTile.on,.mon.sel,nav.tabs button[aria-current=page]',top:'.bar,nav.tabs,.topbar',heavy:'.btn,.pill,.seg button,h1,h2,h3,b,strong,th,.lbl'},
    /* Match Extract 0.7.0 on the website (its own page, /extract/app.html) */
    extract:{layer:'.modal',field:'input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea',head:'th',well:'',sec:'.panel',inset:'.ph:not(.panel>.ph:first-child)',bleed:'.panel>.ph:first-child',title:'.ph>.label',
      card:'.mcard,.rec,.libItem,.slot,.syncRow',cardImg:'',btn:'.btn,#nav button,.seg button',chip:'.countPill,.pill',
      on:'#nav button.on,.seg button.on,.btn.on,.suiteApp.here',top:'.top',heavy:'.btn,.label,#nav button,.seg button,h1,h2,h3,b,strong,th',
      brand:'.top .suiteHere h1',nav:'#nav button',navOn:'#nav button.on',panel:'.panel'},
    hub:{sec:'.card',inset:'',bleed:'.band',title:'.band .name',card:'',cardImg:'',btn:'.btn',chip:'',on:'',top:'',heavy:'h1,h2,h3,b,strong,.btn'},
  };
  let app='desktop',st={p:'classic',o:{},f:''},styleEl=null,menu=null,page=null,anchor=null,raf=0;
  const root=document.documentElement;
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

  function css(){
    const A=APP[app];
    /* html[data-t-x="v"][data-cdt] beats the apps' own class rules without the important flag */
    const P=(cond,sel)=>sel.split(',').filter(s=>s.trim()).map(s=>`html${cond}[data-cdt] ${s.trim()}`).join(',');
    const R=(cond,sel,decl)=>sel?`${P(cond,sel)}{${decl}}\n`:'';
    let c='[data-cdt-act]:focus-visible,[data-cdt-kb]:focus-visible{outline:2px solid var(--accent,#38b8c7);outline-offset:2px}html{--vwu:calc(1vw / var(--zf,1));--vhu:calc(1vh / var(--zf,1));--dvhu:calc(1dvh / var(--zf,1));--svhu:calc(1svh / var(--zf,1))}\n';
    /* ===== One look for the suite (Deck 8.1.0, Meta 3.9.0, Match Extract 1.2.0) =====
       the owner, 2026-12-11, on Match Extract beside the Deck: "the headers are pretty different, different sizes and placings of
       text and overall coloring of the pages, and I just want to make sure all three apps/pages normalize those and have
       consistent design and theming throughout". Earlier (2026-12-07): "I kind of like the color filled sections better".
       The Deck's measures are the suite's: these rules hold in every app, and every Theme option still overrides them
       (its rules carry one more attribute). Each app names its parts in APP (brand, nav, navOn, panel). */
    if(app==='desktop'||app==='meta'||app==='extract'){   /* the phone and the Hub keep their own bars and bands */
      /* 2026-12-12 - The owner: the Saved Teams list scrolled with "this low-refresh feel". Measured in Firefox (his browser): the
         blur behind this bar is recomputed on every frame of ANY scroll on the page, 125 ms a frame in the list against
         22 ms without it. The bar is 94% opaque, so the blur was barely visible; it is a solid 97% now, in every app */
      c+=R('',A.top,'min-height:50px;box-sizing:border-box;padding-top:6px;padding-bottom:5px;padding-left:18px;padding-right:18px;background:rgba(9,17,22,.97);background-image:none;-webkit-backdrop-filter:none;backdrop-filter:none;border-bottom:1px solid var(--line);box-shadow:0 14px 40px rgba(0,0,0,.28)');
      c+=R('',A.brand,'font-family:var(--font-display);font-size:19px;font-weight:800;line-height:1;letter-spacing:0;margin:0');
      c+=R('',A.nav,'font-size:12px;font-weight:700;padding:8px 10px;border-radius:10px;border:1px solid var(--line);background:rgba(255,255,255,.043);background-image:none;color:var(--muted);line-height:normal');
      c+=R('',A.navOn,'background:linear-gradient(90deg,rgba(56,184,199,.18),rgba(215,163,77,.12));border-color:rgba(56,184,199,.42);color:var(--text)');
      /* one logo size: 38 px, Meta's and Extract's (The owner, 2026-12-11: "take their logo size and merge it into the Builder
         header size"; the Deck's own default went from 30 to 38), in the Builder's 50 px bar (6 px above, 5 px and the
         line below); the app switcher at the Builder's size (20 px icons, 26 px buttons, 30 px box) */
      c+='html[data-cdt] .suiteOthers{padding:1px 2px;margin-left:4px}html[data-cdt] .suiteOthers .suiteIcon{width:20px;height:20px}html[data-cdt] .suiteOthers .suiteApp{padding:3px 4px}html[data-cdt] .suiteOthers .suiteApp.here{padding:3px 5px}\n';
      c+='html[data-cdt] .cdt-btn{height:30px;padding:0 10px;border-radius:10px;font-size:12px;font-weight:700;color:var(--text);background:rgba(255,255,255,.055);border:1px solid var(--line)}\n';
      /* W(): at the strength of one class (html[data-cdt] :where(...)), so they beat the apps' base rules but an app's own
         special cases (a section set inside a pane, a denser section) still win */
      const W=sel=>sel?sel.split(',').filter(x=>x.trim()).map(x=>`:where(${x.trim()})`).join(','):'';
      /* sections: the Deck's fill, corners and shadow (the Deck is the measure, so it has no rule here) */
      c+=R('',W(A.panel),'background:linear-gradient(180deg,rgba(27,46,59,.92),rgba(17,30,39,.92));border:1px solid var(--line);border-radius:14px;box-shadow:0 24px 90px rgba(0,0,0,.42)');
      /* section headers: full-width bands at the top of the section in every app. --th-pad is the section's own padding
         (set by each app where it has one), so the band reaches its edges; 44 px tall, the title in the body font */
      c+=R('',W(A.bleed),'margin:calc(-1 * var(--th-pad,0px)) calc(-1 * var(--th-pad,0px)) calc(.75 * var(--th-pad,0px));padding:6px 14px;min-height:44px;display:flex;align-items:center;box-sizing:border-box');
      c+=R('',W(A.loose),'margin:calc(-1 * var(--th-pad,0px)) calc(-1 * var(--th-pad,0px)) calc(.75 * var(--th-pad,0px));padding:6px 14px;min-height:44px;display:flex;align-items:center;gap:8px;box-sizing:border-box');
      c+=R('',W([A.title,A.loose].filter(Boolean).join(',')),'font-family:var(--font);font-size:15px;font-weight:700;text-transform:none;letter-spacing:0');
      /* 2026-12-12 - The owner: "Not a fan of the Team header being a weird card instead of the full colored header like the others".
         The Team Builder's .teamHead was the one 'inset' header (a rounded card inside its section); it is a band now, two
         rows tall because it holds the team and profile controls */
      /* 2026-12-12 - The owner: "Some of the labels are off-place in their headers like Browse the Pool if you could look at and test
         every header". Bands were 29 to 48 px tall depending on what sat in them, so titles side by side sat at different
         heights. Every band is 44 px now (the Deck's rule said 40 and won over the 44 above), and a field or button in a band
         is at most 31 px (31 + 12 padding + 1 border) so it cannot stretch one */
      c+=R('',W(A.bleed).split(',').map(x=>x+' :where(input,select,.btn,summary)').join(','),'max-height:31px;box-sizing:border-box');
    }
    /* palettes: the apps' own variables plus the theme's (--th-*) */
    for(const [k,p] of Object.entries(PAL)){
      const v=`--th-bg:${p.bg};--th-bg2:${p.bg2};--th-sec:${p.sec};--th-card:${p.card};--th-raise:${p.raise};--th-line:${p.line};--th-line2:${p.line2};--th-edge:${p.edge};`;
      if(k==='classic'){c+=`html[data-cdt]{${v}--th-hue:#6f8ea5}\n`;continue;}
      c+=`html[data-t-pal="${k}"][data-cdt]{${v}--bg:${p.bg};--bg2:${p.bg2};--panel:${p.card};--panel2:${p.raise};--panel3:${p.line2};--sec:${p.sec};--edgeS:${p.edge};`+
        `--line:${p.line};--line2:${p.line2};--accent:${p.accent};--text:${p.text};--muted:${p.muted};--dim:${p.dim};--fg:${p.text}}\n`;
    }
    /* a palette needs solid parts, or the apps' built-in teal glass shows through */
    const solid=':is([data-t-pal],[data-t-surf="solid"])';
    c+=R(solid,'body','background:var(--th-bg)');
    c+=R(solid,A.top,'background:var(--th-bg2);background-image:none');
    c+='html:is([data-t-pal],[data-t-surf="solid"])[data-cdt]{--th-topbar:color-mix(in srgb,var(--th-bg2) 94%,transparent)}\n';
    c+=R(solid,A.sec,'background:var(--th-sec);background-image:none;border-color:var(--th-edge);box-shadow:none');
    c+=R(solid,A.sec.split(',').map(s=>s+':before').join(','),'display:none');
    c+=R(solid,A.card,'background:var(--th-card);background-image:none;border-color:var(--th-line)');
    c+=R(solid,A.cardImg,'background-color:var(--th-card);border-color:var(--th-line)');
    c+='html[data-t-surf="solid"][data-cdt]{--line:var(--th-line);--line2:var(--th-line2)}\n';
    c+=R('[data-t-surf="flat"]',A.sec,'background:transparent;background-image:none;box-shadow:none;border-color:var(--line)');
    c+=R('[data-t-surf="flat"]',A.sec.split(',').map(s=>s+':before').join(','),'display:none');
    c+=R('[data-t-surf="flat"]',A.card,'background:rgba(255,255,255,.025);background-image:none;box-shadow:none');
    c+=R('[data-t-surf="flat"]',A.top,'box-shadow:none;border-bottom:1px solid var(--line)');
    /* 7.0.0 - The owner's screenshot of Soft (2026-12-06): Flat made the desktop's pop-up window see-through, because the
       window is also a section. Rule: anything that floats over the page (windows, pop-overs, tips) is always opaque,
       whatever Surfaces says, and takes the palette's colours like the sections do. Flat means no fills on the page,
       never a window you can read the page through. */
    const lay=':is([data-t-pal],[data-t-surf])';
    c+='html:is([data-t-pal],[data-t-surf])[data-cdt]{--th-layer:var(--th-sec)}\n';
    /* 7.0.0, found by the theme audit (a part whose fill is the same under a palette as under Classic was missed):
       text fields sink into the page, table headers sit at card level, scroll tracks at the page's second colour */
    c+=R('[data-t-pal]',A.field,'background-color:color-mix(in srgb,var(--th-bg) 75%,transparent);border-color:var(--th-line2)');
    c+=R('[data-t-pal]',A.head,'background-color:var(--th-card)');
    c+=R('[data-t-pal]',A.well,'background-color:var(--th-bg2)');
    c+=R(lay,A.layer,'background:var(--th-sec);background-image:none;border-color:var(--th-edge)');
    c+=R(lay,A.tip,'background:var(--th-card);background-image:none;border-color:var(--th-line2)');
    /* section colour: set per header by mark() from what the section is about */
    /* the Hub and the phone keep each section's colour in --hue; the Theme's bands read it from there */
    if(app==='hub')c+='html[data-cdt] .card{--th-hue:var(--hue)}\n';
    if(app==='mobile')c+='html[data-cdt] :is(.card,.hSec,.band){--th-hue:var(--hue,#6f8ea5)}\n';
    /* 7.6.0: a section's whole body gets its header's hue too (Strategies tints its cards with it) */
    HUES.forEach((h,i)=>{c+=`html[data-cdt] [data-th-h="${i}"],html[data-cdt] :has(>[data-th-h="${i}"]){--th-hue:${h}}\n`;});
    c+=R('[data-t-hue="one"]','[data-th-h],.band,.hSec,.card','--th-hue:var(--accent);--hue:var(--accent)');
    c+=R('[data-t-hue="slate"]','[data-th-h],.band,.hSec,.card','--th-hue:#6f8ea5;--hue:#6f8ea5');
    /* headers */
    const H=[A.inset,A.bleed].filter(Boolean).join(',');
    const chip='background:rgba(0,0,0,.24);color:#fff;padding:3px 9px;border-radius:4px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.08);text-transform:none;letter-spacing:0;font-size:14px;line-height:1.35;margin:0';
    /* 7.6.0 - The owner, 2026-12-07: "give Classic the filled headers but then also like gradient them to be darker at the labels as
       their legibility fix instead of having backdrops for the labels ... the reverse of soft but then the gradient wouldn't go
       as dark". Classic (no Section headers option) is now a filled strip in the section's colour, darkest under the title on
       the left and full colour on the right; the title sits on it with no chip. The left stop stays a clear colour, never
       near-black or see-through. White text keeps 7:1 or more on the darkest stop and 4.5:1 on the brightest. */
    const fade='linear-gradient(90deg,color-mix(in srgb,var(--th-hue) 24%,var(--th-sec)) 0%,color-mix(in srgb,var(--th-hue) 32%,var(--th-sec)) 40%,color-mix(in srgb,var(--th-hue) 50%,var(--th-sec)) 100%)';
    const FD=':not([data-t-head])';
    c+=R(FD,A.inset,`background:${fade};border-radius:6px;padding:6px 8px 6px 10px;border-bottom:0;margin-bottom:12px;min-height:40px;box-shadow:inset 0 1px 0 rgba(255,255,255,.06)`);
    c+=R(FD,A.bleed,`background:${fade};border-radius:inherit;border-bottom-left-radius:0;border-bottom-right-radius:0;border-bottom:1px solid color-mix(in srgb,var(--th-hue) 30%,#000);min-height:44px`);
    c+=R(FD,A.title,'background:none;box-shadow:none;color:#fff;text-transform:none;letter-spacing:0;font-size:15px;font-weight:700;line-height:1.35;text-shadow:0 1px 2px rgba(0,0,0,.35)');
    c+=R(FD,A.loose,`background:${fade};color:#fff;border-radius:inherit;border-bottom-left-radius:0;border-bottom-right-radius:0;border-bottom:1px solid color-mix(in srgb,var(--th-hue) 30%,#000);text-transform:none;letter-spacing:0;font-size:15px`);
    c+=R(FD,H.split(',').map(s=>s+' .btn,'+s+' select,'+s+' input').join(','),'background:rgba(0,0,0,.22);border-color:rgba(255,255,255,.16);color:#fff');
    c+=R('[data-t-head="band"]',A.inset,'background:color-mix(in srgb,var(--th-hue) 46%,var(--th-sec));border-radius:6px;padding:6px 8px 6px 6px;border-bottom:0;margin-bottom:12px;min-height:40px');
    c+=R('[data-t-head="band"]',A.bleed,'background:color-mix(in srgb,var(--th-hue) 46%,var(--th-sec));border-radius:inherit;border-bottom-left-radius:0;border-bottom-right-radius:0;border-bottom:1px solid color-mix(in srgb,var(--th-hue) 30%,#000);min-height:44px');
    c+=R('[data-t-head="band"]',A.title,chip+';justify-self:start;width:max-content;max-width:100%;flex:0 0 auto;white-space:nowrap;overflow:hidden;text-overflow:ellipsis');
    /* 7.0.0 (The owner: "the title backdrop for Type Map doesn't fit right"): a title chip is as wide as its words. flex:0 1 auto
       beats a fixed width a page gave its title (the Team Builder's 152 px, so the tabs don't move), which painted an empty chip */
    c+=R('[data-t-head="band"]',A.loose,'background:color-mix(in srgb,var(--th-hue) 46%,var(--th-sec));color:#fff;border-radius:inherit;border-bottom-left-radius:0;border-bottom-right-radius:0;border-bottom:1px solid color-mix(in srgb,var(--th-hue) 30%,#000);text-transform:none;letter-spacing:0;font-size:14px');
    c+=R('[data-t-head="tint"]',A.loose,'background:linear-gradient(90deg,color-mix(in srgb,var(--th-hue) 26%,transparent),transparent 75%);color:color-mix(in srgb,var(--th-hue) 35%,#fff);border-radius:inherit;border-bottom-left-radius:0;border-bottom-right-radius:0;border-bottom:1px solid color-mix(in srgb,var(--th-hue) 45%,transparent);text-transform:none;letter-spacing:0');
    c+=R('[data-t-head="rule"]',A.loose,'border-bottom:2px solid color-mix(in srgb,var(--th-hue) 80%,transparent);color:color-mix(in srgb,var(--th-hue) 45%,#fff);text-transform:none;letter-spacing:0');
    c+=R('[data-t-head="band"]',H.split(',').map(s=>s+' .btn,'+s+' select,'+s+' input').join(','),'background:rgba(0,0,0,.2);border-color:rgba(255,255,255,.16);color:#fff');
    c+=R('[data-t-head="tint"]',H,'background:linear-gradient(90deg,color-mix(in srgb,var(--th-hue) 26%,transparent),transparent 75%);border-bottom:1px solid color-mix(in srgb,var(--th-hue) 45%,transparent);border-radius:inherit;border-bottom-left-radius:0;border-bottom-right-radius:0');
    c+=R('[data-t-head="tint"]',A.inset,'border-radius:6px;padding:6px 8px;margin-bottom:12px');
    c+=R('[data-t-head="tint"]',A.title,'background:none;color:color-mix(in srgb,var(--th-hue) 35%,#fff);text-transform:none;letter-spacing:0');
    c+=R('[data-t-head="rule"]',H,'background:none;border-bottom:2px solid color-mix(in srgb,var(--th-hue) 80%,transparent);box-shadow:none;border-radius:0');
    c+=R('[data-t-head="rule"]',A.title,'background:none;color:color-mix(in srgb,var(--th-hue) 45%,#fff);padding-left:0;padding-right:0;text-transform:none;letter-spacing:0');
    c+=R('[data-t-head="plain"]',H,'background:none;border-bottom:1px solid var(--line);box-shadow:none;border-radius:0');
    c+=R('[data-t-head="plain"]',A.title,'background:none;color:var(--text);padding-left:0;padding-right:0');
    c+=R(':is([data-t-head="rule"],[data-t-head="plain"],[data-t-head="tint"])','.band .pill,.band .btn,.hSec>.hHead .pill,.band .cnt,.hSec>.hHead .cnt,.band .sub,.hSec>.hHead .sub','background:var(--th-raise);color:var(--text)');
    /* buttons; --th-btnr reaches the desktop's few corner rules that carry the important flag */
    c+='html[data-t-btn="square"][data-cdt],html[data-t-btn="outline"][data-cdt]{--th-btnr:5px}html[data-t-btn="pill"][data-cdt]{--th-btnr:999px}\n';
    c+=R('[data-t-btn="square"]',A.btn,'border-radius:5px;background-color:var(--th-raise);background-image:none;border-color:var(--th-line2);font-weight:600');
    c+=R('[data-t-btn="square"]',A.chip,'border-radius:4px');
    c+=R('[data-t-btn="outline"]',A.btn,'border-radius:5px;background:transparent;background-image:none;border:1px solid color-mix(in srgb,var(--accent) 35%,var(--th-line2));font-weight:600');
    c+=R('[data-t-btn="outline"]',A.chip,'border-radius:4px;background:transparent');
    c+=R('[data-t-btn="pill"]',A.btn+','+A.chip,'border-radius:999px');
    /* on and selected */
    c+=R('[data-t-on="glow"]',A.on,'background:color-mix(in srgb,var(--accent) 16%,transparent);background-image:none;border-color:color-mix(in srgb,var(--accent) 70%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--accent) 30%,transparent),0 0 14px color-mix(in srgb,var(--accent) 26%,transparent);color:#fff');
    c+=R('[data-t-on="solid"]',A.on,'background:var(--accent);background-image:none;border-color:var(--accent);box-shadow:none;color:#06131b');
    c+=R('[data-t-on="under"]',A.on,'background:transparent;background-image:none;border-color:transparent;box-shadow:inset 0 -2px 0 var(--accent);color:var(--text);border-radius:0');
    /* corners. 7.0.0: the desktop's own corner sizes are tokens now (12, 14 and 18 px read --th-cardr, 10 px reads
       --th-tiler, with the old size as the fallback), so Classic is unchanged and a corner option reaches every
       card and tile, not only the ones listed here. The audit (plans/theme-audit) found 13 kinds the list missed. */
    const rr=(cond,s,cd)=>R(cond,A.sec,`border-radius:${s}px;--r:${s}px;--r4:${s}px;--r-panel:${s}px`)+R(cond,A.card+(A.cardImg?','+A.cardImg:''),`border-radius:${cd}px`);
    c+=rr('[data-t-corner="square"]',8,6)+rr('[data-t-corner="sharp"]',2,2)+rr('[data-t-corner="round"]',20,14);
    c+='html[data-t-corner="square"][data-cdt]{--th-secr:8px;--th-cardr:6px;--th-tiler:5px}html[data-t-corner="sharp"][data-cdt]{--th-secr:2px;--th-cardr:2px;--th-tiler:2px}html[data-t-corner="round"][data-cdt]{--th-secr:20px;--th-cardr:14px;--th-tiler:12px}\n';
    /* square and sharp corners: no soft edge left to say "card", so the line says it */
    const sq=':is([data-t-corner="square"],[data-t-corner="sharp"])';
    c+=R(sq,A.sec,'border-color:color-mix(in srgb,var(--text,#f4f9ff) 14%,var(--th-sec));border-style:solid');
    c+=R(sq,A.card+(A.cardImg?','+A.cardImg:''),'border-color:color-mix(in srgb,var(--text,#f4f9ff) 18%,var(--th-card))');
    /* round corners: the band's title keeps clear of the curve */
    c+=R('[data-t-corner="round"]',A.bleed,'padding-left:16px;padding-right:16px');
    c+=R('[data-t-corner="round"]',A.inset,'border-radius:12px;padding:8px 12px');
    c+=R('[data-t-corner="round"]',A.title,'border-radius:8px');
    /* type */
    c+=R('[data-t-type="fit"]','body','font-variant-numeric:tabular-nums');
    c+=R('[data-t-type="fit"]',A.heavy,'font-weight:600');
    c+=R('[data-t-type="fit"]','.label,.lbl','text-transform:none;letter-spacing:.01em');
    /* cards: Tidy. The picture fills the card's middle, the types sit in a fixed two-slot column of one width, so a
       single type lines up with the first of two and the role tags start at the same height on every card. The
       desktop's own container steps (short or narrow cards) still win, one size up. */
    if(app==='desktop'){
      const T='html[data-t-cards="tidy"][data-cdt] ';
      /* 7.6.0: the picture's height comes from the card's middle (desktop, 100cqh), so Tidy only sets widths now */
      c+=`${T}.compactCard .ccMid{--ccSpriteW:120px;--ccImgW:116px;gap:10px}
${T}.compactCard .ccMid .spriteStage{background:radial-gradient(circle at 50% 58%,rgba(255,255,255,.07),transparent 70%)}
${T}.compactCard .ccTypes{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:18px 18px auto;min-width:0;gap:4px;align-content:center;align-self:center;padding-top:0;flex:1 1 auto}
${T}.compactCard .ccTypes>.typeBadge{display:flex;width:100%;max-width:100px;box-sizing:border-box;justify-content:flex-start;margin:0}
${T}.compactCard .ccTags{grid-row:3;grid-column:1/-1;margin-top:2px}
${T}.compactCard .ccTags .tag{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@container (max-height:78px){${T}.compactCard .ccTypes{display:flex;grid-template-rows:none}}
@container (max-width:225px){${T}.compactCard .ccMid{--ccSpriteW:76px;--ccImgW:74px}}
@container (max-width:190px){${T}.compactCard .ccMid{--ccSpriteW:72px;--ccImgW:70px}}
@container (max-width:130px){${T}.compactCard .ccMid{--ccSpriteW:50px;--ccImgW:48px}}
`;
    }
    /* fonts */
    for(const [k,f] of Object.entries(FONTS)){
      const b=`${f.body},system-ui,sans-serif`,d=`${f.disp},${f.body},system-ui,sans-serif`;
      c+=`html[data-t-font="${k}"][data-cdt]{--font:${b};--font-display:${d};--f:${b};--fd:${d};--body:${b};--display:${d}}\n`;
      c+=R(`[data-t-font="${k}"]`,'h1,h2,h3,.pageHead h2,.deckHeadline h2',`font-family:${d}`);
    }
    /* background */
    c+=R('[data-t-bg="plain"]','body','background:var(--th-bg,var(--bg))');
    c+=R('[data-t-bg="spot"]','body','background:radial-gradient(ellipse 80% 50% at 50% -8%,color-mix(in srgb,var(--accent) 16%,transparent),transparent 70%),var(--th-bg,var(--bg))');
    c+=R('[data-t-bg="dots"]','body','background:radial-gradient(rgba(255,255,255,.07) 1px,transparent 1.4px) 0 0/18px 18px,var(--th-bg,var(--bg))');
    c+=R('[data-t-bg="grid"]','body','background:linear-gradient(rgba(255,255,255,.035) 1px,transparent 1px) 0 0/32px 32px,linear-gradient(90deg,rgba(255,255,255,.035) 1px,transparent 1px) 0 0/32px 32px,var(--th-bg,var(--bg))');
    /* the theme's own controls */
    c+=`.cdt-btn{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.cdt-btn svg{width:15px;height:15px;flex:0 0 auto}
.cdt-menu,.cdt-page{--c-bg:var(--th-bg2,#0c161d);--c-sec:var(--th-sec,#0f1b24);--c-card:var(--th-card,#172632);--c-line:var(--th-line,#223644);--c-line2:var(--th-line2,#314a5b);
  font-family:var(--font,var(--f,system-ui));color:var(--text,#f4f9ff);font-size:13px;line-height:1.35;font-variant-numeric:tabular-nums;z-index:2147483000}
.cdt-menu{position:fixed;width:320px;max-height:min(600px,calc(calc(100*var(--vhu,1vh)) - 80px));overflow:auto;overscroll-behavior:contain;padding:0 6px 6px;border-radius:8px;background:var(--c-bg);border:1px solid var(--c-line2);box-shadow:0 0 0 1px rgba(0,0,0,.5),0 18px 48px rgba(0,0,0,.55)}
.cdt-top{position:sticky;top:0;z-index:1;display:flex;align-items:center;gap:10px;margin:0 -6px 4px;padding:8px 8px 8px 12px;background:var(--c-sec);border-bottom:1px solid var(--c-line)}
.cdt-cur{flex:1 1 auto;min-width:0}.cdt-cur small{display:block;font-size:11px;color:var(--muted,#a9bccf)}.cdt-cur b{display:block;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cdt-go{display:inline-flex;align-items:center;gap:6px;flex:0 0 auto;padding:7px 10px;min-height:32px;border-radius:5px;border:1px solid color-mix(in srgb,var(--accent,#38b8c7) 60%,transparent);background:color-mix(in srgb,var(--accent,#38b8c7) 14%,var(--c-card));color:inherit;font:inherit;font-weight:600;cursor:pointer;white-space:nowrap}
.cdt-go svg{width:15px;height:15px}
.cdt-go:hover{border-color:var(--accent,#38b8c7)}
.cdt-fold{display:flex;align-items:center;gap:6px;width:100%;padding:8px 6px;border:0;background:none;color:var(--muted,#a9bccf);font:inherit;font-size:12px;font-weight:600;cursor:pointer;text-align:left}
.cdt-fold span:first-of-type{color:var(--text,#fff)}
.cdt-fold .cdt-n{margin-left:auto;padding:1px 7px;border-radius:4px;background:var(--c-card);font-size:11px}
.cdt-chev{width:14px;height:14px;transition:transform .12s}.cdt-fold[aria-expanded=false] .cdt-chev{transform:rotate(-90deg)}
.cdt-sec>.cdt-fold{padding:0 0 6px;font-size:13px}
.cdt-list{padding:0 0 4px}
.cdt-item{display:flex;align-items:center;gap:10px;width:100%;padding:7px 8px;border:1px solid transparent;border-radius:6px;background:none;color:inherit;text-align:left;font:inherit;cursor:pointer}
.cdt-item:hover{background:var(--c-card)}
.cdt-item.on{background:color-mix(in srgb,var(--accent,#38b8c7) 14%,transparent);border-color:color-mix(in srgb,var(--accent,#38b8c7) 60%,transparent)}
.cdt-item b{display:block;font-weight:600;font-size:13px}.cdt-item small{display:block;color:var(--muted,#a9bccf);font-size:11.5px;margin-top:1px}
.cdt-plus{display:grid;place-items:center;width:30px;height:30px;border-radius:5px;border:1px dashed var(--c-line2);font-size:16px;flex:0 0 auto}
.cdt-empty{margin:2px 8px 8px;color:var(--muted,#a9bccf);font-size:12px}
.cdt-sw{display:grid;grid-template-columns:repeat(2,12px);grid-template-rows:repeat(2,12px);gap:2px;flex:0 0 auto;padding:3px;border-radius:5px;outline:1px solid rgba(255,255,255,.14)}
.cdt-sw i{display:block;border-radius:2px}
.cdt-mine{display:flex;flex-direction:column;gap:4px;margin:0 0 8px}
.cdt-mrow{display:flex;align-items:center;gap:4px;padding:2px;border-radius:6px;background:var(--c-card);border:1px solid var(--c-line)}
.cdt-mrow.on{border-color:color-mix(in srgb,var(--accent,#38b8c7) 70%,transparent);background:color-mix(in srgb,var(--accent,#38b8c7) 12%,var(--c-card))}
.cdt-mrow .cdt-item{flex:1 1 auto;min-width:0;border:0;background:none;padding:5px 6px}
.cdt-mrow .cdt-item b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cdt-mrow>.cdt-sw{margin-left:6px}.cdt-tn{flex:1 1 auto;min-width:0;padding:0 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cdt-sm{flex:0 0 auto;padding:5px 9px;min-height:30px;border-radius:5px;border:1px solid var(--c-line2);background:var(--c-bg);color:inherit;font:inherit;font-size:12px;font-weight:600;cursor:pointer}
.cdt-sm.acc{border-color:var(--accent,#38b8c7);background:color-mix(in srgb,var(--accent,#38b8c7) 18%,transparent)}
.cdt-save{display:flex;gap:6px;margin:0 0 8px}
.cdt-in{flex:1 1 auto;min-width:0;padding:6px 9px;min-height:32px;border-radius:5px;border:1px solid var(--c-line2);background:var(--c-bg);color:inherit;font:inherit;font-size:13px}
.cdt-in:focus{outline:2px solid var(--accent,#38b8c7);outline-offset:0}
.cdt-page{position:fixed;top:0;right:0;bottom:0;width:min(420px,calc(100*var(--vwu,1vw)));display:flex;flex-direction:column;background:var(--c-bg);border-left:1px solid var(--c-line2);box-shadow:-20px 0 60px rgba(0,0,0,.5)}
.cdt-page header{display:flex;align-items:center;gap:8px;padding:10px 12px;background:color-mix(in srgb,var(--accent,#38b8c7) 40%,var(--c-sec));border-bottom:1px solid rgba(0,0,0,.4)}
.cdt-page header h2{margin:0;padding:3px 9px;border-radius:4px;background:rgba(6,12,16,.72);font:600 15px/1.35 var(--font,var(--f,system-ui));color:#fff}
.cdt-page header .cdt-now{color:#fff;opacity:.85;font-size:12px;margin-left:auto}
.cdt-x{width:32px;height:32px;border-radius:5px;border:0;background:rgba(6,12,16,.55);color:#fff;font-size:18px;line-height:1;cursor:pointer}
.cdt-body{flex:1 1 auto;overflow:auto;overscroll-behavior:contain;padding:12px}
.cdt-sec{background:var(--c-sec);border:1px solid var(--c-line);border-radius:8px;padding:10px 12px 12px;margin:0 0 12px}
.cdt-sec h3{margin:0 0 2px;font:600 13px/1.35 var(--font,var(--f,system-ui));color:var(--text,#fff)}
.cdt-sec p{margin:0 0 8px;color:var(--muted,#a9bccf);font-size:12px}
.cdt-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.cdt-grid .cdt-item{background:var(--c-card);border-color:var(--c-line)}
.cdt-grid .cdt-item.on{background:color-mix(in srgb,var(--accent,#38b8c7) 14%,var(--c-card));border-color:color-mix(in srgb,var(--accent,#38b8c7) 70%,transparent)}
.cdt-seg{display:flex;flex-wrap:wrap;gap:4px}
.cdt-seg button{padding:6px 10px;min-height:32px;border-radius:5px;border:1px solid var(--c-line2);background:var(--c-card);color:inherit;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}
.cdt-seg button[aria-pressed=true]{background:color-mix(in srgb,var(--accent,#38b8c7) 18%,transparent);border-color:var(--accent,#38b8c7);box-shadow:0 0 12px color-mix(in srgb,var(--accent,#38b8c7) 25%,transparent)}
.cdt-foot{display:flex;gap:6px;padding:10px 12px;border-top:1px solid var(--c-line);background:var(--c-sec)}
.cdt-foot button{flex:1 1 0;padding:9px 8px;border-radius:5px;border:1px solid var(--c-line2);background:var(--c-card);color:inherit;font:inherit;font-weight:600;cursor:pointer}
.cdt-foot button.acc{border-color:var(--accent,#38b8c7);background:color-mix(in srgb,var(--accent,#38b8c7) 18%,var(--c-card))}
.cdt-foot .cdt-note{flex:2 1 0;color:var(--muted,#a9bccf);font-size:11.5px;align-self:center}
@media (hover:hover){.cdt-seg button:hover,.cdt-foot button:hover{border-color:var(--accent,#38b8c7)}}
@media (max-width:600px){.cdt-page{top:auto;left:0;width:calc(100*var(--vwu,1vw));height:calc(86*var(--vhu,1vh));border-left:0;border-top:1px solid var(--c-line2);border-radius:12px 12px 0 0;padding-bottom:env(safe-area-inset-bottom,0px)}
  .cdt-page header{border-radius:12px 12px 0 0}.cdt-menu{width:min(300px,calc(calc(100*var(--vwu,1vw)) - 16px))}}
`;
    return c;
  }

  /* 6.8.0: your own themes, kept beside the current choice. LIB = {mine:[{id,name,o}], trash:[{id,name,o,at}], fold:{mine,presets,trash}}.
     Deleting moves a theme to trash (Recently deleted on the Theme page), never straight out. */
  const LIBKEY='champions.themes';
  let lib={mine:[],trash:[],fold:{}},editing='',saveOpen=false;
  function load(){try{const j=JSON.parse(localStorage.getItem(KEY)||'null');if(j&&typeof j==='object'&&j.o&&typeof j.o==='object')st={p:String(j.p||''),o:clean(j.o),f:String(j.f||'')};
      /* 6.9.0: a preset you picked (not edited) follows the preset as it is now, so Banded picked in 6.8 gets 6.9's Tidy cards */
      const pr=PRESETS.find(x=>x.id===st.p);if(pr)st.o=clean(pr.o);}catch(e){}
    try{const l=JSON.parse(localStorage.getItem(LIBKEY)||'null');if(l&&typeof l==='object'){const ok=a=>Array.isArray(a)?a.filter(t=>t&&t.id&&t.o).map(t=>({id:String(t.id),name:String(t.name||'Untitled').slice(0,40),o:clean(t.o),at:t.at||''})):[];
      lib={mine:ok(l.mine),trash:ok(l.trash),fold:l.fold&&typeof l.fold==='object'?l.fold:{}};}}catch(e){}}
  function clean(o){const r={};for(const d of OPTS){const v=o&&o[d.k];if(v&&d.v.some(x=>x[0]===v))r[d.k]=v;}return r;}
  function save(){try{if(!Object.keys(st.o).length&&!st.f)localStorage.removeItem(KEY);else localStorage.setItem(KEY,JSON.stringify(st));}catch(e){}}
  function saveLib(){try{localStorage.setItem(LIBKEY,JSON.stringify(lib));}catch(e){}}
  const same=(a,b)=>JSON.stringify(clean(a))===JSON.stringify(clean(b));
  /* what the current options are: a preset, one of yours, or an unsaved mix */
  function matchOf(o){const p=PRESETS.find(p=>same(p.o,o));if(p)return p.id;const m=lib.mine.find(t=>same(t.o,o));return m?'u:'+m.id:'';}
  function fontLoad(k){const f=FONTS[k];if(!f||document.getElementById('cdt-font-'+k))return;
    const l=document.createElement('link');l.id='cdt-font-'+k;l.rel='stylesheet';l.href='https://fonts.googleapis.com/css2?family='+f.q+'&display=swap';document.head.appendChild(l);}
  function apply(){
    root.setAttribute('data-cdt','');
    for(const d of OPTS){const v=st.o[d.k];if(v)root.setAttribute('data-t-'+d.k,v);else root.removeAttribute('data-t-'+d.k);}
    if(st.o.font)fontLoad(st.o.font);
    mark();titleCase();paint();
  }
  /* each header gets a colour from what its section is about; unmatched titles get a stable one from their text */
  const TOPIC=[[0,/team|core|build|profile|preset|cores/],[2,/damage|threat|coverage|calc|weak|counter|check/],[3,/battle|event|tournament|replay|game|record|history|log|format|regulation/],
    [4,/box|pool|pick|collection|search|candidate|roster|lens/],[5,/move|item|abilit|learn|info|type|field|weather/],[1,/stat|speed|bench|lab|data|usage|meta|snapshot|chart/]];
  function hueFor(t){t=String(t||'').toLowerCase();for(const [i,re] of TOPIC)if(re.test(t))return i;let h=0;for(const ch of t)h=(h*31+ch.charCodeAt(0))>>>0;return h%6;}
  function mark(){
    if(app==='mobile'||app==='hub')return;
    const A=APP[app],sel=[A.inset,A.bleed,A.loose].filter(Boolean).join(',');
    for(const el of document.querySelectorAll(sel)){
      const lab=el.classList.contains('label')?el:el.querySelector('.label,h2,h3');const t=(el.dataset.thTopic||(lab?lab.textContent:el.textContent)).trim().slice(0,60);
      if(el.dataset.thT===t)continue;el.dataset.thT=t;el.setAttribute('data-th-h',String(hueFor(t)));}
  }
  /* 7.6.0 - The owner, 2026-12-07: "please review capitlization everywhere it should be New Game, All Games, etc". Names of
     things are Title Case in every app: section titles, the page tabs and the switches beside them. Done here, where
     every app's titles are already known, so new titles follow without anyone remembering. Only the element's own text
     is changed (not counts or chips inside it); words that already hold a capital or a digit (M-D, 2v2, BST) stay, and
     the small words stay small unless first or last. Sentences elsewhere stay sentence case. */
  const TCX={desktop:'.nav button,.btSegBtn,.btTab,.btSideTab,.ftog,.secTabs button,.statLabTabs button',meta:'.nav button,.dpTab,.btSegBtn,.subBtn',
    mobile:'nav.tabs button,.seg button',extract:'#nav button,.seg button',hub:''};
  const SMALL=new Set('a an the and but or nor for so yet as at by in of off on per to up via vs with from into than'.split(' '));
  function tcWord(w,i,n){if(!w||/[0-9]|.\p{Lu}/u.test(w)||w==='vs')return w;if(i&&i<n-1&&SMALL.has(w.toLowerCase()))return w;return w.replace(/(^|[-\u2010/])(\p{Ll})/gu,(m,a,b)=>a+b.toUpperCase());}
  function tcText(t){const parts=t.split(/(\s+)/),words=parts.filter(x=>x.trim());let k=0;return parts.map(x=>x.trim()?tcWord(x,k++,words.length):x).join('');}
  function titleCase(){const A=APP[app];const sel=[A.title,A.loose,TCX[app]].filter(Boolean).join(',');if(!sel)return;
    for(const el of document.querySelectorAll(sel)){if(el.dataset.tc==='1')continue;
      for(const n of el.childNodes)if(n.nodeType===3&&/\p{Ll}/u.test(n.data)){const v=tcText(n.data);if(v!==n.data)n.data=v;}}}
  function observe(){if(!window.MutationObserver||!document.body)return;
    new MutationObserver(()=>{if(raf)return;raf=requestAnimationFrame(()=>{raf=0;mark();titleCase();});}).observe(document.body,{childList:true,subtree:true});}

  /* f = the theme this mix started from (a preset id or u:<id>), so an edited one of yours can be updated in place */
  function set(o,p,f){o=clean(o);const m=p||matchOf(o);st={p:m,o,f:m||f||st.f||''};save();apply();}
  function choose(id){if(id.startsWith('u:')){const t=lib.mine.find(x=>'u:'+x.id===id);if(t)set({...t.o},id);return;}
    const p=PRESETS.find(x=>x.id===id);if(p)set({...p.o},p.id);}
  function opt(k,v){const o={...st.o};if(v)o[k]=v;else delete o[k];set(o,'',st.p||st.f);}
  const mineOf=id=>String(id||'').startsWith('u:')?lib.mine.find(t=>'u:'+t.id===id):null;
  function nameOf(id){const m=mineOf(id);if(m)return m.name;const p=PRESETS.find(x=>x.id===id);return p?p.name:'';}
  function current(){if(st.p)return nameOf(st.p)||'Classic';if(!Object.keys(st.o).length)return 'Classic';const f=nameOf(st.f);return f?`${f}, edited`:'Custom';}
  function saveAs(name){name=String(name||'').trim().slice(0,40)||`My theme ${lib.mine.length+1}`;
    const t={id:Date.now().toString(36),name,o:clean(st.o)};lib.mine.push(t);saveLib();saveOpen=false;fold('mine',true);set(t.o,'u:'+t.id);}
  function update(id){const t=mineOf(id);if(!t)return;t.o=clean(st.o);saveLib();set(t.o,id);}
  function rename(id,name){const t=mineOf(id);name=String(name||'').trim().slice(0,40);if(t&&name){t.name=name;saveLib();}editing='';paint();}
  function remove(id){const i=lib.mine.findIndex(t=>'u:'+t.id===id);if(i<0)return;const [t]=lib.mine.splice(i,1);
    lib.trash.unshift({...t,at:new Date().toISOString()});lib.trash=lib.trash.slice(0,30);saveLib();
    if(st.p===id||st.f===id){st.f='';st.p=matchOf(st.o);save();}paint();}
  function restore(id){const i=lib.trash.findIndex(t=>t.id===id);if(i<0)return;const [t]=lib.trash.splice(i,1);delete t.at;lib.mine.push(t);saveLib();fold('mine',true);paint();}
  function folded(k){return lib.fold[k]===false;}
  function fold(k,open){lib.fold[k]=open===undefined?folded(k):open;saveLib();}

  function swatch(o){const p=PAL[o.pal||'classic'],acc=p.accent||'#38b8c7';
    const hue=o.hue==='slate'?'#6f8ea5':o.hue==='one'?acc:'#e2b04f';
    const band=o.head==='band'?`color-mix(in srgb,${hue} 46%,${p.sec})`:o.head==='plain'||o.head==='rule'?p.sec:`color-mix(in srgb,${hue} 22%,${p.sec})`;
    return `<span class="cdt-sw" style="background:${p.bg}"><i style="background:${band}"></i><i style="background:${acc}"></i><i style="background:${p.sec}"></i><i style="background:${p.card}"></i></span>`;}
  const ICON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.9 1.8-1.9 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.4-4-7.9-9-7.9Z"/><circle cx="7.5" cy="11.5" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15.5" cy="7.5" r="1"/></svg>';
  const CHEV='<svg class="cdt-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  /* the header button: any element with data-cdt-btn opens the menu, so a re-rendered header keeps working */
  function button(cls,iconOnly){return `<button type="button" class="${esc(cls||'')} cdt-btn" data-cdt-btn aria-haspopup="menu" aria-expanded="false" title="Theme: ${esc(current())}">${ICON}${iconOnly?'':'<span>Theme</span>'}</button>`;}

  const isOn=id=>st.p===id||(id==='classic'&&!st.p&&!Object.keys(st.o).length);
  const foldHead=(k,label,n)=>`<button type="button" class="cdt-fold" data-cdt-fold="${k}" aria-expanded="${!folded(k)}">${CHEV}<span>${label}</span><span class="cdt-n">${n}</span></button>`;
  const row=(id,o,name,d)=>`<button type="button" class="cdt-item${isOn(id)?' on':''}" data-cdt-preset="${esc(id)}" role="menuitemradio" aria-checked="${isOn(id)}">${swatch(o)}<span><b>${esc(name)}</b>${d?`<small>${esc(d)}</small>`:''}</span></button>`;
  function menuHTML(){
    const unsaved=!st.p&&Object.keys(st.o).length;
    return `<div class="cdt-top">${swatch(st.o)}<span class="cdt-cur"><small>Now</small><b>${esc(current())}</b></span><button type="button" class="cdt-go" data-cdt-page>${ICON}Theme page</button></div>`+
      foldHead('mine','My themes',lib.mine.length)+(folded('mine')?'':`<div class="cdt-list">`+
        (unsaved?`<button type="button" class="cdt-item cdt-add" data-cdt-saveopen><span class="cdt-plus">+</span><span><b>Save this mix</b><small>Name it on the Theme page</small></span></button>`:'')+
        (lib.mine.length?lib.mine.map(t=>row('u:'+t.id,t.o,t.name,'')).join(''):(unsaved?'':`<p class="cdt-empty">None yet. Change options on the Theme page, then Save.</p>`))+`</div>`)+
      foldHead('presets','Presets',PRESETS.length)+(folded('presets')?'':`<div class="cdt-list">${PRESETS.map(p=>row(p.id,p.o,p.name,p.d)).join('')}</div>`);}
  function openMenu(btn){closeMenu();anchor=btn;menu=document.createElement('div');menu.className='cdt-menu';menu.setAttribute('role','menu');menu.innerHTML=menuHTML();document.body.appendChild(menu);place();btn.setAttribute('aria-expanded','true');}
  function place(){if(!menu||!anchor)return;const r=rect(anchor),w=menu.offsetWidth,vw=innerWidth/zApplied,innerHeight=vh();
    let x=Math.min(r.right-w,vw-w-8);x=Math.max(8,x);menu.style.left=x+'px';
    const below=r.bottom+6;if(below+menu.offsetHeight>innerHeight-8&&r.top>menu.offsetHeight+14){menu.style.top=(r.top-6-menu.offsetHeight)+'px';}else menu.style.top=below+'px';}
  function closeMenu(){if(menu){menu.remove();menu=null;}if(anchor){anchor.setAttribute('aria-expanded','false');anchor=null;}}

  function mineRow(t){const id='u:'+t.id;
    if(editing===id)return `<div class="cdt-mrow">${swatch(t.o)}<input class="cdt-in" data-cdt-renamein="${id}" value="${esc(t.name)}" maxlength="40" aria-label="New name"><button type="button" class="cdt-sm" data-cdt-renameok="${id}">OK</button></div>`;
    return `<div class="cdt-mrow${isOn(id)?' on':''}"><button type="button" class="cdt-item" data-cdt-preset="${id}">${swatch(t.o)}<span><b>${esc(t.name)}</b></span></button>`+
      (st.f===id&&!st.p?`<button type="button" class="cdt-sm acc" data-cdt-update="${id}" title="Save the current options into ${esc(t.name)}">Update</button>`:'')+
      `<button type="button" class="cdt-sm" data-cdt-rename="${id}">Rename</button><button type="button" class="cdt-sm" data-cdt-del="${id}" title="Moves it to Recently deleted">Delete</button></div>`;}
  function pageHTML(){
    const unsaved=!st.p&&Object.keys(st.o).length;
    const saveBox=`<div class="cdt-save"><input class="cdt-in" data-cdt-name maxlength="40" placeholder="Name this theme" aria-label="Theme name"><button type="button" class="cdt-sm acc" data-cdt-saveas>Save</button></div>`;
    return `<header><h2>Theme</h2><span class="cdt-now">${esc(current())}</span><button type="button" class="cdt-x" data-cdt-close aria-label="Close">×</button></header><div class="cdt-body">
<section class="cdt-sec">${foldHead('mine','My themes',lib.mine.length)}${folded('mine')?'':`<p>Saved in this browser for the Deck, the phone app and Meta.${unsaved?' The options below are an unsaved mix: name it to keep it.':''}</p>${(unsaved||saveOpen)?saveBox:''}<div class="cdt-mine">${lib.mine.map(mineRow).join('')}</div>${!unsaved&&!saveOpen?`<button type="button" class="cdt-sm" data-cdt-saveopen>Save the current look as a new theme</button>`:''}`}</section>
<section class="cdt-sec">${foldHead('presets','Presets',PRESETS.length)}${folded('presets')?'':`<p>A starting point. Change any option below and it becomes your own mix.</p><div class="cdt-grid">${PRESETS.map(p=>`<button type="button" class="cdt-item${isOn(p.id)?' on':''}" data-cdt-preset="${p.id}">${swatch(p.o)}<span><b>${esc(p.name)}</b></span></button>`).join('')}</div>`}</section>
${sizeHTML()}${OPTS.map(d=>`<section class="cdt-sec"><h3>${esc(d.name)}</h3><p>${esc(d.d)}</p><div class="cdt-seg">${d.v.map(([v,n])=>`<button type="button" data-cdt-opt="${d.k}" data-v="${v}" aria-pressed="${(st.o[d.k]||'')===v}">${esc(n)}</button>`).join('')}</div></section>`).join('')}
${lib.trash.length?`<section class="cdt-sec">${foldHead('trash','Recently deleted',lib.trash.length)}${lib.fold.trash?`<div class="cdt-mine">${lib.trash.map(t=>`<div class="cdt-mrow">${swatch(t.o)}<span class="cdt-tn">${esc(t.name)}</span><button type="button" class="cdt-sm" data-cdt-restore="${esc(t.id)}">Restore</button></div>`).join('')}</div>`:''}</section>`:''}
</div><div class="cdt-foot"><button type="button" data-cdt-preset="classic">Back to Classic</button><button type="button" data-cdt-copy>Copy settings</button>${mineOf(st.f)&&!st.p?`<button type="button" class="acc" data-cdt-update="${esc(st.f)}" title="Save these options into ${esc(nameOf(st.f))}">Update</button>`:''}<button type="button"${unsaved&&!mineOf(st.f)?' class="acc"':''} data-cdt-saveopen>Save as…</button></div>`;}
  function openPage(){closeMenu();if(!page){page=document.createElement('div');page.className='cdt-page';page.setAttribute('role','dialog');page.setAttribute('aria-label','Theme');document.body.appendChild(page);}
    const sc=page.querySelector('.cdt-body');const top=sc?sc.scrollTop:0;const nm=page.querySelector('[data-cdt-name]'),typed=nm?nm.value:'';
    page.innerHTML=pageHTML();const b=page.querySelector('.cdt-body');if(b)b.scrollTop=top;const n2=page.querySelector('[data-cdt-name]');if(n2&&typed)n2.value=typed;
    const ri=page.querySelector('[data-cdt-renamein]');if(ri){ri.focus();ri.select();}}
  function closePage(){if(page){page.remove();page=null;}editing='';saveOpen=false;}
  function paint(){if(page)openPage();if(menu){const sc=menu.scrollTop;menu.innerHTML=menuHTML();place();menu.scrollTop=sc;}
    for(const b of document.querySelectorAll('[data-cdt-btn]'))b.title='Theme: '+current();}
  function copy(){const txt=`Champions theme: ${current()} ${JSON.stringify(st.o)}`;
    const done=()=>{const b=page&&page.querySelector('[data-cdt-copy]');if(b){b.textContent='Copied';setTimeout(()=>{if(b.isConnected)b.textContent='Copy settings';},1400);}};
    try{navigator.clipboard.writeText(txt).then(done,()=>prompt('Copy:',txt));}catch(e){prompt('Copy:',txt);}}

  const ACT='[data-cdt-btn],[data-cdt-preset],[data-cdt-opt],[data-cdt-page],[data-cdt-close],[data-cdt-copy],[data-cdt-fold],[data-cdt-saveopen],[data-cdt-saveas],[data-cdt-update],[data-cdt-rename],[data-cdt-renameok],[data-cdt-del],[data-cdt-restore],[data-cdt-size]';
  document.addEventListener('click',e=>{
    const t=e.target.closest(ACT),a=n=>t.getAttribute(n);
    if(!t){if(menu&&!e.target.closest('.cdt-menu'))closeMenu();return;}
    e.preventDefault();e.stopPropagation();
    if(t.hasAttribute('data-cdt-btn')){if(menu&&anchor===t)closeMenu();else openMenu(t);}
    else if(t.hasAttribute('data-cdt-preset'))choose(a('data-cdt-preset'));
    else if(t.hasAttribute('data-cdt-opt'))opt(a('data-cdt-opt'),t.dataset.v);
    else if(t.hasAttribute('data-cdt-page'))openPage();
    else if(t.hasAttribute('data-cdt-close'))closePage();
    else if(t.hasAttribute('data-cdt-copy'))copy();
    else if(t.hasAttribute('data-cdt-fold')){const k=a('data-cdt-fold');if(k==='trash')lib.fold.trash=!lib.fold.trash;else fold(k,folded(k));saveLib();paint();}
    else if(t.hasAttribute('data-cdt-saveopen')){saveOpen=true;fold('mine',true);openPage();const n=page.querySelector('[data-cdt-name]');if(n){n.scrollIntoView({block:'center'});n.focus();}}
    else if(t.hasAttribute('data-cdt-saveas')){const n=page&&page.querySelector('[data-cdt-name]');saveAs(n?n.value:'');}
    else if(t.hasAttribute('data-cdt-update'))update(a('data-cdt-update'));
    else if(t.hasAttribute('data-cdt-rename')){editing=a('data-cdt-rename');paint();}
    else if(t.hasAttribute('data-cdt-renameok')){const i=page&&page.querySelector('[data-cdt-renamein]');rename(a('data-cdt-renameok'),i?i.value:'');}
    else if(t.hasAttribute('data-cdt-del'))remove(a('data-cdt-del'));
    else if(t.hasAttribute('data-cdt-restore'))restore(a('data-cdt-restore'));
    else if(t.hasAttribute('data-cdt-size')){if(!t.disabled)setSize(a('data-cdt-size'));}
  },true);
  document.addEventListener('keydown',e=>{
    const n=e.target&&e.target.closest&&e.target.closest('.cdt-page input');
    if(n){e.stopPropagation();if(e.key==='Enter'){e.preventDefault();if(n.hasAttribute('data-cdt-name'))saveAs(n.value);else rename(n.getAttribute('data-cdt-renamein'),n.value);}
      else if(e.key==='Escape'){e.preventDefault();editing='';saveOpen=false;paint();}return;}
    if(e.key!=='Escape')return;if(menu){closeMenu();e.stopPropagation();}else if(page){closePage();e.stopPropagation();}},true);
  addEventListener('resize',()=>{applyZoom();place();});
  addEventListener('storage',e=>{if(e.key!==KEY&&e.key!==LIBKEY)return;st={p:'classic',o:{},f:''};load();apply();});

  /* ===== Size on big screens (7.1.0) =====
     The owner, 2026-12-06: "make sure it scales nicely at higher resolutions than I use". The apps are drawn in fixed pixels for
     a 1080p screen, so at 4K with Windows at 100% everything was a third of the size and the Team Builder filled half the
     screen. Auto: the window's size against a 1080p window (1920 x 960 inside the browser) decides a zoom that grows three
     quarters as fast as the screen: about 125% at 1440p, 175% at 4K at 100%, never above 200%. A zoomed page is never
     narrower than 1920 page pixels, so every media query the apps have (all at 1900 px or less) stays true. 4K at Windows'
     150% already arrives as 2560 x 1440 and gets 125%. The phone app is never zoomed. Per browser, not part of a theme:
     it describes the screen, not the look. CSS zoom leaves vw and vh at the screen's size, so the apps write them as
     var(--vwu) and friends, and position pop-ups through rect(), vw() and vh(), which are in page pixels. */
  const SZKEY='cdtheme.size',SIZES=['','100','110','125','150','175','200'];let size='';
  function loadSize(){try{size=String(localStorage.getItem(SZKEY)||'');if(!SIZES.includes(size))size='';}catch(e){}}
  function autoZoom(){const r=Math.min(innerWidth/1920,innerHeight/960);return r<1.15?1:Math.min(2,Math.round((1+(r-1)*.75)*20)/20);}
  function zoomMax(){return Math.max(1,Math.floor(innerWidth/1920*100)/100);}
  function zoomNow(){if(app==='mobile'||app==='extract')return 1;/* Match Extract (0.7.0): its video and screen-region editor measure pixels, so it never zooms */return Math.max(1,Math.min(size?+size/100:autoZoom(),zoomMax()));}
  let zApplied=1;
  function applyZoom(){const z=zoomNow();if(z===zApplied&&root.style.zoom!==undefined&&(z===1||root.style.zoom===String(z)))return;zApplied=z;
    if(z===1){root.style.zoom='';root.style.removeProperty('--zf');}else{root.style.zoom=String(z);root.style.setProperty('--zf',String(z));}
    try{dispatchEvent(new CustomEvent('cdzoom',{detail:z}));}catch(e){}}
  function setSize(v){size=SIZES.includes(String(v))?String(v):'';try{if(size)localStorage.setItem(SZKEY,size);else localStorage.removeItem(SZKEY);}catch(e){}applyZoom();paint();}
  function z(){return zApplied;}
  function rect(el){const r=el.getBoundingClientRect(),k=zApplied;if(k===1)return r;return {left:r.left/k,top:r.top/k,right:r.right/k,bottom:r.bottom/k,width:r.width/k,height:r.height/k,x:r.x/k,y:r.y/k};}
  function vw(){return innerWidth/zApplied;}
  function vh(){return innerHeight/zApplied;}
  function sizeHTML(){if(app==='mobile')return '';const a=autoZoom(),mx=zoomMax();
    return `<section class="cdt-sec"><h3>Size on this screen</h3><p>Big screens show the app bigger. Auto picks from the window (${Math.round(Math.min(a,mx)*100)}% now). Kept for this browser only, not in themes.${mx<1.1?' This window is too narrow to zoom; the browser\u2019s own zoom (Ctrl +) works on any screen.':''}</p><div class="cdt-seg">${SIZES.map(v=>{const n=v?v+'%':'Auto',dis=v&&+v/100>mx+0.001&&v!=='100';return `<button type="button" data-cdt-size="${v}" aria-pressed="${size===v}"${dis?' disabled title="Too big for this window"':''}>${n}</button>`;}).join('')}</div></section>`;}
  /* ===== Colour fills behind white text (7.3.0) =====
     A type chip is white text on the type's colour. Light colours (Electric, Ice, Fairy, Bug) gave 1.5 to 2.5:1, under the
     4.5:1 that WCAG asks of small text. onWhite() darkens a colour just enough (2% steps) for white text to reach 4.5:1 and
     leaves colours that already pass alone. The owner picked this over dark text on light types (2026-12-06, option "B"). */
  const OW={};
  function lum(h){return [1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);}
  function onWhite(hex){hex=String(hex||'');if(OW[hex])return OW[hex];if(!/^#[0-9a-f]{6}$/i.test(hex))return hex;
    const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));let k=1,out=hex;
    while(1.05/(lum(out)+.05)<4.5&&k>.3){k-=.02;out='#'+rgb.map(v=>Math.round(v*k).toString(16).padStart(2,'0')).join('');}
    return OW[hex]=out;}
  /* ===== Keyboard access to scroll boxes (7.2.0, from the axe audit) =====
     A box that scrolls must be reachable with Tab, or a keyboard can't scroll it (WCAG 2.1.1). It gets a Tab stop only
     while it really scrolls and holds nothing focusable itself, so a list of buttons doesn't add a stop. */
  const FOCUSABLE='a[href],button,input,select,textarea,summary,[tabindex]:not([tabindex="-1"])';
  let kbRaf=0;
  function kbScroll(){const sel=APP[app]&&APP[app].scroll;if(!sel)return;
    for(const el of document.querySelectorAll(sel)){const ours=el.hasAttribute('data-cdt-kb');
      const scrolls=el.scrollHeight>el.clientHeight+1||el.scrollWidth>el.clientWidth+1;
      const has=scrolls&&!!el.querySelector(FOCUSABLE);
      if(scrolls&&!has){if(!el.hasAttribute('tabindex')){el.tabIndex=0;el.setAttribute('data-cdt-kb','');}}
      else if(ours){el.removeAttribute('tabindex');el.removeAttribute('data-cdt-kb');}}}
  /* ===== Keyboard access to things you click that aren't buttons (7.4.0) =====
     Some clickable parts are spans, divs or table headers with a data-action (Collection cards, Stat Chart headers, usage
     cells). A mouse works; Tab skipped them. Each gets a Tab stop, and Enter or Space clicks it, so a mouse sees no change.
     Skipped: real controls, parts that already have a tabindex, wrappers around fields, parts inside a button or link.
     role=button only where it can't break meaning (not on table cells, not around other controls). After a key click the
     app redraws, so focus goes back to the part with the same data attributes. */
  const NATIVE=/^(A|BUTTON|INPUT|SELECT|TEXTAREA|SUMMARY|OPTION|OPTGROUP|LABEL|DETAILS|FORM)$/;
  function kbAct(){const sel=APP[app]&&APP[app].act;if(!sel)return;
    for(const el of document.querySelectorAll(sel)){
      if(NATIVE.test(el.tagName)||el.hasAttribute('tabindex')||el.querySelector('input,select,textarea'))continue;
      if(el.parentElement&&el.parentElement.closest('a[href],button'))continue;
      el.tabIndex=0;el.setAttribute('data-cdt-act','');
      if(!el.hasAttribute('role')&&!/^(TH|TD|TR|LI)$/.test(el.tagName)&&!(el instanceof SVGElement)&&!el.querySelector(FOCUSABLE+','+sel))el.setAttribute('role','button');}}
  function kbKey(e){const t=e.target;if(!t||!t.hasAttribute||!t.hasAttribute('data-cdt-act'))return;if(e.key!=='Enter'&&e.key!==' ')return;
    if(e.altKey||e.ctrlKey||e.metaKey)return;e.preventDefault();
    const key=t.getAttributeNames().filter(n=>n.startsWith('data-')&&!/^data-(cdt|tip)/.test(n)).map(n=>`[${n}="${CSS.escape(t.getAttribute(n))}"]`).join('');
    t.click();
    requestAnimationFrame(()=>{if(document.contains(t)||!key)return;const n=document.querySelector(key);if(!n)return;
      if(!n.hasAttribute('tabindex')){n.tabIndex=0;n.setAttribute('data-cdt-act','');}n.focus({preventScroll:true});});}
  /* A dropdown with no label of any kind is named by its placeholder option ("Load a saved team…"), so a screen reader says what it is for. */
  function selNames(){for(const el of document.querySelectorAll('select:not([aria-label]):not([aria-labelledby]):not([title])')){
    if(el.closest('label')||(el.id&&document.querySelector(`label[for="${CSS.escape(el.id)}"]`)))continue;
    const o=el.options[0];if(o&&o.value===''&&o.textContent.trim())el.setAttribute('aria-label',o.textContent.trim().replace(/[.…]+$/,''));}}
  function kbPass(){kbRaf=0;kbScroll();kbAct();selNames();}
  function kbWatch(){const A=APP[app];if(!A||!(A.scroll||A.act)||!window.MutationObserver)return;const q=()=>{if(!kbRaf)kbRaf=setTimeout(kbPass,400);};
    new MutationObserver(q).observe(document.body,{childList:true,subtree:true});addEventListener('resize',q);if(A.act)document.addEventListener('keydown',kbKey);q();}
  function init(a){app=APP[a]?a:'desktop';load();loadSize();applyZoom();if(document.body)kbWatch();else document.addEventListener('DOMContentLoaded',kbWatch);
    if(!styleEl){styleEl=document.createElement('style');styleEl.id='cdt-css';styleEl.textContent=css();(document.head||root).appendChild(styleEl);}
    apply();if(document.body)observe();else document.addEventListener('DOMContentLoaded',()=>{observe();mark();titleCase();paint();});}
  return {onWhite,z,rect,vw,vh,size:()=>size,setSize,init,button,choose,opt,openPage,closePage,saveAs,get:()=>({p:st.p,o:{...st.o},f:st.f}),mine:()=>lib.mine.map(t=>({...t})),presets:PRESETS,options:OPTS,palettes:PAL};
})();
