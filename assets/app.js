(function(){
'use strict';
var root=document.documentElement;
var saved=localStorage.getItem('wavecut_theme');
if(saved)root.dataset.theme=saved;
document.addEventListener('DOMContentLoaded',function(){
  var t=document.getElementById('themeBtn');
  function label(){ if(t)t.textContent=root.dataset.theme==='light'?'🌙 Dark':'☀️ Light'; }
  label();
  if(t)t.addEventListener('click',function(){ root.dataset.theme=root.dataset.theme==='light'?'dark':'light'; localStorage.setItem('wavecut_theme',root.dataset.theme); label(); });
  var m=document.getElementById('menuBtn'),n=document.getElementById('navLinks');
  if(m&&n)m.addEventListener('click',function(){n.classList.toggle('open');});
  /* Recent tools */
  var slug=document.body.dataset.tool;
  if(slug){
    try{
      var rec=JSON.parse(localStorage.getItem('wavecut_recent')||'[]').filter(function(x){return x.slug!==slug;});
      rec.unshift({slug:slug,title:document.body.dataset.toolTitle||slug});
      localStorage.setItem('wavecut_recent',JSON.stringify(rec.slice(0,4)));
    }catch(e){}
  }
  var box=document.getElementById('recentTools');
  if(box){
    try{
      var items=JSON.parse(localStorage.getItem('wavecut_recent')||'[]');
      if(items.length){ box.innerHTML=items.map(function(x){return '<a class="pill" href="'+x.slug+'/">'+x.title+'</a>';}).join(''); }
      else box.innerHTML='<span class="muted">Tools you open will appear here for quick access.</span>';
    }catch(e){}
  }
  /* Homepage search */
  var s=document.getElementById('toolSearch');
  if(s){
    s.addEventListener('input',function(){
      var q=s.value.toLowerCase().trim(), shown=0;
      document.querySelectorAll('.tool-card').forEach(function(c){
        var hit=!q||c.dataset.search.toLowerCase().indexOf(q)>-1;
        c.style.display=hit?'':'none'; if(hit)shown++;
      });
      var none=document.getElementById('noResults'); if(none)none.style.display=shown?'none':'block';
    });
  }
});
})();
