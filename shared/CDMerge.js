const CDMerge=(()=>{
  /* ===== CDMerge (Deck 7.8.0, Meta 3.7.0): merge, never mirror =====
     The owner, 2026-12-07: "update in a take the most up to date version of what's there instead of like matching or mirroring
     to where not seeing a file in one place could delete it in another, I'd rather just merge to the most up to date or
     accurate thing both between apps and for google drive".
     Every item (a battle, a saved team, a build, a box, a game log, a note) is a record with a key. Beside the records a
     state keeps _mt: {key: [time, fingerprint, deleted?]}. stamp() compares each record's fingerprint with the last one
     seen and gives changed records the current time. merge() keeps, key by key, the side changed most recently:
       - a record one side lacks and has never had is simply added (missing never deletes);
       - a record is removed only when this side had it and deleted it (a tombstone in _mt), and the deletion is newer
         than any change to it elsewhere; an edit made after a deletion brings it back;
       - records with no time yet (saves from before this) count as time 0, so on a tie this side's copy stays.
     One copy of this file goes into every app (build: the shared marker), like CDDrive. */
  const fp=v=>{const s=JSON.stringify(v)||'';let x=0x811c9dc5;for(let i=0;i<s.length;i++){x^=s.charCodeAt(i);x=Math.imul(x,16777619);}return (x>>>0).toString(36)+'.'+s.length.toString(36);};
  /* only: which keys this side keeps stamps for (the desktop stamps game logs only at a sync, so its saves skip them) */
  /* 8.0.0: a record new to a side that has stamps already was made here just now (or brought in), unless it carries its
     own time (a battle's date, a team's savedAt): before, it counted as time 0, so a build made on the phone lost to a
     deletion of the same Pokemon's build on the laptop that the phone hadn't heard of yet. The very first stamp of a save
     (from before stamps existed) still gives untimed records 0, so old data never outranks a real change. */
  function stamp(recs,mt,now,t0,only){now=now||Date.now();let n=0;const first=!Object.keys(mt).length;
    for(const k in recs){const f=fp(recs[k]),e=mt[k];
      if(!e){mt[k]=[(t0&&t0(k,recs[k]))||(first?0:now),f];n++;}
      else if(e[1]!==f||e[2]){mt[k]=[now,f];n++;}}
    for(const k in mt){const e=mt[k];if(!(k in recs)&&!e[2]&&(!only||only(k))){mt[k]=[now,e[1],1];n++;}}
    seen(recs,only);
    return n;}
  /* ---- Recently deleted (8.0.0) ----
     The owner, 2026-12-11: "if someone wants to delete a team intentionally it'll just keep coming back lol, I just don't want
     connecting a session of the app to overwrite and lose stuff". A deletion travels (above); what it removed is kept in
     this browser, whether it was deleted here or arrived as deleted from elsewhere, and Put back makes it a new change
     that travels the same way. seen() remembers the records each time they are stamped: one that has gone since was
     deleted here. More than 50 gone at once is a replace (a restore, an import), not deletions one by one. */
  let APP='',SEEN=null;
  function setApp(a){APP=a;}
  function seen(recs,only){const skip=k=>!!only&&!only(k);
    if(SEEN){const gone=[];for(const k in SEEN)if(!(k in recs)&&!skip(k))gone.push([k,SEEN[k]]);if(gone.length<=50)keep(gone,APP,'here');}
    const nx={};if(SEEN)for(const k in SEEN)if(skip(k))nx[k]=SEEN[k];SEEN=Object.assign(nx,recs);}
  /* records a merge removed are reported by the merge (kept as deleted elsewhere), so they are not counted again */
  function seenMerged(recs){SEEN=Object.assign({},recs);}
  /* A: this side's records and stamps, B: the other side's. Returns the merged records and stamps, the keys taken from
     B (new or newer there) and the keys removed here because B's deletion is newer, with what they held. */
  function merge(A,mA,B,mB){const recs={},mt={},took=[],dropped=[];
    const keys=new Set([...Object.keys(A),...Object.keys(mA||{}),...Object.keys(B),...Object.keys(mB||{})]);
    for(const k of keys){const a=A[k],b=B[k];
      const ea=(mA&&mA[k])||(a!==undefined?[0,fp(a)]:null),eb=(mB&&mB[k])||(b!==undefined?[0,fp(b)]:null);
      /* the same content on both sides (or deleted on both) is one fact: the other side's stamp is kept, so two copies
         that agree also agree on their stamps and a sync between them finds nothing to save */
      const useB=!!eb&&(!ea||eb[0]>ea[0]||(ea[1]===eb[1]&&!ea[2]===!eb[2]));
      const W=useB?{e:eb,v:b}:{e:ea,v:a},O=useB?{e:ea,v:a}:{e:eb,v:b};
      if(W.e[2]){mt[k]=W.e;if(useB&&a!==undefined)dropped.push([k,a]);continue;}
      if(W.v===undefined){   /* stamped alive but not carried (a partial save): the other side's copy, if any */
        if(O.v!==undefined){recs[k]=O.v;mt[k]=O.e&&!O.e[2]?O.e:[0,fp(O.v)];if(!useB)took.push(k);}else mt[k]=W.e;continue;}
      recs[k]=W.v;mt[k]=W.e;if(useB&&(a===undefined||fp(a)!==fp(b)))took.push(k);}
    if(SEEN)seenMerged(recs);
    return {recs,mt,took,dropped};}
  /* fingerprint of a whole record set, to tell whether a merge changed anything */
  const sig=recs=>fp(Object.keys(recs).sort().map(k=>[k,fp(recs[k])]));

  /* ---- Champions Deck saves (desktop and phone write the same shape: {state, battleLogs}) ---- */
  const when=v=>{const x=v&&(v.edited||v.ts||v.savedAt);const t=typeof x==='number'?x:Date.parse(x||'');return isFinite(t)&&t>0?t:0;};
  const deck={
    recs(bk){const st=(bk&&bk.state)||{},R={};
      for(const r of st.battles||[])if(r&&r.id)R['battle:'+r.id]=r;
      for(const [id,v] of Object.entries((bk&&bk.battleLogs)||{}))if(v&&(v.log||v.replay))R['log:'+id]=v;
      for(const t of st.teams||[])if(t&&(t.tid||t.name))R['team:'+(t.tid||t.name)]=t;
      for(const [k,v] of Object.entries(st.sets||{}))if(v&&typeof v==='object')R['set:'+k]=v;
      for(const b of st.boxes||[])if(b&&(b.bid||b.name))R['box:'+(b.bid||b.name)]=b;
      /* 8.3.0: the saved teams' order (the desktop's team list drags it) is one record of its own: the newest order
         wins and the teams themselves are untouched, so reordering on one device never undoes an edit made on another */
      if(st.teamOrder&&Array.isArray(st.teamOrder.ids))R['order:teams']=st.teamOrder;
      return R;},
    t0:(k,v)=>when(v),
    /* lists keep this side's order; records new here go after them */
    apply(bk,R){const st=bk.state,pick=(p,list,key)=>{const out=[],seen=new Set();
        for(const x of list||[]){const k=p+key(x);if(k in R&&!seen.has(k)){out.push(R[k]);seen.add(k);}}
        for(const k in R)if(k.startsWith(p)&&!seen.has(k)){out.push(R[k]);seen.add(k);}return out;};
      st.battles=pick('battle:',st.battles,r=>r&&r.id);
      st.teams=pick('team:',st.teams,t=>t&&(t.tid||t.name));
      const ord=R['order:teams'];if(ord&&Array.isArray(ord.ids)){st.teamOrder=ord;const at=new Map(ord.ids.map((id,i)=>[id,i]));
        /* teams in the order record first, in its order; any it doesn't know (newer than it) keep their place after them */
        st.teams=st.teams.map((t,i)=>[t,at.has(t&&t.tid)?at.get(t.tid):ord.ids.length+i]).sort((a,b)=>a[1]-b[1]).map(x=>x[0]);}
      st.boxes=pick('box:',st.boxes,b=>b&&(b.bid||b.name));
      const sets={};for(const k in R)if(k.startsWith('set:'))sets[k.slice(4)]=R[k];st.sets=sets;
      const logs={};for(const k in R)if(k.startsWith('log:'))logs[k.slice(4)]=R[k];bk.battleLogs=logs;
      return bk;}};
  /* local and remote are Deck saves; local.state._mt is stamped first (it is the live state on the desktop). Returns a
     new save: local's settings and everything else as they are, the records merged. */
  function mergeDeck(local,remote,now){
    const ls=local.state||(local.state={});ls._mt=ls._mt||{};
    const LR=deck.recs(local);stamp(LR,ls._mt,now,deck.t0);
    const RR=deck.recs(remote||{}),rm=(remote&&remote.state&&remote.state._mt)||{};
    const m=merge(LR,ls._mt,RR,rm);
    const out=Object.assign({},local,{state:Object.assign({},ls,{_mt:m.mt})});deck.apply(out,m.recs);
    /* same: the merge is exactly what the other side already holds, records and stamps (nothing worth a new save) */
    return {bk:out,took:m.took,dropped:m.dropped,same:sameAs(m,RR,remote&&remote.state&&remote.state._mt)};}
  /* a restore is a choice to go back: everything in it counts as changed now, and what it lacks (of prev, the stamps
     before it) as deleted now, so the next sync carries the rollback instead of merging newer copies back in */
  function restampRecs(R,prev,now,only){now=now||Date.now();const mt={};
    for(const k in R)mt[k]=[now,fp(R[k])];
    for(const k in prev||{})if(!(k in mt)&&(!only||only(k)))mt[k]=[now,(prev[k]||[])[1]||'',1];
    return mt;}
  function restamp(bk,prev,now,only){(bk.state||(bk.state={}))._mt=restampRecs(deck.recs(bk),prev,now,only);return bk;}
  /* is merge result m exactly what the other side (records RR, stamps rm) already holds? */
  const mtSig=mt=>fp(Object.keys(mt||{}).sort().map(k=>[k,mt[k]]));
  const sameAs=(m,RR,rm)=>!!rm&&sig(m.recs)===sig(RR)&&mtSig(m.mt)===mtSig(rm);
  /* Match Extract's games file for the Deck ({kind:'champions-deck-battles'}), as remote battle records */
  /* Match Extract 1.0.0's Clean up: {battleId: time removed} for games removed there as broken (a piece of a stream that
     broke up, a game too short to be one). They leave the Deck too, under the rule above: only when removed after the
     record's last change here. */
  function cleaned(f){const o={},c=f&&f.cleaned;if(c&&typeof c==='object')for(const k in c){const t=typeof c[k]==='number'?c[k]:Date.parse(c[k]);if(k&&isFinite(t)&&t>0)o[k]=t;}return o;}
  /* Match Extract 1.1.0: games put back from its Recently deleted, {battleId: time put back}: newer than a deletion made
     before that time, here or anywhere */
  function restored(f){return cleaned({cleaned:f&&f.restored});}
  function battlesFile(f){const cl=cleaned(f),rs=restored(f),_mt={};for(const id in cl)_mt['battle:'+id]=[cl[id],'',1];
    const battles=(f&&Array.isArray(f.battles)?f.battles:[]).filter(r=>!(r&&r.id&&cl[r.id])).map(r=>{const c=Object.assign({},r);delete c.log;delete c.replay;return c;});
    for(const r of battles)if(r&&r.id&&rs[r.id])_mt['battle:'+r.id]=[rs[r.id],fp(r)];
    return {state:{_mt,battles},
    battleLogs:Object.fromEntries((f&&f.battles||[]).filter(r=>r&&r.id&&!cl[r.id]&&(r.log||r.replay)).map(r=>[r.id,{log:r.log||'',replay:r.replay||''}]))};}

  /* what a merge removed here is kept in this browser (newest 200), never only gone: Data shows nothing yet, but a
     restore is one line in the console (CDMerge.kept()) */
  /* why: 'here' (deleted in this app), 'elsewhere' (a sync brought the deletion), 'clean up' (Match Extract's Clean up) */
  function keep(list,app,why){if(!list||!list.length)return;try{const K='cdMerge.kept',o=JSON.parse(localStorage.getItem(K)||'[]'),at=new Date().toISOString();
    for(const [k,v] of list)if(!k.startsWith('log:')&&v!==undefined)o.unshift({at,app:app||APP,k,v,why:why||'elsewhere'});localStorage.setItem(K,JSON.stringify(o.slice(0,200)));}catch(e){}}
  function kept(app){try{const o=JSON.parse(localStorage.getItem('cdMerge.kept')||'[]');return app?o.filter(x=>String(x.app||'').startsWith(app)):o;}catch(e){return [];}}
  /* Put back: the entry leaves the list; the app puts the record back, and its next stamp makes that the newest change */
  function unkeep(x){try{const K='cdMerge.kept',o=JSON.parse(localStorage.getItem(K)||'[]');
    localStorage.setItem(K,JSON.stringify(o.filter(y=>!(y.at===x.at&&y.k===x.k&&y.app===x.app))));}catch(e){}}
  /* a line for the list: what kind of thing, its name */
  function label(k,v){const i=k.indexOf(':'),t=i<0?k:k.slice(0,i),id=i<0?'':k.slice(i+1),o=v||{};
    const kind={battle:'Battle',team:'Team',set:'Build',box:'Box',note:'Note',mine:'Game',pins:'Pins'}[t]||t;
    const when=o.ts||o.at||o.playedAt,d=when?new Date(when):null;
    const name=t==='battle'||t==='mine'?[o.opponent?'vs '+o.opponent:'',o.result||'',d&&!isNaN(d)?d.toLocaleDateString():''].filter(Boolean).join(' \u00b7 ')||id
      :t==='note'?id+(o.text?': '+String(o.text).slice(0,40):''):o.name||id;
    return {kind,name:String(name)};}
  return {fp,stamp,merge,sig,sameAs,deck,mergeDeck,restamp,restampRecs,battlesFile,cleaned,restored,keep,kept,unkeep,label,setApp,seen};
})();
