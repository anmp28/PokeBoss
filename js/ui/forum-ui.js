/* ============ forum-ui.js — Interfaz pixel-art del Foro de PokéBoss ============
 * Autor / Desarrollo: Ancor Montalvo Pena
 */
window.G = window.G || {};
G.ForumUI = (() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let currentCategory = 'Todos';
  let currentPostId = null;
  let cachedPosts = [];
  let initialized = false;

  function init() {
    if (initialized) return;
    initialized = true;

    // Usar delegación de eventos en el documento para garantizar que funcione siempre
    document.addEventListener('click', e => {
      const navBtn = e.target.closest('#btn-nav-forum');
      if (navBtn) {
        e.preventDefault();
        e.stopPropagation();
        if (window.G && G.Audio) G.Audio.sfx('click');
        open();
        return;
      }

      const backBtn = e.target.closest('#forum-btn-back');
      if (backBtn) {
        e.preventDefault();
        e.stopPropagation();
        if (window.G && G.Audio) G.Audio.sfx('back');
        if (currentPostId) {
          currentPostId = null;
          renderMainView();
        } else {
          close();
        }
        return;
      }

      const newBtn = e.target.closest('#forum-btn-new');
      if (newBtn) {
        e.preventDefault();
        e.stopPropagation();
        if (window.G && G.Audio) G.Audio.sfx('confirm');
        openNewPostModal();
        return;
      }
    }, true);
  }

  function open() {
    document.querySelectorAll('.scr').forEach(el => el.classList.add('hidden'));
    const forumEl = $('scr-forum');
    if (forumEl) forumEl.classList.remove('hidden');
    currentPostId = null;
    loadPosts();
  }

  function close() {
    const forumEl = $('scr-forum');
    if (forumEl) forumEl.classList.add('hidden');
    if (G.BossMenuUI && typeof G.BossMenuUI.open === 'function') {
      G.BossMenuUI.open();
    } else {
      const hub = $('scr-boss-hub');
      if (hub) hub.classList.remove('hidden');
    }
  }

  async function loadPosts() {
    const listEl = $('forum-posts-list');
    if (listEl) listEl.innerHTML = '<p class="center sub" style="padding:30px">Cargando publicaciones del foro…</p>';
    
    if (!G.Forum || typeof G.Forum.getPosts !== 'function') {
      if (listEl) listEl.innerHTML = '<p class="center err" style="padding:20px">Error: Módulo G.Forum no cargado.</p>';
      return;
    }

    const { data, error } = await G.Forum.getPosts(currentCategory);
    if (error) {
      if (listEl) listEl.innerHTML = `<p class="center err" style="padding:20px">Error conectando con Supabase del Foro: ${esc(error.message || error)}</p>`;
      return;
    }
    cachedPosts = data || [];
    renderMainView();
  }

  function renderMainView() {
    const listEl = $('forum-posts-list');
    const detailEl = $('forum-post-detail');
    const titleEl = $('forum-header-title');
    const newBtn = $('forum-btn-new');

    if (detailEl) detailEl.classList.add('hidden');
    if (listEl) listEl.classList.remove('hidden');
    if (newBtn) newBtn.classList.remove('hidden');
    if (titleEl) titleEl.textContent = 'Foro PokéBoss';

    const catContainer = $('forum-categories');
    if (catContainer) {
      const cats = ['Todos', 'General', 'Builds', 'Sugerencias', 'Wiki'];
      catContainer.innerHTML = cats.map(c => `
        <button class="tab ${currentCategory === c ? 'on' : ''}" data-cat="${c}">${c}</button>
      `).join('');
      catContainer.querySelectorAll('.tab').forEach(b => {
        b.onclick = () => {
          if (window.G && G.Audio) G.Audio.sfx('select');
          currentCategory = b.dataset.cat;
          loadPosts();
        };
      });
    }

    if (!listEl) return;
    if (!cachedPosts.length) {
      listEl.innerHTML = '<p class="center sub" style="padding:40px">No hay hilos en esta categoría todavía. ¡Sé el primero en crear uno!</p>';
      return;
    }

    listEl.innerHTML = cachedPosts.map(p => {
      const dateStr = new Date(p.created_at).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
      const catCol = p.category === 'Builds' ? '#5fe08a' : p.category === 'Sugerencias' ? '#ffcb3d' : p.category === 'Wiki' ? '#7ac9ff' : '#9da9c8';
      return `
        <div class="box forum-thread-card" data-id="${p.id}" style="cursor:pointer;margin-bottom:12px;padding:14px 18px;border-left:4px solid ${catCol};">
          <div class="row between" style="margin-bottom:6px">
            <span class="type" style="background:${catCol};color:#050914">${esc(p.category)}</span>
            <small class="sub" style="margin:0">${dateStr}</small>
          </div>
          <h3 style="margin:0 0 6px;color:#fff">${esc(p.title)}</h3>
          <div class="row between" style="font-size:13px;color:var(--muted)">
            <span>Por: <b>${esc(p.author_name)}</b></span>
            <span>Ver comentarios &rarr;</span>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.forum-thread-card').forEach(card => {
      card.onclick = () => {
        if (window.G && G.Audio) G.Audio.sfx('select');
        openThreadDetail(card.dataset.id);
      };
    });
  }

  async function openThreadDetail(postId) {
    currentPostId = postId;
    const listEl = $('forum-posts-list');
    const detailEl = $('forum-post-detail');
    const newBtn = $('forum-btn-new');
    const titleEl = $('forum-header-title');

    if (listEl) listEl.classList.add('hidden');
    if (newBtn) newBtn.classList.add('hidden');
    if (detailEl) {
      detailEl.classList.remove('hidden');
      detailEl.innerHTML = '<p class="center sub" style="padding:30px">Cargando hilo y respuestas…</p>';
    }
    if (titleEl) titleEl.textContent = 'Hilo del Foro';

    const { post, comments, error } = await G.Forum.getPostWithComments(postId);
    if (error || !post) {
      if (detailEl) detailEl.innerHTML = `<p class="center err">No se pudo cargar el hilo.</p>`;
      return;
    }

    const dateStr = new Date(post.created_at).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const catCol = post.category === 'Builds' ? '#5fe08a' : post.category === 'Sugerencias' ? '#ffcb3d' : post.category === 'Wiki' ? '#7ac9ff' : '#9da9c8';

    detailEl.innerHTML = `
      <div class="box" style="margin-bottom:16px;background:rgba(24,28,46,0.95)">
        <div class="row between" style="margin-bottom:8px">
          <span class="type" style="background:${catCol};color:#050914">${esc(post.category)}</span>
          <small class="sub" style="margin:0">${dateStr}</small>
        </div>
        <h2 style="color:#fff;margin-bottom:10px">${esc(post.title)}</h2>
        <div style="font-size:14px;color:var(--muted);margin-bottom:14px">Autor: <b style="color:#fff">${esc(post.author_name)}</b></div>
        <div style="white-space:pre-wrap;line-height:1.5;font-size:16px;color:#f6f8ff;background:rgba(0,0,0,0.25);padding:14px;border-radius:8px">${esc(post.content)}</div>
      </div>

      <h3 style="margin:18px 0 10px">Respuestas (${comments.length})</h3>
      <div id="forum-comments-list" style="display:flex;flex-direction:column;gap:10px;margin-bottom:20px">
        ${comments.length === 0 ? '<p class="sub">Aún no hay respuestas. ¡Sé el primero en responder!</p>' : ''}
        ${comments.map(c => {
          const cDate = new Date(c.created_at).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
          return `
            <div class="box" style="padding:12px 16px;background:rgba(13,16,28,0.8)">
              <div class="row between" style="font-size:13px;margin-bottom:6px">
                <b style="color:#7ac9ff">${esc(c.author_name)}</b>
                <span class="sub" style="margin:0">${cDate}</span>
              </div>
              <div style="white-space:pre-wrap;font-size:15px;color:#f6f8ff">${esc(c.content)}</div>
            </div>
          `;
        }).join('')}
      </div>

      <div class="box" style="background:rgba(24,28,46,0.95);padding:18px">
        <h3 style="margin-bottom:10px">Escribir respuesta</h3>
        <form id="forum-comment-form">
          <div style="margin-bottom:10px">
            <label>Tu Apodo / Entrenador</label>
            <input type="text" id="comment-author" class="field" required placeholder="Ej. Ancor" value="${esc(localStorage.getItem('pokeboss_forum_author') || '')}">
          </div>
          <div style="margin-bottom:12px">
            <label>Mensaje</label>
            <textarea id="comment-content" class="field" rows="3" required placeholder="Escribe tu comentario o sugerencia..."></textarea>
          </div>
          <button type="submit" class="btn gold">Enviar respuesta</button>
        </form>
      </div>
    `;

    const commentForm = $('forum-comment-form');
    if (commentForm) {
      commentForm.onsubmit = async e => {
        e.preventDefault();
        const author = $('comment-author').value.trim() || 'Entrenador';
        const content = $('comment-content').value.trim();
        if (!content) return;

        localStorage.setItem('pokeboss_forum_author', author);
        const submitBtn = commentForm.querySelector('button[type="submit"]');
        submitBtn.disabled = true;
        submitBtn.textContent = 'Enviando...';

        const { ok, error } = await G.Forum.createComment(postId, author, content);
        if (ok) {
          if (window.G && G.Audio) G.Audio.sfx('confirm');
          if (window.G && G.UI) G.UI.toast('Comentario publicado');
          openThreadDetail(postId);
        } else {
          if (window.G && G.Audio) G.Audio.sfx('error');
          if (window.G && G.UI) G.UI.toast('Error al publicar: ' + (error?.message || 'Inténtalo de nuevo'));
          submitBtn.disabled = false;
          submitBtn.textContent = 'Enviar respuesta';
        }
      };
    }
  }

  function openNewPostModal() {
    const existing = $('scr-forum-new');
    if (existing) existing.remove();

    const savedAuthor = localStorage.getItem('pokeboss_forum_author') || '';

    const modal = document.createElement('div');
    modal.id = 'scr-forum-new';
    modal.className = 'scr dim';
    modal.innerHTML = `
      <div class="box" style="width:min(520px, 95%);">
        <h2>Crear Nuevo Hilo</h2>
        <p class="sub">Comparte tus builds, dudas o sugerencias con la comunidad de PokéBoss.</p>
        <form id="forum-new-form">
          <div style="margin-bottom:10px">
            <label>Tu Apodo / Entrenador</label>
            <input type="text" id="new-author" class="field" required placeholder="Ej. Ancor" value="${esc(savedAuthor)}">
          </div>
          <div style="margin-bottom:10px">
            <label>Categoría</label>
            <select id="new-category" class="field">
              <option value="General">General</option>
              <option value="Builds">Builds</option>
              <option value="Sugerencias">Sugerencias</option>
              <option value="Wiki">Wiki</option>
            </select>
          </div>
          <div style="margin-bottom:10px">
            <label>Título del hilo</label>
            <input type="text" id="new-title" class="field" required placeholder="Ej. Guía definitiva para derrotar a Arceus en Guantelete">
          </div>
          <div style="margin-bottom:16px">
            <label>Contenido</label>
            <textarea id="new-content" class="field" rows="5" required placeholder="Describe tu build, estrategia o propuesta..."></textarea>
          </div>
          <div class="row" style="justify-content:flex-end;gap:10px">
            <button type="button" class="btn ghost" id="new-cancel">Cancelar</button>
            <button type="submit" class="btn gold">Publicar Hilo</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(modal);

    modal.querySelector('#new-cancel').onclick = () => {
      if (window.G && G.Audio) G.Audio.sfx('back');
      modal.remove();
    };

    modal.querySelector('#forum-new-form').onsubmit = async e => {
      e.preventDefault();
      const author = $('new-author').value.trim() || 'Entrenador';
      const category = $('new-category').value;
      const title = $('new-title').value.trim();
      const content = $('new-content').value.trim();

      if (!title || !content) return;
      localStorage.setItem('pokeboss_forum_author', author);

      const submitBtn = modal.querySelector('button[type="submit"]');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Publicando...';

      const { ok, data, error } = await G.Forum.createPost(author, title, content, category);
      if (ok && data) {
        if (window.G && G.Audio) G.Audio.sfx('confirm');
        if (window.G && G.UI) G.UI.toast('¡Hilo publicado con éxito!');
        modal.remove();
        currentCategory = category;
        loadPosts();
        openThreadDetail(data.id);
      } else {
        if (window.G && G.Audio) G.Audio.sfx('error');
        if (window.G && G.UI) G.UI.toast('Error al publicar: ' + (error?.message || 'Inténtalo de nuevo'));
        submitBtn.disabled = false;
        submitBtn.textContent = 'Publicar Hilo';
      }
    };
  }

  // Inicializar inmediatamente al cargar el script por si acaso
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  return { init, open };
})();
