/* ============ forum.js — Cliente independiente de Supabase y operaciones del Foro ============
 * Autor / Desarrollo: Ancor Montalvo Pena
 */
window.G = window.G || {};
G.Forum = (() => {
  let client = null;
  let initPromise = null;

  async function initClient() {
    if (client) return client;
    if (initPromise) return initPromise;
    initPromise = (async () => {
      try {
        if (!G.FORUM_CONFIG || !G.FORUM_CONFIG.url || !G.FORUM_CONFIG.anonKey) {
          return null;
        }
        let sb = window.supabase;
        if (!sb || typeof sb.createClient !== 'function') {
          await new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js';
            s.async = true;
            s.onload = () => resolve(window.supabase);
            s.onerror = () => reject(new Error('No se pudo cargar el SDK UMD de Supabase para el foro'));
            document.head.appendChild(s);
          });
          sb = window.supabase;
        }
        client = sb.createClient(G.FORUM_CONFIG.url, G.FORUM_CONFIG.anonKey);
        return client;
      } catch (e) {
        console.warn('[Foro] Error inicializando cliente independiente:', e);
        return null;
      }
    })();
    return initPromise;
  }

  async function getPosts(category = 'Todos') {
    const sb = await initClient();
    if (!sb) return { data: [], error: 'Cliente de foro no disponible' };
    let query = sb.from('posts').select('*').eq('is_hidden', false).order('created_at', { ascending: false });
    if (category && category !== 'Todos') {
      query = query.eq('category', category);
    }
    const { data, error } = await query;
    return { data: data || [], error };
  }

  async function getPostWithComments(postId) {
    const sb = await initClient();
    if (!sb) return { post: null, comments: [], error: 'Cliente no disponible' };
    const pRes = await sb.from('posts').select('*').eq('id', postId).single();
    const cRes = await sb.from('comments').select('*').eq('post_id', postId).eq('is_hidden', false).order('created_at', { ascending: true });
    return {
      post: pRes.data || null,
      comments: cRes.data || [],
      error: pRes.error || cRes.error
    };
  }

  async function createPost(authorName, title, content, category) {
    const sb = await initClient();
    if (!sb) return { ok: false, error: 'Cliente no disponible' };
    const { data, error } = await sb.from('posts').insert([{
      author_name: authorName || 'Entrenador',
      title,
      content,
      category: category || 'General',
      is_hidden: false
    }]).select().single();
    return { ok: !error, data, error };
  }

  async function createComment(postId, authorName, content) {
    const sb = await initClient();
    if (!sb) return { ok: false, error: 'Cliente no disponible' };
    const { data, error } = await sb.from('comments').insert([{
      post_id: postId,
      author_name: authorName || 'Entrenador',
      content,
      is_hidden: false
    }]).select().single();
    return { ok: !error, data, error };
  }

  return {
    initClient,
    getPosts,
    getPostWithComments,
    createPost,
    createComment
  };
})();
