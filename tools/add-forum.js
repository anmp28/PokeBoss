const fs = require('fs');

let dev = fs.readFileSync('dev.html', 'utf8');

// 1. Add scripts before dev.html scripts end or before game.js
if (!dev.includes('forum-config.js')) {
  dev = dev.replace('<!-- juego -->', '<!-- foro -->\n<script defer src="js/core/forum-config.js"></script>\n<script defer src="js/systems/forum.js"></script>\n<script defer src="js/ui/forum-ui.js"></script>\n<!-- juego -->');
}

// 2. Add forum button
const forumBtnHtml = `
          <button id="btn-nav-forum" class="box pb-nav-card forum-card" type="button" style="grid-column: span 2; border: 2px solid var(--gold); background: linear-gradient(180deg, #182852, #0d1630); box-shadow: 0 0 0 3px var(--edge-out), inset 0 0 0 2px var(--edge-in);">
            <span class="pb-nav-ico" style="background:rgba(255,255,255,0.08); width:40px; height:40px; display:flex; align-items:center; justify-content:center; border-radius:8px;">
              <svg width="24" height="24" viewBox="0 0 24 24" style="image-rendering:pixelated">
                <path d="M3 4h18v12H7l-4 4V4z" fill="#f6f8ff" stroke="#04050a" stroke-width="2"/>
                <path d="M6 8h12M6 11h8" stroke="#4fb4ff" stroke-width="2" stroke-linecap="round"/>
              </svg>
            </span>
            <div style="text-align:left;">
              <strong style="font-size:18px; color:var(--gold); display:block; font-family:var(--font); text-shadow:2px 2px 0 #04050a;">Foro</strong>
              <small style="font-size:13px; color:#e9eef8; display:block;">Builds, sugerencias y wiki</small>
            </div>
          </button>`;

if (!dev.includes('btn-nav-forum')) {
  dev = dev.replace('<button id="btn-nav-admin"', forumBtnHtml + '\n          <button id="btn-nav-admin"');
}

// 3. Add scr-forum section
const forumSecHtml = `
<!-- ====== POKÉBOSS: FORO COMUNITARIO ====== -->
<section id="scr-forum" class="scr dim hidden">
  <div class="box wide center" style="width:min(850px, 95%); height:85vh; display:flex; flex-direction:column; text-align:left;">
    <div class="row between" style="margin-bottom:14px; align-items:center; border-bottom:2px solid var(--edge-in); padding-bottom:10px;">
      <div class="row" style="gap:10px">
        <button id="forum-btn-back" class="btn small ghost">&larr; Volver</button>
        <h2 id="forum-header-title" style="margin:0; font-size:22px; color:var(--gold)">Foro PokéBoss</h2>
      </div>
      <div class="row" style="gap:10px">
        <button id="forum-btn-new" class="btn gold small">+ Nuevo Hilo</button>
      </div>
    </div>
    
    <div id="forum-categories" class="tabs" style="margin-bottom:14px; flex-shrink:0;"></div>

    <div id="forum-posts-list" style="flex:1; overflow-y:auto; padding-right:4px;"></div>
    <div id="forum-post-detail" class="hidden" style="flex:1; overflow-y:auto; padding-right:4px;"></div>

    <footer style="margin-top:10px; text-align:center; font-size:12px; color:var(--muted); flex-shrink:0;">
      Foro comunitario independiente · PokéBoss · Hecho por: Ancor Montalvo Pena
    </footer>
  </div>
</section>
`;

if (!dev.includes('scr-forum')) {
  dev = dev.replace('<!-- datos generados y núcleo base -->', forumSecHtml + '\n<!-- datos generados y núcleo base -->');
}

fs.writeFileSync('dev.html', dev, 'utf8');

// Also update index.html similarly
let idx = fs.readFileSync('index.html', 'utf8');
if (!idx.includes('forum-config.js')) {
  idx = idx.replace('<!-- datos generados y núcleo base -->', '<!-- foro -->\n<script defer src="js/core/forum-config.js?v=pb8"></script>\n<script defer src="js/systems/forum.js?v=pb8"></script>\n<script defer src="js/ui/forum-ui.js?v=pb8"></script>\n<!-- datos generados y núcleo base -->');
}
if (!idx.includes('btn-nav-forum')) {
  idx = idx.replace('<button id="btn-nav-admin"', forumBtnHtml + '\n          <button id="btn-nav-admin"');
}
if (!idx.includes('scr-forum')) {
  idx = idx.replace('<!-- ====== POKÉBOSS: SALA DE RECOMPENSAS', forumSecHtml + '\n<!-- ====== POKÉBOSS: SALA DE RECOMPENSAS');
}
fs.writeFileSync('index.html', idx, 'utf8');

console.log('dev.html and index.html updated successfully with forum.');
