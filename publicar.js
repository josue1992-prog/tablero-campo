// Botón «Publicar para todos»: sube data.json al repositorio desde la pestaña «Cargar data» (solo con ?editar).
// Lo usan los dos tableros. La clave de GitHub la crea la persona que publica: se guarda solo en su navegador y
// se envía solo a api.github.com. Nunca se debe escribir una clave en este archivo ni en el repositorio.
window.PUBLICAR = (() => {
  const REPO = 'josue1992-prog/tablero-campo';
  const API = 'https://api.github.com/repos/' + REPO;
  const LS = 'zaazClaveGitHub', TAG = 'zaaz-aesgcm-v1';
  const CREAR = 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({
    name: 'Tablero Zaaz', description: 'Publicar la data del tablero', target_name: REPO.split('/')[0], expires_in: '90', contents: 'write'
  });
  const ESPERA = 10000, INTENTOS = 48; // revisa hasta 8 minutos si la web ya muestra la data nueva

  // cfg: { ruta, pendiente(), resumen(), preparar(), kdf, alVer() }. Todo el estado vive aquí porque la pestaña se redibuja.
  let cfg = null, borrador = '', ocupado = false, msg = null, enMemoria = '';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const clave = () => { try { return localStorage.getItem(LS) || enMemoria; } catch (e) { return enMemoria; } };
  const olvidar = () => { enMemoria = ''; try { localStorage.removeItem(LS); } catch (e) { } };
  const falla = (t, extra) => Object.assign(new Error(t), extra);

  async function pedir(ruta, k, opt = {}) {
    let r;
    try {
      r = await fetch(API + ruta, {
        ...opt, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + k, 'X-GitHub-Api-Version': '2022-11-28' }
      });
    } catch (e) { throw falla('No se pudo conectar con GitHub. Revisa tu internet y vuelve a intentar.'); }
    if (r.ok) return r.json();
    if (r.status === 401) throw falla('GitHub no acepta la clave: venció, se borró o se copió incompleta. Crea una nueva.', { claveMala: true, status: 401 });
    if (r.status === 429 || (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0')) throw falla('GitHub recibió demasiados pedidos. Espera unos minutos y vuelve a intentar.', { status: r.status });
    if (r.status === 403 || r.status === 404) throw falla('La clave no tiene permiso para publicar. Crea otra: elige el repositorio tablero-campo y deja el permiso «Contents» en «Read and write».', { claveMala: true, status: r.status });
    throw falla('GitHub no pudo guardar el archivo (error ' + r.status + '). Vuelve a intentar en unos minutos.', { status: r.status });
  }
  // La lectura funciona con cualquier clave porque el repositorio es público. Crear un blob suelto exige el permiso
  // de escritura y no cambia ningún archivo ni la historia.
  const probar = k => pedir('/git/blobs', k, { method: 'POST', body: JSON.stringify({ content: 'prueba', encoding: 'utf-8' }) });

  function revisarCifrado(texto) {
    let o = null; try { o = JSON.parse(texto); } catch (e) { }
    const campos = o ? Object.keys(o).sort().join() : '';
    if (campos !== 'ct,enc,iv,kdf' || o.enc !== TAG || !o.iv || !o.ct || o.kdf.salt !== cfg.kdf.salt) throw falla('La data no está cifrada con la contraseña del tablero, así que no se publicó.');
    return o;
  }
  async function subir(texto, k) {
    const corte = cfg.ruta.lastIndexOf('/'), carpeta = corte < 0 ? '' : cfg.ruta.slice(0, corte), nombre = cfg.ruta.slice(corte + 1);
    const content = btoa(texto); // el archivo cifrado es solo ASCII
    for (let i = 0; ; i++) {
      // se lista la carpeta porque da el sha sin bajar el archivo, que pesa varios MB
      const actual = (await pedir('/contents/' + carpeta, k)).find(f => f.name === nombre);
      try {
        return await pedir('/contents/' + cfg.ruta, k, { method: 'PUT', body: JSON.stringify({ message: 'Actualizar ' + cfg.ruta + ' desde el tablero', content, ...(actual ? { sha: actual.sha } : {}) }) });
      } catch (e) { if (e.status !== 409 || i >= 2) throw e; } // alguien guardó otro cambio a la vez: leer de nuevo y reintentar
    }
  }
  // Pide la misma dirección que usan los visitantes, para no avisar antes de tiempo. Pesa varios MB: basta el inicio del archivo, donde está el iv, que cambia en cada publicación
  async function yaSeVe(iv) {
    try {
      const r = await fetch('data.json', { cache: 'no-store', headers: { Range: 'bytes=0-399' } });
      return r.ok && (await r.text()).slice(0, 400).includes('"iv":"' + iv + '"');
    } catch (e) { return false; }
  }
  async function esperar(iv, generado) {
    for (let i = 0; i < INTENTOS; i++) {
      await new Promise(ok => setTimeout(ok, ESPERA));
      if (msg?.iv !== iv) return; // hubo otra publicación
      if (await yaSeVe(iv)) { if (msg?.iv === iv) { avisar('ok', 'Listo: la data nueva ya está publicada. Quien tenga el link de vista la verá al recargar la página.'); cfg.alVer(generado); } return; }
    }
    if (msg?.iv === iv) avisar('run', 'La data ya se guardó en GitHub, pero la web está tardando más de lo normal en mostrarla. No hace falta publicar de nuevo; revisa el link de vista en unos minutos.');
  }

  const avisar = (tipo, texto, iv) => { msg = { tipo, texto, iv }; pintar(); };
  async function publicar() {
    if (ocupado) return;
    ocupado = true; avisar('run', 'Publicando… no cierres esta página.');
    try {
      const generado = cfg.pendiente(), texto = await cfg.preparar(), { iv } = revisarCifrado(texto);
      await subir(texto, clave());
      ocupado = false; avisar('run', 'Guardado en GitHub. Falta que la web se actualice; suele tardar unos minutos. Ya puedes cerrar esta página si quieres.', iv);
      esperar(iv, generado);
    } catch (e) {
      ocupado = false; if (e.claveMala) olvidar();
      avisar('err', e.message);
    }
  }
  async function guardar() {
    if (ocupado) return;
    const k = borrador.trim();
    if (!/^github_pat_\w+$/.test(k)) return avisar('err', /^gh[a-z]_/.test(k) ? 'Esa clave es de otro tipo y da acceso a todos tus repositorios. Crea una con el botón del paso 1.' : 'Pega la clave completa. Empieza con «github_pat_».');
    ocupado = true; avisar('run', 'Comprobando la clave…');
    try {
      await probar(k); borrador = ''; enMemoria = k;
      let ok = true; try { localStorage.setItem(LS, k); } catch (e) { ok = false; }
      ocupado = false; avisar('ok', ok ? 'Clave guardada en este navegador.' : 'La clave funciona, pero este navegador no permite guardarla: tendrás que pegarla de nuevo la próxima vez.');
    } catch (e) { ocupado = false; avisar('err', e.message); }
  }

  function cuerpo() {
    const dis = ocupado ? ' disabled' : '';
    const estado = `<ul class="steps" role="status" style="margin:10px 0 0">${msg ? `<li class="${msg.tipo}">${esc(msg.texto)}</li>` : ''}</ul>`;
    if (!clave()) return `<div class="cap">Configúralo una sola vez en este navegador. Necesitas entrar a GitHub con la cuenta <b>${esc(REPO.split('/')[0])}</b>.</div>
      <ol class="howto" style="margin:0">
        <li><a href="${esc(CREAR)}" target="_blank" rel="noopener"><b>Abre esta página de GitHub</b></a>. El nombre, el vencimiento (90 días) y el permiso ya vienen llenos.</li>
        <li>En <b>Repository access</b> marca <b>Only select repositories</b> y elige <b>tablero-campo</b>.</li>
        <li>Baja, pulsa <b>Generate token</b> y copia la clave que aparece. Empieza con «github_pat_».</li>
        <li><label for="pubClave">Pégala aquí. No la compartas ni la envíes por chat.</label>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px"><input id="pubClave" type="password" autocomplete="off" spellcheck="false" placeholder="github_pat_…" value="${esc(borrador)}"${dis} style="flex:1;min-width:180px;border:1px solid var(--line);border-radius:10px;padding:8px 10px"><button class="btn pri" id="pubGuardar" type="button"${dis}>Guardar clave</button></div></li>
      </ol>${estado}
      <div class="cap" style="margin:10px 0 0">La clave queda solo en este navegador, así que no la guardes en una computadora compartida. Solo permite cambiar los archivos de este tablero.</div>`;
    const hay = cfg.pendiente();
    return `<div class="cap">${hay ? 'Se publicará: <b>' + esc(cfg.resumen()) + '</b>. Reemplaza la data que ven los demás.' : 'No hay data nueva por publicar. Primero carga el Excel aquí arriba.'}</div>
      <button class="btn pri" id="pubIr" type="button"${hay && !ocupado ? '' : ' disabled'} style="${hay && !ocupado ? '' : 'opacity:.55;cursor:default'}">Publicar para todos</button>
      ${estado}
      <div class="cap" style="margin:10px 0 0">La data se sube cifrada; el Excel no se sube. <button id="pubOlvidar" type="button"${dis} style="border:0;background:none;padding:0;color:var(--mor-600);text-decoration:underline;cursor:pointer;font:inherit">Borrar la clave de este navegador</button></div>`;
  }
  function pintar() {
    const el = document.getElementById('publicar'); if (!el || !cfg) return;
    const conFoco = document.activeElement && document.activeElement.id === 'pubClave';
    el.innerHTML = cuerpo();
    const de = id => document.getElementById(id), inp = de('pubClave');
    if (inp) {
      inp.oninput = () => { borrador = inp.value; };
      inp.onkeydown = e => { if (e.key === 'Enter') guardar(); };
      de('pubGuardar').onclick = guardar; if (conFoco) inp.focus();
    } else {
      de('pubIr').onclick = publicar;
      de('pubOlvidar').onclick = () => { olvidar(); avisar('ok', 'Clave borrada de este navegador. Para anularla del todo, bórrala también en GitHub: Settings → Developer settings → Fine-grained tokens.'); };
    }
  }
  return {
    html: () => '<div class="card" style="margin-top:14px"><h3>Publicar para todos</h3><div id="publicar"></div></div>',
    activar(c) { cfg = c; pintar(); }
  };
})();
