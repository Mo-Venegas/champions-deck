const CDDrive=(()=>{
  const CLIENT_ID='501898492229-uqu7l442skbpuurbo43cb76aen4a73du.apps.googleusercontent.com';
  const APPC=(typeof CD_DRIVE_APP!=='undefined'&&CD_DRIVE_APP)||{folder:'deck',kind:'cd-deck-save',keys:'cdDrive'};
  const SCOPE='https://www.googleapis.com/auth/drive.file',ROOT='Champions_Deck',KEEP=30,KIND=APPC.kind,K=APPC.keys;
  const API='https://www.googleapis.com/drive/v3',UP='https://www.googleapis.com/upload/drive/v3',GIS='https://accounts.google.com/gsi/client';
  const FOLDER='application/vnd.google-apps.folder',LAST=K+'.last',ON=K+'.on',BASE=K+'.base',ME='cdDrive.me';   /* ME, the browser's id, is shared by the apps */
  /* this browser's own id, written on each save so the app can tell its own saves from another browser's */
  function me(){try{let v=localStorage.getItem(ME);if(!v){v='b'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);localStorage.setItem(ME,v);}return v;}catch(e){return '';}}
  /* the number of the last save this browser made or loaded: what it has "seen". Numbers, not dates, since clocks differ */
  function base(){try{return JSON.parse(localStorage.getItem(BASE)||'null');}catch(e){return null;}}
  function setBase(n){try{localStorage.setItem(BASE,JSON.stringify({n}));}catch(e){}}
  function on(){try{return localStorage.getItem(ON)==='1';}catch(e){return false;}}
  function setOn(v){try{localStorage.setItem(ON,v?'1':'0');}catch(e){}if(!v){tok='';tokExp=0;dirsP=null;}}
  let gisP=null,client=null,tok='',tokExp=0,dirsP=null,waiting=null;
  /* Google's sign-in window is a popup, and browsers only open one straight from a tap (Safari allows about a
     second). So the sign-in script loads ahead, when the Data page opens, and a tap can ask at once. */
  function warm(){if(gisP)return gisP;
    gisP=new Promise((ok,no)=>{if(ready())return ok();const s=document.createElement('script');s.src=GIS;s.async=true;
      s.onload=()=>ok();s.onerror=()=>{gisP=null;no(new Error('Could not reach Google. Check the connection and try again.'));};
      document.head.appendChild(s);});
    gisP.catch(()=>{});return gisP;}
  function ready(){return !!(window.google&&google.accounts&&google.accounts.oauth2);}
  function signedIn(){return !!tok&&Date.now()<tokExp-60000;}
  /* call first thing in a tap handler, before any other await */
  function signIn(){if(signedIn())return Promise.resolve(tok);
    if(!ready()){warm();return Promise.reject(new Error('Still connecting to Google. Tap again in a moment.'));}
    return new Promise((ok,no)=>{waiting={ok,no};
      if(!client)client=google.accounts.oauth2.initTokenClient({client_id:CLIENT_ID,scope:SCOPE,
        callback:r=>{const w=waiting;waiting=null;if(!w)return;
          if(!r||r.error||!r.access_token)return w.no(new Error(r&&r.error==='access_denied'?'Google access was not allowed.':'Google sign-in did not finish.'));
          if(google.accounts.oauth2.hasGrantedAllScopes&&!google.accounts.oauth2.hasGrantedAllScopes(r,SCOPE))
            return w.no(new Error('Tick the Google Drive box on Google’s screen to let the app keep its saves there.'));
          tok=r.access_token;tokExp=Date.now()+(+r.expires_in||3600)*1000;w.ok(tok);},
        error_callback:e=>{const w=waiting;waiting=null;if(!w)return;
          w.no(new Error(e&&e.type==='popup_failed_to_open'?'The browser blocked Google’s sign-in window. Allow pop-ups for this site and tap again.'
            :e&&e.type==='popup_closed'?'Google sign-in was closed before it finished.':'Google sign-in did not finish.'));}});
      client.requestAccessToken();});}
  async function api(url,opt){opt=opt||{};if(!signedIn())throw new Error('Signed out of Google. Tap the button again.');
    const r=await fetch(url,Object.assign({},opt,{headers:Object.assign({},opt.headers||{},{Authorization:'Bearer '+tok})}));
    if(r.status===401){tok='';throw new Error('Google sign-in ran out. Tap the button again.');}
    if(!r.ok){let m='';try{m=((await r.json()).error||{}).message||'';}catch(e){}throw new Error('Google Drive said: '+(m||('error '+r.status)));}
    return r;}
  const q=s=>encodeURIComponent(s),lit=s=>String(s).replace(/\\/g,'\\\\').replace(/'/g,"\\'");
  async function find(query,fields){let out=[],pt='';
    do{const r=await (await api(`${API}/files?q=${q(query)}&spaces=drive&pageSize=200&fields=${q('nextPageToken,files('+fields+')')}${pt?'&pageToken='+q(pt):''}`)).json();
      out=out.concat(r.files||[]);pt=r.nextPageToken||'';}while(pt);return out;}
  async function folder(name,parent){
    const hit=await find(`name='${lit(name)}' and mimeType='${FOLDER}' and trashed=false and '${lit(parent)}' in parents`,'id,createdTime');
    if(hit.length)return hit.sort((a,b)=>String(a.createdTime).localeCompare(String(b.createdTime)))[0].id;   /* two devices racing on the first save: the older wins */
    return (await (await api(`${API}/files?fields=id`,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({name,mimeType:FOLDER,parents:[parent]})})).json()).id;}
  /* deck/ holds the saves; Champions Meta and Match Extract get folders beside it. Until 2026-10-25 the saves sat one level
     deeper, in deck/saves/ (The owner: "a redundant layer"): any found there move up, and the emptied folder goes to Drive's bin. */
  function dirs(){if(!dirsP)dirsP=(async()=>{const top=await folder(ROOT,'root'),root=CDEnv.dev?await folder('dev',top):top,deck=await folder(APPC.folder,root);
      const old=(await find(`name='saves' and mimeType='${FOLDER}' and trashed=false and '${lit(deck)}' in parents`,'id'))[0];
      if(old){for(const f of await find(`'${lit(old.id)}' in parents and trashed=false`,'id'))
          await api(`${API}/files/${f.id}?addParents=${deck}&removeParents=${old.id}&fields=id`,{method:'PATCH'});
        await api(`${API}/files/${old.id}?fields=id`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({trashed:true})});}
      return {root,deck,trash:await folder('trash',root)};})();
    dirsP.catch(()=>{dirsP=null;});return dirsP;}
  function meta(f){const p=f.appProperties||{};
    return {id:f.id,n:+p.n||0,at:p.at||f.createdTime||'',device:p.device||'',app:p.app||'',note:p.note||'',size:+f.size||0,
      teams:+p.teams||0,boxed:+p.boxed||0,matches:+p.matches||0,by:p.by||'',inTrash:false};}
  const pad=n=>String(n).padStart(4,'0');
  /* every save, in deck/ or trash/; newest first */
  async function all(){const d=await dirs();
    const L=(await find(`appProperties has { key='kind' and value='${KIND}' } and trashed=false`,'id,parents,createdTime,size,appProperties'))
      .filter(f=>(f.parents||[]).some(p=>p===d.deck||p===d.trash))   /* dev's saves and prod's never mix, in the list or the numbering */
      .map(f=>Object.assign(meta(f),{inTrash:(f.parents||[]).includes(d.trash)}));
    return L.sort((a,b)=>b.n-a.n);}
  async function list(){return (await all()).filter(x=>!x.inTrash);}
  function device(){const u=navigator.userAgent||'',touch=(navigator.maxTouchPoints||0)>1;
    if(/iPhone/.test(u))return 'iPhone';if(/iPad/.test(u)||(/Macintosh/.test(u)&&touch))return 'iPad';
    if(/Android/.test(u))return /Mobile/.test(u)?'Android phone':'Android tablet';
    if(/Windows/.test(u))return 'Windows PC';if(/Macintosh/.test(u))return 'Mac';if(/CrOS/.test(u))return 'Chromebook';if(/Linux/.test(u))return 'Linux PC';return 'Browser';}
  /* info: {app:'Deck 5.8.0', teams, boxed, matches, note} */
  async function save(obj,info){const d=await dirs(),n=((await all())[0]||{n:0}).n+1,at=new Date().toISOString();
    const props={kind:KIND,n:String(n),at,device:device(),app:String(info.app||''),teams:String(info.teams||0),boxed:String(info.boxed||0),
      matches:String(info.matches||0),note:String(info.note||''),by:me()};
    const body=JSON.stringify(obj),md={name:CDEnv.name(`save-${pad(n)}.json`),parents:[d.deck],mimeType:'application/json',appProperties:props};
    if(body.length<4500000){const b='cdDrive'+Math.random().toString(36).slice(2);   /* one request up to Google's 5 MB limit for it */
      await api(`${UP}/files?uploadType=multipart&fields=id`,{method:'POST',headers:{'Content-Type':`multipart/related; boundary=${b}`},
        body:new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(md)}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n`,body,`\r\n--${b}--`])});}
    else{const r=await api(`${UP}/files?uploadType=resumable`,{method:'POST',headers:{'Content-Type':'application/json; charset=UTF-8','X-Upload-Content-Type':'application/json'},body:JSON.stringify(md)});
      const loc=r.headers.get('Location');if(!loc)throw new Error('Google Drive would not take a save this large from this browser.');
      const u=await fetch(loc,{method:'PUT',headers:{'Content-Type':'application/json'},body});if(!u.ok)throw new Error('Google Drive stopped the upload (error '+u.status+').');}
    /* the newest KEEP stay in deck/; older ones move to trash/, where they can still be found by hand */
    const live=await list();for(const x of live.slice(KEEP))await api(`${API}/files/${x.id}?addParents=${d.trash}&removeParents=${d.deck}&fields=id`,{method:'PATCH'});
    setBase(n);const last={n,at,device:props.device,app:props.app};remember(last);return last;}
  async function read(id){const obj=await (await api(`${API}/files/${encodeURIComponent(id)}?alt=media`)).json();return obj;}
  /* 7.8.0: a file another app keeps in its folder beside these, e.g. extract/for-deck.json (Match Extract's games, ready
     for the Deck). {at, obj}, or null when there is none. Read only: the app that owns it writes it. */
  async function readSide(dir,name){const d=await dirs();
    const f=(await find(`name='${lit(dir)}' and mimeType='${FOLDER}' and trashed=false and '${lit(d.root)}' in parents`,'id,createdTime'))
      .sort((a,b)=>String(a.createdTime).localeCompare(String(b.createdTime)))[0];if(!f)return null;
    const x=(await find(`name='${lit(name)}' and trashed=false and '${lit(f.id)}' in parents`,'id,modifiedTime'))
      .sort((a,b)=>String(b.modifiedTime).localeCompare(String(a.modifiedTime)))[0];if(!x)return null;
    return {at:x.modifiedTime,obj:await read(x.id)};}
  /* after the app has restored save n */
  function loaded(n){setBase(n);}
  /* saves another browser made since this one last saved or loaded, newest first: Save warns before leaving them out */
  async function newerElsewhere(){const b=base(),mine=me();return (await list()).filter(x=>x.n>(b?b.n:0)&&x.by!==mine);}
  function remember(x){try{localStorage.setItem(LAST,JSON.stringify(x));}catch(e){}}
  function lastKnown(){try{return JSON.parse(localStorage.getItem(LAST)||'null');}catch(e){return null;}}
  /* list() also tells us the newest save, so the status line stays current after a Load as well */
  async function listAndRemember(){const L=await list();if(L[0])remember({n:L[0].n,at:L[0].at,device:L[0].device,app:L[0].app});return L;}
  /* "Deck 5.8.0" or "Deck mobile 5.8.0" -> [5,8,0] */
  function verOf(app){const m=String(app||'').match(/(\d+)\.(\d+)\.(\d+)/);return m?m.slice(1).map(Number):null;}
  function newer(app,mine){const a=verOf(app),b=verOf(mine);if(!a||!b)return false;for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i];return false;}
  return {on,setOn,warm,ready,signedIn,signIn,save,read,readSide,loaded,newerElsewhere,list:listAndRemember,lastKnown,base,me,device,newer,KEEP};
})();