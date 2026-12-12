const CDEnv=(()=>{
  const h=String(location.hostname||'').toLowerCase();
  /* dev is a test copy whose first address part ends in "-dev" (the dev Worker, champions-deck-dev.<account>.workers.dev),
     a local test server, or any bare IP address (a preview server on the local network). Prod is never an IP. */
  const PROD='https://champions-deck.com';
  const dev=/^[a-z0-9-]+-dev\./.test(h)||h==='localhost'||/^\d{1,3}(\.\d{1,3}){3}$/.test(h);
  /* our own site's address: the relay (/api/fetch) and Extract (/extract/) come from the site serving the page.
     Any web address that isn't a local test serves itself, so a new domain (or a fork on its own site) works with no change here; a file or a local
     preview server uses PROD's. */
  const site=(!dev&&/^https?:$/.test(location.protocol||''))?location.origin:PROD;
  /* "champions-deck-backup_dev-2026-10-25-0130.json": _dev ends the name, before the date stamp or save number */
  function name(n){if(!dev||!n)return n;n=String(n);if(/_dev(?=[-.]|$)/.test(n))return n;
    const m=n.match(/^(.*?)((?:-\d{4}-\d{2}-\d{2}-\d{4}|-\d{4})?\.[a-z0-9]+)$/i);return m?m[1]+'_dev'+m[2]:n+'_dev';}
  /* every download in both apps is an <a download> click, so renaming there catches every export, now and later */
  if(dev){try{const click=HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click=function(){if(this.hasAttribute('download'))this.download=name(this.download);return click.apply(this,arguments);};}catch(e){}}
  /* fresh = this page was opened anew (a link, the app strip, the
     Hub, a typed address), not reloaded and not reached with Back or Forward, and has no address of its own after #. Apps start
     on their home page when fresh and keep your place otherwise. */
  let fresh=true;try{const n=performance.getEntriesByType('navigation')[0];if(n&&n.type!=='navigate')fresh=false;}catch(e){}
  if(/^#./.test(location.hash||''))fresh=false;
  return {dev,name,site,fresh};
})();