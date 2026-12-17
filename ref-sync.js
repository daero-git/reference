// Progress sync for the Reference pages (running, lifting), the same way the SLE French app does it:
// a secret GitHub gist on Nick's account holds one JSON file per page. The token (gist permission only)
// is stored in this browser under 'sleGistToken', shared with the French app on the same site.
// Usage in a page:  RefSync.init({file:'running.json', key:'running_log', merge:(local,remote)=>merged, onRemote:()=>render()})
//                   and call RefSync.changed() after every save.
(function(){
  'use strict';
  const DESC='Reference pages sync (private)', TOK='sleGistToken', GID='refGistId';
  const tok=()=>localStorage.getItem(TOK)||'';
  let cfg=null, timer=null, busy=false, again=false, msg='', err=null;

  // Setup link from another device: #sync=<token> (shown as a QR code by the French app's "Add a device").
  (function(){ const m=location.hash.match(/^#sync=([\w-]{20,})$/); if(!m) return;
    try{ history.replaceState(null,'',location.pathname+location.search); }catch(e){}
    if(tok()!==m[1]&&confirm('Turn on sync on this device?')){ localStorage.setItem(TOK,m[1]); localStorage.removeItem(GID); } })();

  function gh(path,opt){ opt=opt||{}; return fetch('https://api.github.com'+path,{method:opt.method||'GET',cache:'no-store',body:opt.body,
    headers:Object.assign({'Authorization':'Bearer '+tok(),'Accept':'application/vnd.github+json'},opt.body?{'Content-Type':'application/json'}:{})}); }
  async function fail(r,what){ if(r.status===401) return new Error('GitHub rejected the token (expired or mistyped?)');
    if(r.status===403) return new Error('the token is missing the “gist” permission'); return new Error(what+' '+r.status); }
  async function gistId(){
    let id=localStorage.getItem(GID); if(id) return id;
    for(let p=1;p<=10;p++){ const r=await gh('/gists?per_page=100&page='+p); if(!r.ok) throw await fail(r,'list');
      const L=await r.json(); const g=L.find(x=>x.description===DESC); if(g){ localStorage.setItem(GID,g.id); return g.id; } if(L.length<100) break; }
    const r=await gh('/gists',{method:'POST',body:JSON.stringify({description:DESC,public:false,files:{'README.md':{content:'Sync data for the Reference pages (running, lifting). Written by the pages; edit with care.'}}})});
    if(!r.ok) throw await fail(r,'create'); id=(await r.json()).id; localStorage.setItem(GID,id); return id;
  }
  async function pull(){ const id=await gistId(); const r=await gh('/gists/'+id);
    if(r.status===404){ localStorage.removeItem(GID); return pull(); } if(!r.ok) throw await fail(r,'get');
    const f=(await r.json()).files[cfg.file]; if(!f) return {id,data:null};
    let t=f.content; if(f.truncated){ const rr=await fetch(f.raw_url,{cache:'no-store'}); t=await rr.text(); }
    return {id,data:t?JSON.parse(t):null}; }
  const local=()=>{ try{ return JSON.parse(localStorage.getItem(cfg.key)||'null'); }catch(e){ return null; } };

  async function syncNow(){
    if(!tok()||!cfg) return false; if(busy){ again=true; return false; } busy=true;
    try{
      const {id,data}=await pull(), L=local();
      const merged=data==null?L:(L==null?data:cfg.merge(L,data));
      if(merged!=null&&JSON.stringify(merged)!==JSON.stringify(data))
        { const r=await gh('/gists/'+id,{method:'PATCH',body:JSON.stringify({files:{[cfg.file]:{content:JSON.stringify(merged)}}})}); if(!r.ok) throw await fail(r,'save'); }
      if(merged!=null&&JSON.stringify(merged)!==JSON.stringify(L)){ localStorage.setItem(cfg.key,JSON.stringify(merged)); cfg.onRemote&&cfg.onRemote(); }
      err=null; msg='Synced '+new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
    }catch(e){ err=e; msg=/token|permission/.test(e.message)?'Sync stopped: '+e.message:'Offline? Saved on this device; syncs later.'; }
    busy=false; paint(); if(again){ again=false; setTimeout(syncNow,500); } return !err;
  }

  // ── small ☁ button + panel, bottom-right ──
  const css=`#rs-btn{position:fixed;right:14px;bottom:14px;z-index:9999;font:14px/1 system-ui,-apple-system,"Segoe UI",sans-serif;background:#2f5d8a;color:#fff;border:none;border-radius:20px;padding:9px 13px;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.3)}
#rs-btn.err{background:#b42318}#rs-btn.off{background:#555}
#rs-pan{position:fixed;right:14px;bottom:60px;z-index:9999;width:min(340px,calc(100vw - 28px));background:#fff;color:#1d2433;border:1px solid #ccc;border-radius:10px;padding:14px;font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.3)}
#rs-pan h3{margin:0 0 6px;font-size:16px}#rs-pan p{margin:6px 0}#rs-pan input{width:100%;padding:7px;margin:6px 0;border:1px solid #bbb;border-radius:6px;font:inherit}
#rs-pan button{font:inherit;padding:6px 11px;border-radius:6px;border:1px solid #2f5d8a;background:#2f5d8a;color:#fff;cursor:pointer;margin:4px 6px 0 0}
#rs-pan button.sec{background:#fff;color:#2f5d8a}#rs-pan a{color:#2f5d8a}#rs-pan .m{color:#666;font-size:12.5px}`;
  function paint(){
    const b=document.getElementById('rs-btn'); if(!b) return;
    b.textContent=tok()?(err?'☁ Sync problem':'☁ Synced'):'☁ Sync'; b.className=tok()?(err?'err':''):'off'; b.title=msg||'Sync between devices';
    const p=document.getElementById('rs-pan'); if(p&&!p.hidden) panel();
  }
  function panel(){
    const p=document.getElementById('rs-pan'); const url='https://github.com/settings/tokens/new?scopes=gist&description='+encodeURIComponent('Reference + SLE sync');
    p.innerHTML=tok()?`<h3>☁ Sync between devices</h3><p>On. This page saves to a secret gist on your GitHub account and merges with your other devices.</p><p class="m">${msg||''}</p>
      <button id="rs-now">Sync now</button><button class="sec" id="rs-off">Turn off here</button><button class="sec" id="rs-x">Close</button>`
     :`<h3>☁ Sync between devices</h3><p>Paste the same GitHub token you use for the French app (gist permission only). On daero-git.github.io it's shared automatically once the French app is connected.</p>
      <p class="m">No token yet? <a href="${url}" target="_blank" rel="noopener">Create one</a>: tick only <b>gist</b>, generate, copy.</p>
      <input type="password" id="rs-tok" placeholder="ghp_… or github_pat_… (or a setup link)" autocomplete="off"><div class="m" id="rs-msg"></div>
      <button id="rs-on">Connect</button><button class="sec" id="rs-x">Close</button>`;
    const on=(id,f)=>{ const e=document.getElementById(id); if(e) e.onclick=f; };
    on('rs-x',()=>{ p.hidden=true; });
    on('rs-now',()=>{ msg='Syncing…'; paint(); syncNow(); });
    on('rs-off',()=>{ if(!confirm('Stop syncing on this device? Your data here stays. (This also turns off sync for the French app in this browser.)')) return; localStorage.removeItem(TOK); localStorage.removeItem(GID); err=null; msg=''; paint(); panel(); });
    on('rs-on',async()=>{ let t=document.getElementById('rs-tok').value.trim(); const m=t.match(/#sync=([\w-]{20,})/); if(m) t=m[1];
      const out=document.getElementById('rs-msg'); if(!/^(ghp_|github_pat_|gho_)\w{20,}/.test(t)){ out.textContent='That doesn’t look like a GitHub token.'; return; }
      localStorage.setItem(TOK,t); localStorage.removeItem(GID); out.textContent='Connecting…';
      if(await syncNow()){ panel(); } else { const why=err?err.message:'error'; localStorage.removeItem(TOK); localStorage.removeItem(GID); err=null; msg=''; paint(); panel(); document.getElementById('rs-msg').textContent='Couldn’t connect: '+why+'. Nothing changed.'; } });
  }
  function mount(){
    if(document.getElementById('rs-btn')) return;
    const st=document.createElement('style'); st.textContent=css; document.head.appendChild(st);
    const b=document.createElement('button'); b.id='rs-btn'; b.type='button'; document.body.appendChild(b);
    const p=document.createElement('div'); p.id='rs-pan'; p.hidden=true; document.body.appendChild(p);
    b.onclick=()=>{ p.hidden=!p.hidden; if(!p.hidden) panel(); }; paint();
  }

  window.RefSync={
    init(c){ cfg=c; if(document.body) mount(); else document.addEventListener('DOMContentLoaded',mount);
      window.addEventListener('focus',()=>{ if(tok()) syncNow(); }); if(tok()) syncNow(); },
    changed(){ if(!tok()) return; clearTimeout(timer); timer=setTimeout(syncNow,3000); },
    syncNow
  };
})();
