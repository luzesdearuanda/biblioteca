/* Versão 2.6 — endereçamento estilo WMS, etapas 2 a 4 (depende de app.js e estantes.js).
   - Leitor contínuo pela câmera: QR do vão (END:M1-3-E), QR da etiqueta do exemplar (LIV-0001-ESP) ou ISBN da contracapa.
   - Alocação em lote, "Guardar em" depois da devolução e histórico de endereços (aba Movimentacoes).
   - Auditoria por endereço (com correção de endereço na hora).
   - Vista 3D dos módulos, lista de separação dos pedidos por endereço e indicadores. */
(function () {
  if (!window.EST) return;
  const E = window.EST;
  I.cube = '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>';
  const ORIG = { lote: 'Leitura em lote', mover: 'Mudança manual', devolucao: 'Devolução', auditoria: 'Auditoria', texto: 'Local em texto', modulo: 'Ajuste de módulo' };
  const ordemEnd = en => { const es = (S.estantes || []).find(x => x.id === en.estanteId) || {}; return [es.ordem || 0, +en.nivel, 'ECDU'.indexOf(en.vao)]; };
  const cmpEnd = (a, b) => { const x = ordemEnd(a), y = ordemEnd(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
  const tituloDe = ex => (obra(ex.obraId) || {}).titulo || '';

  // movimentações novas chegam do servidor como linhas acrescentadas
  const aplicaOrig = applyChanges;
  applyChanges = function (ch) { aplicaOrig(ch); if (S && ch && ch.Movimentacoes) S.movimentos = (S.movimentos || []).concat(ch.Movimentacoes).slice(-400); };

  /* ---------- leitor contínuo (QR e código de barras) ---------- */
  const BDU = 'https://cdn.jsdelivr.net/npm/barcode-detector@3.2.2/dist/es/ponyfill.js';
  const LT = { det: null, ult: '', ultT: 0, ocupado: false, opt: null };
  async function detector() {
    if (LT.det) return LT.det;
    const fm = ['qr_code', 'ean_13'];
    if ('BarcodeDetector' in window) { try { const f = await window.BarcodeDetector.getSupportedFormats(); if (fm.every(x => f.includes(x))) return (LT.det = new window.BarcodeDetector({ formats: fm })); } catch (e) { } }
    const m = await import(BDU); return (LT.det = new m.BarcodeDetector({ formats: fm }));
  }
  function leitor(opt) {
    pararCamera(); LT.opt = opt; LT.ult = ''; LT.ocupado = false;
    const cam = podeEscanear();
    openModal(`<h2>${esc(opt.titulo)}</h2><p class="small muted">${opt.dica}</p>
      ${cam ? `<div class="scan-box wl-box"><video id="scan-video" playsinline muted autoplay></video><div class="scan-frame wl-frame"><span class="scan-line"></span></div><div class="scan-status" id="scan-st" role="status">Abrindo a câmera…</div></div>
      <div class="scan-tools"><button type="button" class="btn sm" data-act="scanTorch" id="scan-torch" aria-pressed="false" hidden>${ic('flash')} Lanterna</button></div>`
        : '<div class="note info"><span>Este navegador não permite usar a câmera aqui. Digite os códigos abaixo (ou use um leitor USB, que digita sozinho).</span></div><div class="scan-status" id="scan-st" role="status"></div>'}
      <form class="inline" data-form="wmsManual" novalidate><label class="sr" for="wl-man">Digitar código</label><input id="wl-man" autocomplete="off" autocapitalize="characters" placeholder="${esc(opt.placeholder || 'Nº da etiqueta, ISBN ou endereço (M1-3-E)')}"><button class="btn">OK</button></form>
      <div id="wl-painel">${opt.painel()}</div>
      <div class="modal-actions"><button type="button" class="btn primary" data-act="wmsFim">Concluir</button></div>`);
    const m = $('#modal-root .modal'); if (m) m.classList.add('modal-wl');
    if (cam) camera(); else setTimeout(() => { const i = $('#wl-man'); if (i) i.focus(); }, 60);
  }
  async function camera() {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } }); }
    catch (e) { scanStatus(e && e.name === 'NotAllowedError' ? 'A câmera está bloqueada para este site. Libere nas permissões do navegador ou digite os códigos abaixo.' : 'Não foi possível abrir a câmera. Digite os códigos abaixo.', true); return; }
    const v = $('#scan-video'); if (!v) { stream.getTracks().forEach(t => t.stop()); return; }
    SCAN.stream = stream; v.srcObject = stream; try { await v.play(); } catch (e) { }
    const track = stream.getVideoTracks()[0], cap = track && track.getCapabilities ? track.getCapabilities() : {};
    if (cap.focusMode && cap.focusMode.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => { });
    if (cap.torch && $('#scan-torch')) $('#scan-torch').hidden = false;
    let det; try { scanStatus('Carregando o leitor…'); det = await detector(); } catch (e) { scanStatus('Não foi possível carregar o leitor. Confira a internet ou digite os códigos.', true); return; }
    if (SCAN.stream !== stream) return;
    scanStatus(LT.opt.pronto || 'Aponte para o QR ou o código de barras.');
    quadro(det, stream);
  }
  function quadro(det, stream) {
    const v = $('#scan-video'); if (SCAN.stream !== stream || !v) return;
    const prox = () => { if (SCAN.stream === stream) SCAN.timer = setTimeout(() => quadro(det, stream), 140); };
    if (v.readyState < 2 || !v.videoWidth || LT.ocupado) { prox(); return; }
    det.detect(v).then(cods => {
      if (SCAN.stream !== stream) return;
      const c = cods.find(x => x.rawValue && (x.rawValue !== LT.ult || Date.now() - LT.ultT > 2500));
      if (c) { LT.ult = c.rawValue; LT.ultT = Date.now(); trata(c.rawValue); }
      prox();
    }, prox);
  }
  async function trata(txt) {
    if (LT.ocupado || !LT.opt) return; LT.ocupado = true;
    let r; try { r = await LT.opt.onRead(String(txt).trim()); } catch (e) { r = { tipo: 'bad', msg: e.message }; }
    r = r || { tipo: 'info', msg: '' };
    scanStatus(r.msg, r.tipo === 'bad'); const st = $('#scan-st'); if (st) st.dataset.tipo = r.tipo;
    if (navigator.vibrate) navigator.vibrate(r.tipo === 'bad' ? [90, 60, 90] : 50);
    bip(r.tipo === 'bad');
    pinta(); LT.ocupado = false;
  }
  function bip(erro) { try { const a = bip.ctx || (bip.ctx = new (window.AudioContext || window.webkitAudioContext)()), o = a.createOscillator(), g = a.createGain(); o.frequency.value = erro ? 220 : 880; g.gain.value = 0.06; o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + (erro ? 0.25 : 0.08)); } catch (e) { } }
  function pinta() { const p = $('#wl-painel'); if (p && LT.opt) p.innerHTML = LT.opt.painel(); }

  // o que foi lido: endereço, exemplar (QR da etiqueta ou número digitado) ou ISBN
  function interpretar(txt, preferir) {
    const t = String(txt || '').trim(), up = t.toUpperCase().replace(/\s/g, '');
    const m = up.match(/^(?:END:)?(M\d+-\d+-[ECDU])$/);
    if (m) { const en = E.enderecos().find(x => x.codigo === m[1]); return en ? { tipo: 'end', en } : { tipo: 'erro', msg: `O endereço ${m[1]} não existe.` }; }
    const d = digits(t);
    if (/^97[89]\d{10}$/.test(d) || (d.length === 10 && /^\d{9}[\dX]$/i.test(up))) {
      const o = obraPorIsbn(d); if (!o) return { tipo: 'erro', msg: `O ISBN ${d} não está no catálogo.` };
      const cands = S.exemplares.filter(e => e.obraId === o.id && e.status !== 'Baixado'); if (!cands.length) return { tipo: 'erro', msg: `${o.titulo}: nenhum exemplar ativo.` };
      const ex = (preferir && preferir(cands)) || cands.find(e => !e.enderecoId) || cands[0];
      return { tipo: 'ex', ex, porIsbn: true, outros: cands.length - 1 };
    }
    const pc = parseCodigo(t);
    if (pc) { const ex = exByNum(pc.num); if (ex && (!pc.sigla || ex.codigo.endsWith('-' + pc.sigla))) return { tipo: 'ex', ex }; return { tipo: 'erro', msg: `Nenhum exemplar com o código ${t}.` }; }
    return { tipo: 'erro', msg: `Código não reconhecido: ${t.slice(0, 40)}` };
  }

  /* ---------- alocação em lote ---------- */
  const W = { en: null, lidos: [], envio: false, t: 0 };
  const naFila = enId => W.lidos.filter(x => x.enId === enId && (x.st === 'fila' || x.st === 'enviando')).length;
  function painelLote() {
    const en = W.en, n = en ? E.exNo(en.id).length + naFila(en.id) : 0, c = en ? E.cap(en) : 0;
    const ult = W.lidos.slice(-8).reverse(), ok = W.lidos.filter(x => x.st === 'ok' && !x.ja).length, fila = W.lidos.filter(x => x.st === 'fila' || x.st === 'enviando').length;
    const ico = x => x.st === 'ok' ? `<span class="wl-ok">${ic('check')}</span>` : x.st === 'erro' ? '<span class="wl-err">!</span>' : `<span class="wl-fila">${ic('clock')}</span>`;
    return `<div class="wl-vao ${en ? '' : 'vazio'}">${en ? `<b class="mono">${en.codigo}</b><span class="small">${esc(E.descEnd(en))}</span><span class="wl-cap ${n > c ? 'over' : ''}">${n}/${c}</span>` : `${ic('qr')}<span>Leia o QR do vão (na prateleira) para começar.</span>`}</div>
      ${ult.length ? `<div class="wl-lista">${ult.map(x => { const ex = exem(x.exId) || {}; return `<div class="wl-li">${ico(x)}<span class="hash">${ex.codigo || ''}</span><span class="t">${esc(tituloDe(ex))}<span class="small muted">${x.ja ? 'já estava aqui' : x.st === 'erro' ? esc(x.msg || 'erro') : '→ ' + ((E.ender(x.enId) || {}).codigo || '')}</span></span></div>`; }).join('')}</div>` : ''}
      <p class="small muted" style="margin:6px 0 0">${ok ? `<b>${plural(ok, 'livro guardado', 'livros guardados')}</b> nesta leitura. ` : ''}${fila ? `${fila} enviando…` : ok ? 'Tudo salvo.' : ''}</p>`;
  }
  async function enviaLote() {
    if (W.envio) return; const fila = W.lidos.filter(x => x.st === 'fila'); if (!fila.length) return;
    const enId = fila[0].enId, grupo = fila.filter(x => x.enId === enId).slice(0, 100); W.envio = true; grupo.forEach(x => { x.st = 'enviando'; });
    try { await api('exemplar.endereco', { ids: grupo.map(x => x.exId), enderecoId: enId, origem: 'lote' }, { silent: true }); grupo.forEach(x => { x.st = 'ok'; }); }
    catch (e) { grupo.forEach(x => { x.st = 'erro'; x.msg = e.message; }); toast(e.message, 'bad'); }
    W.envio = false; pinta(); if (!$('#wl-painel') && S) render();
    if (W.lidos.some(x => x.st === 'fila')) enviaLote();
  }
  function lote(enId) {
    W.en = enId ? E.ender(enId) : null; W.lidos = [];
    leitor({ titulo: 'Alocar livros com a câmera', placeholder: 'Nº da etiqueta, ISBN ou endereço (M1-3-E)',
      dica: '1) Leia o QR do vão na prateleira. 2) Leia a etiqueta (ou o ISBN) de cada livro que está nele. Para trocar de vão, leia o QR do próximo. Tudo é salvo sozinho.',
      pronto: W.en ? `Vão ${W.en.codigo}: leia os livros.` : 'Leia o QR do vão.',
      painel: painelLote,
      onRead(txt) {
        const r = interpretar(txt, cs => cs.find(e => !e.enderecoId && !W.lidos.some(x => x.exId === e.id)) || cs.find(e => !W.lidos.some(x => x.exId === e.id) && (!W.en || e.enderecoId !== W.en.id)));
        if (r.tipo === 'erro') return { tipo: 'bad', msg: r.msg };
        if (r.tipo === 'end') {
          if (r.en.bloqueado) return { tipo: 'bad', msg: `O vão ${r.en.codigo} está bloqueado. Escolha outro.` };
          W.en = r.en; return { tipo: 'ok', msg: `Vão ${r.en.codigo} (${E.exNo(r.en.id).length + naFila(r.en.id)}/${E.cap(r.en)}). Agora leia os livros.` };
        }
        if (!W.en) return { tipo: 'bad', msg: 'Leia primeiro o QR do vão (etiqueta na prateleira).' };
        const ex = r.ex;
        if (ex.status === 'Baixado') return { tipo: 'bad', msg: `${ex.codigo} está baixado e não recebe endereço.` };
        if (W.lidos.some(x => x.exId === ex.id && x.enId === W.en.id)) return { tipo: 'info', msg: `${ex.codigo} já foi lido para este vão.` };
        if (ex.enderecoId === W.en.id && !W.lidos.some(x => x.exId === ex.id)) { W.lidos.push({ exId: ex.id, enId: W.en.id, st: 'ok', ja: true }); return { tipo: 'info', msg: `${ex.codigo} já estava em ${W.en.codigo}.` }; }
        W.lidos.push({ exId: ex.id, enId: W.en.id, st: 'fila' });
        clearTimeout(W.t); W.t = setTimeout(enviaLote, 1200);
        const n = E.exNo(W.en.id).length + naFila(W.en.id), c = E.cap(W.en), avisos = [];
        if (n > c) avisos.push(`vão passou da capacidade (${n}/${c})`);
        if (AUD_FORA.includes(ex.status)) avisos.push(`consta ${ex.status.toLowerCase()}`);
        if (r.porIsbn && r.outros) avisos.push(`a obra tem ${r.outros + 1} exemplares: confira a etiqueta`);
        return { tipo: avisos.length ? 'warn' : 'ok', msg: `${ex.codigo} → ${W.en.codigo}${avisos.length ? ' · ' + avisos.join('; ') : ''}` };
      },
      fim() { clearTimeout(W.t); enviaLote(); const ok = W.lidos.filter(x => x.st !== 'erro' && !x.ja).length; closeModal(); render(); if (ok) toast(`${plural(ok, 'livro alocado', 'livros alocados')}${W.lidos.some(x => x.st === 'fila' || x.st === 'enviando') ? ' (terminando de salvar)' : ''}`); },
    });
  }

  /* ---------- devolução: onde guardar ---------- */
  function guardar(exId) {
    const ex = exem(exId); if (!ex || ex.status === 'Baixado') return;
    const en = ex.enderecoId && E.ender(ex.enderecoId);
    openModal(`<h2>Guardar o livro</h2><p><b>${esc(tituloDe(ex))}</b><br><span class="small muted mono">${ex.codigo}</span></p>
      ${en ? `<div class="wms-guardar"><span class="small muted">Guardar em</span><b class="mono">${en.codigo}</b><span>${esc(E.descEnd(en))}</span></div>`
        : '<div class="note warn"><span>Este exemplar ainda não tem endereço. Escolha onde guardar.</span></div>'}
      <div class="modal-actions">${en ? `<button class="btn" data-act="wmsVer" data-id="${en.id}">${ic('pin')} Ver na estante</button>` : ''}<button class="btn" data-act="wmsOutro" data-id="${ex.id}">${en ? 'Guardei em outro lugar' : 'Escolher o endereço'}</button><button class="btn primary" data-act="close">${en ? 'Guardado' : 'Depois'}</button></div>`);
  }

  /* ---------- histórico ---------- */
  function histHtml(ex, l) {
    return `<h2>Histórico de endereços</h2><p><b>${esc(tituloDe(ex))}</b><br><span class="small muted mono">${ex.codigo}</span> · hoje em <b>${esc(ex.local || 'Sem endereço')}</b></p>
      ${l.length ? `<div class="wl-lista">${l.map(m => { const op = (S.operadores || []).find(o => o.email === m.por); return `<div class="wl-li"><span class="wl-fila">${ic('clock')}</span><span class="t"><span><span class="mono">${esc(m.de || '—')}</span> → <b class="mono">${esc(m.para || '—')}</b></span><span class="small muted">${fmtStamp(m.ts)} · ${esc(ORIG[m.origem] || m.origem)} · ${esc(op ? op.nome : m.por)}</span></span></div>`; }).join('')}</div>`
        : '<p class="muted">Nenhuma mudança de endereço registrada. O histórico começa a partir da versão 2.6.</p>'}
      <div class="modal-actions"><button class="btn primary" data-act="close">Fechar</button></div>`;
  }

  /* ---------- separação dos pedidos ---------- */
  function separacaoPainel(pend) {
    const sem = pend.filter(x => { const ex = exem(x.exId) || {}; return !(ex.enderecoId && E.ender(ex.enderecoId)); }).length;
    return `<div class="note info wms-sep"><span><b>Separação:</b> ${plural(pend.length, 'livro pedido', 'livros pedidos')}${sem ? `, ${sem} sem endereço` : ''}. A lista sai na ordem das estantes, para pegar tudo numa volta só.</span>
      <span class="inline wrap"><button class="btn sm primary" data-act="wmsSep">${ic('print')} Lista de separação</button><button class="btn sm" data-act="wmsSepMapa">${ic('pin')} Ver no mapa</button></span></div>`;
  }
  function separacaoLinhas() {
    return solPend().map(x => { const ex = exem(x.exId) || {}, en = ex.enderecoId && E.ender(ex.enderecoId); return { x, ex, en, o: obra(x.obraId) || {}, u: user(x.userId) || {} }; })
      .sort((a, b) => (a.en && b.en ? cmpEnd(a.en, b.en) : a.en ? -1 : b.en ? 1 : String(a.ex.local).localeCompare(String(b.ex.local), 'pt-BR')));
  }
  function separacaoDoc() {
    const l = separacaoLinhas();
    return `<div class="doc"><h3 style="margin:0 0 4px">Lista de separação · Biblioteca Luzes de Aruanda</h3><p class="small">${fmtD(TODAY())} · ${plural(l.length, 'livro', 'livros')}, na ordem das estantes</p>
      <table class="doc-list"><thead><tr><th>✓</th><th>Endereço</th><th>Código</th><th>Livro</th><th>Leitor</th><th>Separar até</th></tr></thead><tbody>
      ${l.map(r => `<tr><td>☐</td><td class="mono"><b>${r.en ? r.en.codigo : esc(r.ex.local || '—')}</b></td><td class="mono">${r.ex.codigo || ''}</td><td>${esc(r.o.titulo || '')}</td><td>${esc(r.u.nome || '')}</td><td>${fmtD(String(r.x.expiraEm).slice(0, 10))}</td></tr>`).join('')}</tbody></table></div>`;
  }

  /* ---------- auditoria por endereço ---------- */
  function audPick(T) {
    const ess = E.estantes();
    return `<div class="wms-audpick">${ess.map(es => {
      const ens = E.enderecos().filter(x => x.estanteId === es.id).sort(cmpEnd), comLivro = ens.filter(en => E.exNo(en.id).length), todos = comLivro.length && comLivro.every(en => T.ends.has(en.id)), n = ens.reduce((s, en) => s + E.exNo(en.id).length, 0);
      return `<div class="wms-audmod"><label class="check"><input type="checkbox" data-ch="wmsAudMod" data-id="${es.id}" ${todos ? 'checked' : ''} ${comLivro.length ? '' : 'disabled'}> <b>${esc(es.nome)}</b> <span class="small muted">${plural(n, 'livro', 'livros')}</span></label>
        <div class="wms-audvaos">${ens.map(en => { const k = E.exNo(en.id).length; return `<button type="button" class="chip ${T.ends.has(en.id) ? 'on' : ''}" data-act="wmsAudEnd" data-id="${en.id}" aria-pressed="${T.ends.has(en.id)}" ${k ? '' : 'disabled'}><span class="mono">${en.codigo.split('-').slice(1).join('-')}</span> <span class="small">${k}</span></button>`; }).join('')}</div></div>`;
    }).join('')}<p class="small muted">Escolha módulos inteiros ou vãos. Na conferência, leia o QR do vão e depois os livros: o que estiver no vão errado pode ser corrigido na hora.</p></div>`;
  }
  // fila da conferência: a leitura vale na hora (na tela) e é enviada em ordem; sem internet, espera e tenta de novo
  const QA = { l: [], envio: false, t: 0 };
  function marcaFila(au, it, encontradoEm) {
    const en = encontradoEm && E.ender(encontradoEm);
    Object.assign(it, { res: 'ok', obs: en ? 'Encontrado em ' + en.codigo : '', por: (S.session || {}).email || it.por, ts: new Date().toISOString().slice(0, 16).replace('T', ' ') });
    QA.l.push(Object.assign({ audId: au.id, exId: it.exId, res: 'ok' }, en ? { encontradoEm: en.id } : {}));
    enviaAud();
  }
  async function enviaAud() {
    if (QA.envio || !QA.l.length) return; QA.envio = true; clearTimeout(QA.t);
    const antes = !!QA.off; let erro = false;
    while (QA.l.length) {
      const p = QA.l[0];
      try { await api('auditoria.marcar', p, { silent: true }); QA.l.shift(); QA.off = false; }
      catch (e) {
        if (e.code === 'NET') { QA.off = true; QA.t = setTimeout(enviaAud, 15000); break; }
        erro = true; QA.l.shift(); toast(`Leitura não registrada (${(exem(p.exId) || {}).codigo || p.exId}): ${e.message}`, 'bad');
      }
    }
    QA.envio = false;
    // redesenha só quando muda o aviso de conexão ou houve erro (não atrapalha quem está digitando)
    if ($('#wl-painel')) pinta(); else if ((antes !== !!QA.off || erro) && audAtual() && $('#aud-res')) { const f = document.activeElement && document.activeElement.id === 'aud-q'; render(); if (f) { const i = $('#aud-q'); if (i) i.focus(); } }
  }
  window.addEventListener('online', () => enviaAud());
  const filaAud = () => QA.l.length;
  const filaTxt = () => QA.l.length ? `<div class="note ${QA.off ? 'warn' : ''}"><span>${QA.off ? `Sem conexão: <b>${plural(QA.l.length, 'leitura aguardando', 'leituras aguardando')}</b> envio. Continue conferindo; o envio é refeito sozinho.` : `Enviando ${plural(QA.l.length, 'leitura', 'leituras')}…`}</span></div>` : '';
  const VAO_MAX = 3 * 60 * 1000; // vão atual é liberado após 3 min sem leitura

  // estado da conferência: vão atual (vão → livros) e lote de livros lidos antes do vão (livros → vão)
  const A = { audId: null, en: null, lote: [], div: [], ult: null };
  const zeraA = a => { if (A.audId !== (a && a.id)) { A.audId = a && a.id; A.en = null; A.lote = []; A.div = []; A.ult = null; } };
  function audBotao(a) {
    return `<button class="btn primary" data-act="wmsAudLer" style="justify-self:start">${ic('scan')} Conferir ${a.tipo === 'endereco' ? 'vão a vão ' : ''}com a câmera</button>`;
  }
  const codEn = id => (E.ender(id) || {}).codigo || '';
  function linhaDiv(d) {
    const ex = exem(d.exId) || {};
    return `<div class="wl-li"><span class="${d.feito ? 'wl-ok' : 'wl-err'}">${d.feito ? ic('check') : '!'}</span><span class="t"><span><span class="hash">${ex.codigo}</span> ${esc(tituloDe(ex))}</span><span class="small muted">${d.feito ? `endereço mudado para ${esc(d.para)}` : `encontrado em ${esc(codEn(d.enId))} · cadastro: ${esc(ex.local || 'sem endereço')}${d.fora ? ' · fora desta auditoria' : ''}`}</span></span>${d.feito ? '' : `<button class="btn sm" data-act="wmsAudMover" data-ex="${d.exId}" data-en="${d.enId}">Mudar para ${esc(codEn(d.enId))}</button>`}</div>`;
  }
  // quadro do vão / lote, usado na câmera e na página da auditoria
  function quadroAud(a) {
    const vaoItens = A.en ? a.itens.filter(i => (exem(i.exId) || {}).enderecoId === A.en.id) : [], vaoOk = vaoItens.filter(i => i.res === 'ok').length;
    const lote = A.lote.map(id => exem(id)).filter(Boolean);
    return `${filaTxt()}${A.en ? `<div class="wl-vao wl-atual"><span class="wl-atual-cod"><span class="small">Livros lidos vão para</span><b class="mono">${A.en.codigo}</b></span><span class="small">${vaoOk} de ${vaoItens.length} conferidos neste vão · liberado após 3 min sem leitura</span><button type="button" class="btn sm" data-act="wmsAudSolta">Trocar</button></div>`
      : lote.length ? `<div class="wl-vao wl-lote">${ic('qr')}<span><b>${plural(lote.length, 'livro lido', 'livros lidos')}</b> sem prateleira: ${lote.slice(-6).map(e => `<span class="hash">${e.codigo}</span>`).join(' ')}${lote.length > 6 ? ' …' : ''}<br><span class="small">Já estão marcados como encontrados. Leia o QR do vão onde estavam para registrar o local.</span></span><button type="button" class="btn sm" data-act="wmsAudSemVao">Sem vão</button></div>`
      : a.tipo === 'endereco' ? `<div class="wl-vao vazio">${ic('qr')}<span>Leia o QR do vão ou os livros (e o vão depois).</span></div>` : ''}
      ${cardUlt()}
      ${A.div.length ? `<div class="wl-lista">${A.div.slice().reverse().map(linhaDiv).join('')}</div>` : ''}`;
  }
  /* ---------- pendências do livro lido (capa, ISBN, dados, gênero) e estado físico ---------- */
  function pendencias(o) {
    const l = [];
    if (!o.capa) l.push('capa');
    if (!o.isbn && !o.semIsbn) l.push('ISBN');
    if (!o.autor) l.push('autor'); if (!o.editora) l.push('editora');
    if (o.ano === '' || o.ano == null || isNaN(+o.ano)) l.push('ano');
    if (!S.generos.some(g => g.sigla === o.genero)) l.push('gênero');
    return l;
  }
  const PEND_DADOS = ['ISBN', 'autor', 'editora', 'ano', 'gênero'];
  // linha da lista da auditoria: o que falta no livro já conferido
  function pendLinha(exId) {
    const ex = exem(exId); if (!ex) return '';
    const pd = pendencias(obra(ex.obraId) || {});
    return `<div class="s wms-pendlin">${pd.length ? `<span class="pill warn">Falta: ${pd.join(', ')}</span> ` : ''}${ex.estado ? `<span class="small muted">Estado: ${esc(ex.estado)}</span> ` : ''}<button type="button" class="btn sm ${pd.length ? 'primary' : 'ghost'}" data-act="wmsAjustar" data-id="${ex.id}"${pd.length ? '' : ' data-estado="1"'}>${pd.length ? 'Ajustar' : 'Estado'}</button></div>`;
  }
  function marcaLido(exId) { const a = audAtual(); zeraA(a); A.ult = exId; const ex = exem(exId); return ex ? pendencias(obra(ex.obraId) || {}) : []; }
  function cardUlt() {
    const ex = A.ult && exem(A.ult); if (!ex) return '';
    const o = obra(ex.obraId) || {}, pd = pendencias(o);
    return `<div class="wl-pend ${pd.length ? 'tem' : ''}"><span class="t"><span><span class="hash">${ex.codigo}</span> ${esc(o.titulo || '')}</span>
      <span class="small">${pd.length ? `Falta: <b>${pd.join(', ')}</b>` : 'Cadastro completo'}${ex.estado ? ` · estado: ${esc(ex.estado)}` : ''}</span></span>
      <span class="inline"><button type="button" class="btn sm ${pd.length ? 'primary' : ''}" data-act="wmsAjustar" data-id="${ex.id}">${pd.length ? 'Ajustar' : 'Editar'}</button><button type="button" class="btn sm" data-act="wmsAjustar" data-id="${ex.id}" data-estado="1">Estado</button></span></div>`;
  }
  const AJ = { exId: null, capa: undefined, camera: false, capas: null };
  function ajustarHTML(soEstado) {
    const ex = exem(AJ.exId), o = obra(ex.obraId), pd = pendencias(o), dados = !soEstado && (pd.some(k => PEND_DADOS.includes(k)) || AJ.dados);
    const capa = AJ.capa !== undefined ? AJ.capa : o.capa, Y = new Date().getFullYear();
    const gens = [...S.generos].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    const falta = k => pd.includes(k) ? ' class="falta"' : '';
    const F = AJ.form || {}, fv = (id, d) => id in F ? F[id] : d, ck = (id, d) => fv(id, d) ? 'checked' : '';
    const semIsbn = fv('aj-semisbn', !!o.semIsbn), semData = fv('aj-semdata', o.ano === 0 || o.ano === '0');
    return `<h2>${soEstado ? 'Estado do livro' : 'Ajustar o livro'}</h2><p><span class="hash">${ex.codigo}</span> ${esc(o.titulo)}</p>
      ${soEstado ? '' : `<section class="wms-aj"><h3>Capa${pd.includes('capa') ? ' <span class="pill warn">falta</span>' : ''}</h3>
        <div class="wms-ajcapa"><div class="cover-prev" id="aj-capa">${capa ? `<img src="${esc(capa)}" alt="">` : ic('book')}</div>
        <div class="inline wrap"><label class="btn sm primary">${ic('camera')} Tirar foto<input type="file" accept="image/*" capture="environment" hidden data-ch="wmsAjFoto"></label><label class="btn sm">${ic('upload')} Galeria<input type="file" accept="image/*" hidden data-ch="wmsAjFoto"></label><button type="button" class="btn sm" data-act="wmsAjBuscar">${ic('search')} Buscar na internet</button></div></div>
        <div id="aj-capas" class="wms-ajcapas">${AJ.capas ? (AJ.capas.length ? AJ.capas.map(u => `<button type="button" class="${u === capa ? 'on' : ''}" data-act="wmsAjCapa" data-u="${esc(u)}"><img src="${esc(u)}" alt=""></button>`).join('') : '<p class="small muted">Nenhuma capa encontrada. Tire uma foto.</p>') : ''}</div></section>
      <section class="wms-aj"><h3>Dados da obra${pd.some(k => PEND_DADOS.includes(k)) ? ' <span class="pill warn">incompletos</span>' : ''}</h3>
        ${dados ? `<div class="grid-2">
          <div class="field"><label for="aj-isbn"${falta('ISBN')}>ISBN</label><div class="inline"><input id="aj-isbn" class="mono" inputmode="numeric" value="${esc(fv('aj-isbn', o.isbn || ''))}" ${semIsbn ? 'disabled' : ''}><button type="button" class="btn sm" data-act="wmsAjIsbn">${ic('search')} Completar</button></div><label class="check small"><input type="checkbox" id="aj-semisbn" ${semIsbn ? 'checked' : ''} data-ch="wmsAjSemIsbn"> Livro sem ISBN</label></div>
          <div class="field"><label for="aj-gen"${falta('gênero')}>Gênero</label><select id="aj-gen"><option value="">Escolha</option>${gens.map(g => `<option value="${g.sigla}" ${g.sigla === fv('aj-gen', o.genero) ? 'selected' : ''}>${esc(g.nome)} (${g.sigla})</option>`).join('')}</select></div>
          <div class="field"><label for="aj-autor"${falta('autor')}>Autor</label><input id="aj-autor" value="${esc(fv('aj-autor', o.autor || ''))}"></div>
          <div class="field"><label for="aj-editora"${falta('editora')}>Editora</label><input id="aj-editora" value="${esc(fv('aj-editora', o.editora || ''))}"></div>
          <div class="field"><label for="aj-ano"${falta('ano')}>Ano</label><input id="aj-ano" inputmode="numeric" maxlength="4" value="${esc(fv('aj-ano', +o.ano ? o.ano : ''))}" ${semData ? 'disabled' : ''}><label class="check small"><input type="checkbox" id="aj-semdata" ${semData ? 'checked' : ''} data-ch="wmsAjSemData"> Sem data (s.d.)</label></div>
        </div><span class="hint">Mudar o gênero não muda o código da etiqueta (${esc(ex.codigo)}). Se precisar, corrija a sigla pela tela da obra.</span>` : `<p class="small muted">Completos.</p><button type="button" class="btn sm ghost" data-act="wmsAjDados">Editar mesmo assim</button>`}</section>`}
      <section class="wms-aj"><h3>Estado físico</h3>
        <div class="seg" role="group" aria-label="Estado">${['Bom', 'Desgastado', 'Danificado'].map(e => `<button type="button" data-act="wmsAjEst" data-e="${e}" aria-pressed="${AJ.estado === e}">${e}</button>`).join('')}</div>
        <div class="field" style="margin-top:8px"><label for="aj-estobs">Observação do estado</label><input id="aj-estobs" value="${esc(fv('aj-estobs', ex.estadoObs || ''))}" placeholder="Ex.: lombada solta, páginas grifadas"></div>
        ${ex.status === 'Disponível' ? `<label class="check small"><input type="checkbox" id="aj-manut" ${ck('aj-manut', false)}> Enviar para manutenção (sai da lista de disponíveis)</label>` : `<p class="small muted">Situação atual: ${esc(ex.status)}.</p>`}
        ${ex.estadoEm ? `<p class="small muted">Último registro: ${esc(ex.estado)} em ${esc(String(ex.estadoEm).slice(0, 10).split('-').reverse().join('/'))}.</p>` : ''}</section>
      <div class="modal-actions"><button class="btn" data-act="wmsAjFechar">Cancelar</button><button class="btn primary" data-act="wmsAjSalvar">Salvar</button></div>`;
  }
  // guarda o que já foi digitado antes de redesenhar (a foto da capa fecha o modal para recortar)
  const ajSnap = () => { const F = AJ.form = AJ.form || {}; document.querySelectorAll('#modal-root [id^="aj-"]').forEach(el => { if (/^(INPUT|SELECT)$/.test(el.tagName)) F[el.id] = el.type === 'checkbox' ? el.checked : el.value; }); };
  const ajMostra = () => { const m = $('#modal-root .modal'); if (m) { ajSnap(); m.innerHTML = ajustarHTML(AJ.soEstado); } else openModal(ajustarHTML(AJ.soEstado)); };
  function ajustar(exId, soEstado) {
    const ex = exem(exId); if (!ex) return;
    AJ.camera = !!$('#wl-painel'); // veio da câmera: volta para ela no fim
    Object.assign(AJ, { exId, capa: undefined, capas: null, dados: false, estado: ex.estado || '', form: null, soEstado: !!soEstado });
    if (AJ.camera) closeModal();
    openModal(ajustarHTML(AJ.soEstado));
  }
  function ajFim(msg) { closeModal(); if (AJ.camera) audLer(); else render(); if (msg) toast(msg); }

  function painelAud() {
    const a = audAtual(); if (!a) return '';
    const s = audStats(a);
    return `${quadroAud(a)}<p class="small"><b>${s.ok}</b> conferidos · <b>${s.pend}</b> pendentes${s.falta ? ` · ${s.falta} não encontrados` : ''}</p>`;
  }
  function audPagina(a) { zeraA(a); const q = quadroAud(a); return q.trim() ? `<div class="wms-audq">${q}</div>` : ''; }
  // núcleo: recebe o texto lido (câmera, leitor USB ou digitado) e devolve { tipo, msg }
  async function audEntrada(txt) {
    const au = audAtual(); if (!au) return { tipo: 'bad', msg: 'A auditoria foi encerrada.' };
    zeraA(au);
    const r = interpretar(txt, cs => cs.find(e => au.itens.some(i => i.exId === e.id && i.res !== 'ok')) || cs.find(e => au.itens.some(i => i.exId === e.id)));
    if (r.tipo === 'erro') return { tipo: 'bad', msg: r.msg };
    if (A.en && Date.now() - (A.enTs || 0) > VAO_MAX) { A.liberado = A.en.codigo; A.en = null; }
    const liberado = A.liberado; A.liberado = null;
    const avisoLib = liberado ? ` (o vão ${liberado} foi liberado após 3 minutos sem leitura)` : '';
    if (r.tipo === 'end') {
      if (au.tipo === 'endereco' && !(au.enderecos || []).includes(r.en.id)) return { tipo: 'bad', msg: `O vão ${r.en.codigo} não faz parte desta auditoria.` };
      if (!A.lote.length) { A.en = r.en; A.enTs = Date.now(); return { tipo: 'ok', msg: `Vão ${r.en.codigo}: leia os livros dele.` }; }
      // fecha o lote: os livros lidos antes estavam neste vão
      const lote = A.lote.splice(0); A.en = null; let dif = 0;
      for (const id of lote) {
        const ex = exem(id); if (!ex || ex.enderecoId === r.en.id) continue;
        const it = au.itens.find(i => i.exId === id); dif++;
        if (!A.div.some(d => d.exId === id && d.enId === r.en.id)) A.div.push({ exId: id, enId: r.en.id, fora: !it });
        if (it) marcaFila(au, it, r.en.id);
      }
      return { tipo: dif ? 'warn' : 'ok', msg: `${plural(lote.length, 'livro registrado', 'livros registrados')} em ${r.en.codigo}${dif ? ` · ${dif} com endereço diferente do cadastro (veja abaixo)` : ' · todos no endereço certo'}.` };
    }
    const ex = r.ex, it = au.itens.find(i => i.exId === ex.id); A.ult = ex.id;
    if (!A.en) { // livro antes do vão: já conta como encontrado e espera o vão
      if (!A.lote.includes(ex.id)) A.lote.push(ex.id);
      if (it && it.res !== 'ok') marcaFila(au, it);
      if (!it) return { tipo: 'bad', msg: `${ex.codigo} não faz parte desta auditoria. Se ler o vão, ele aparece para mudar o endereço.${avisoLib}` };
      return { tipo: it.fora || liberado ? 'warn' : 'ok', msg: (it.fora ? `${ex.codigo} encontrado, mas consta emprestado (${it.comQuem}).` : `${ex.codigo} · ${tituloDe(ex)}: está aqui. Leia outros livros ou o vão.`) + avisoLib };
    }
    A.enTs = Date.now();
    const errado = ex.enderecoId !== A.en.id;
    if (errado && !A.div.some(d => d.exId === ex.id && d.enId === A.en.id)) A.div.push({ exId: ex.id, enId: A.en.id, fora: !it });
    if (!it) return { tipo: errado ? 'warn' : 'bad', msg: `${ex.codigo} não faz parte desta auditoria${errado ? ` (está cadastrado em ${ex.local || 'sem endereço'}). Pode mudar o endereço abaixo.` : '.'}` };
    const jaOk = it.res === 'ok' && (!errado || it.obs === 'Encontrado em ' + A.en.codigo);
    if (!jaOk) marcaFila(au, it, errado ? A.en.id : '');
    if (errado) return { tipo: 'warn', msg: `${ex.codigo} encontrado em ${A.en.codigo}, mas o cadastro diz ${ex.local || 'sem endereço'}. Se quiser, mude o endereço abaixo.` };
    return { tipo: it.fora ? 'warn' : 'ok', msg: jaOk ? `${ex.codigo} já estava conferido.` : it.fora ? `${ex.codigo} encontrado, mas consta emprestado (${it.comQuem}).` : `${ex.codigo} · está aqui` };
  }
  function audLer() {
    const a = audAtual(); if (!a) return; zeraA(a);
    leitor({ titulo: 'Conferir com a câmera', placeholder: 'Nº da etiqueta, ISBN ou vão (M1-3-E)',
      dica: 'Leia os livros e depois o QR do vão onde estavam, ou o vão primeiro e depois os livros. Cada livro lido já conta como encontrado.',
      pronto: 'Leia um livro ou o QR do vão.',
      painel: painelAud,
      onRead: audEntrada,
      fim() { closeModal(); render(); if (A.lote.length) toast(`${plural(A.lote.length, 'livro lido ficou', 'livros lidos ficaram')} sem vão. Leia ou digite o vão na conferência rápida, ou toque em "Sem vão".`, 'bad'); },
    });
  }

  // leitura única (busca do Início): devolve o que foi lido e fecha
  function lerUm(cb) {
    leitor({ titulo: 'Ler código', placeholder: 'Nº da etiqueta, ISBN ou vão (M1-3-E)', dica: 'Leia a etiqueta do livro, o código de barras (ISBN) ou o QR do vão.', pronto: 'Aponte para o código.', painel: () => '',
      onRead(txt) { const r = interpretar(txt); if (r.tipo === 'erro') return { tipo: 'bad', msg: r.msg }; setTimeout(() => { closeModal(); cb(r); }, 150); return { tipo: 'ok', msg: 'Abrindo…' }; },
      fim() { closeModal(); } });
  }
  // relatório: livros encontrados fora do endereço do cadastro
  function relOutroEnd(a) {
    const l = a.itens.filter(i => i.res === 'ok' && /^Encontrado em /.test(i.obs || ''));
    if (!l.length) return '';
    const linha = i => { const ex = exem(i.exId) || {}, cod = i.obs.replace('Encontrado em ', ''), en = E.enderecos().find(x => x.codigo === cod), igual = en && ex.enderecoId === en.id;
      return `<tr><td data-label="Código"><span class="hash">${i.codigo}</span></td><td class="lead" data-label="Livro"><div class="t">${esc(i.titulo)}</div></td><td data-label="Cadastro na auditoria">${esc(i.local)}</td><td data-label="Encontrado em"><b class="mono">${esc(cod)}</b></td>
        <td data-label="Hoje">${igual ? pill('Endereço corrigido', 'ok') : esc(ex.local || '—')}</td><td class="actions">${!igual && en && ex.status !== 'Baixado' ? `<button class="btn sm" data-act="wmsRelMover" data-ex="${ex.id}" data-en="${en.id}">Mudar para ${esc(cod)}</button>` : ''}</td></tr>`; };
    return `<section class="panel"><h2>Encontrados em outro endereço (${l.length})</h2><p class="small muted">O livro estava na estante, mas num endereço diferente do cadastro. Mude o cadastro ou devolva o livro ao endereço certo.</p>
      <div class="table-wrap cards"><table><thead><tr><th>Código</th><th>Livro</th><th>Cadastro na auditoria</th><th>Encontrado em</th><th>Hoje</th><th><span class="sr">Ações</span></th></tr></thead><tbody>${l.map(linha).join('')}</tbody></table></div></section>`;
  }
  function avisosConcluir() {
    const l = [];
    if (QA.l.length) l.push(`<div class="note bad"><span><b>${plural(QA.l.length, 'leitura ainda não foi enviada', 'leituras ainda não foram enviadas')}</b> (sem conexão). Espere o envio antes de concluir.</span></div>`);
    if (A.lote.length && A.audId === (audAtual() || {}).id) l.push(`<div class="note warn"><span><b>${plural(A.lote.length, 'livro lido está', 'livros lidos estão')} sem vão</b> (${A.lote.map(id => (exem(id) || {}).codigo).join(', ')}). Estão marcados como encontrados, mas sem o local. Volte e leia o vão, ou conclua assim.</span></div>`);
    return l.join('');
  }
  // relatório: estado físico dos livros conferidos (só os registrados como desgastado ou danificado)
  function relEstado(a) {
    const l = a.itens.map(i => ({ i, ex: exem(i.exId) })).filter(x => x.ex && ['Desgastado', 'Danificado'].includes(x.ex.estado));
    if (!l.length) return '';
    return `<section class="panel"><h2>Estado físico (${l.length})</h2><p class="small muted">Livros desta auditoria registrados como desgastados ou danificados.</p>
      <div class="table-wrap cards"><table><thead><tr><th>Código</th><th>Livro</th><th>Estado</th><th>Situação</th><th><span class="sr">Ações</span></th></tr></thead><tbody>${l.map(({ i, ex }) => `<tr><td data-label="Código"><span class="hash">${i.codigo}</span></td><td class="lead" data-label="Livro"><div class="t">${esc(i.titulo)}</div></td>
        <td data-label="Estado">${pill(ex.estado, ex.estado === 'Danificado' ? 'bad' : 'warn')}${ex.estadoObs ? `<div class="s">${esc(ex.estadoObs)}</div>` : ''}</td><td data-label="Situação">${esc(ex.status)}</td>
        <td class="actions">${ex.status !== 'Baixado' ? `<button class="btn sm" data-act="wmsAjustar" data-id="${ex.id}" data-estado="1">Atualizar</button>` : ''}</td></tr>`).join('')}</tbody></table></div></section>`;
  }
  // relatório: livros conferidos com cadastro incompleto (para um mutirão de ajustes)
  function relPend(a) {
    const vistos = new Set(), l = [];
    a.itens.filter(i => i.res === 'ok').forEach(i => { const ex = exem(i.exId); if (!ex || vistos.has(ex.obraId)) return; vistos.add(ex.obraId); const pd = pendencias(obra(ex.obraId) || {}); if (pd.length) l.push({ i, ex, pd }); });
    if (!l.length) return '';
    return `<section class="panel"><h2>Cadastro incompleto (${l.length})</h2><p class="small muted">Obras conferidas que ainda estão sem capa ou sem algum dado. Ajuste daqui mesmo.</p>
      <div class="table-wrap cards"><table><thead><tr><th>Código</th><th>Livro</th><th>Falta</th><th>Local</th><th><span class="sr">Ações</span></th></tr></thead><tbody>${l.map(({ i, ex, pd }) => `<tr><td data-label="Código"><span class="hash">${ex.codigo}</span></td><td class="lead" data-label="Livro"><div class="t">${esc(i.titulo)}</div></td>
        <td data-label="Falta">${pd.join(', ')}</td><td data-label="Local">${esc(ex.local || '—')}</td><td class="actions"><button class="btn sm primary" data-act="wmsAjustar" data-id="${ex.id}">Ajustar</button></td></tr>`).join('')}</tbody></table></div></section>`;
  }
  function audOutro(exId) {
    const a = audAtual(), ex = exem(exId), it = a && a.itens.find(i => i.exId === exId); if (!it || !ex) return;
    const atual = ex.enderecoId && E.ender(ex.enderecoId);
    E.abrirPicker([exId], { titulo: 'Onde você encontrou o livro?', okTxt: 'Registrar',
      extra: dest => dest && (!atual || dest.id !== atual.id) ? `<label class="check" style="margin-top:6px"><input type="checkbox" id="m-audmover" ${A.moverPadrao === false ? '' : 'checked'}> Mudar o endereço do livro para <b class="mono">${dest.codigo}</b> (hoje: ${esc(ex.local || 'sem endereço')})</label>` : dest ? '<p class="small muted">É o mesmo endereço do cadastro: fica só marcado como "está aqui".</p>' : '',
      onOk(dest) {
        const cb = $('#m-audmover'), mover = !!(cb && cb.checked), outro = !atual || dest !== atual.id; if (cb) A.moverPadrao = cb.checked;
        run(async () => {
          await api('auditoria.marcar', Object.assign({ audId: a.id, exId, res: 'ok' }, outro ? { encontradoEm: dest } : {}), { msg: 'Registrando…' });
          marcaLido(exId);
          if (outro && mover) await api('exemplar.endereco', { ids: [exId], enderecoId: dest, origem: 'auditoria' }, { msg: 'Mudando o endereço…' });
          closeModal(); render(); const cod = (E.ender(dest) || {}).codigo;
          toast(!outro ? `${ex.codigo}: está aqui` : mover ? `${ex.codigo}: encontrado e endereço mudado para ${cod}` : `${ex.codigo}: registrado como encontrado em ${cod}`);
        });
      } });
  }

  /* ---------- vista 3D (CSS 3D, sem biblioteca) ---------- */
  const V3 = { rx: -10, ry: -24, z: 1 };
  function mapa3d(hi) {
    // no celular mostra só o módulo da aba escolhida (os três não cabem na largura)
    const todos = E.estantes(), ess = window.innerWidth <= 760 ? todos.filter(es => es.id === (UI.est && UI.est.mod)).slice(0, 1) : todos, H = 40, Wd = 220, gap = 50, tot = ess.length * Wd + (ess.length - 1) * gap, alt = Math.max(...ess.map(es => es.niveis), 1) * H;
    const mod = (es, i) => {
      const vs = E.vaosDe(es), x = i * (Wd + gap) - tot / 2, h = es.niveis * H, vw = Wd / vs.length;
      let vaos = '';
      for (let lv = 1; lv <= es.niveis; lv++) vs.forEach((v, k) => {
        const en = E.enderDe(es.id, lv, v); if (!en) return;
        const xs = E.exNo(en.id), c = E.cap(en), on = hi && hi.has(en.id);
        const lomb = xs.slice(0, 40).map(e => `<i style="background:${E.corGen((obra(e.obraId) || {}).genero)}"></i>`).join('');
        vaos += `<button class="w3-vao ${on ? 'hi' : ''} ${en.bloqueado ? 'bloq' : ''}" style="left:${k * vw}px;bottom:${(lv - 1) * H}px;width:${vw}px;height:${H}px" data-act="estVao" data-id="${en.id}" aria-label="Vão ${en.codigo}: ${xs.length} de ${c} livros"><span class="w3-lomb" style="--n:${Math.max(xs.length, 1)}">${lomb}</span><span class="w3-cod">${en.codigo.split('-').slice(1).join('-')}</span></button>`;
      });
      let prats = ''; for (let lv = 0; lv <= es.niveis; lv++) prats += `<div class="w3-prat" style="bottom:${lv * H}px"></div>`;
      let divs = ''; for (let k = 1; k < vs.length; k++) divs += `<div class="w3-div" style="left:${k * vw}px;height:${h}px"></div>`;
      return `<div class="w3-mod" style="--x:${x}px;--w:${Wd}px;--h:${h}px"><b class="w3-nome">${esc(es.nome)}</b><div class="w3-fundo"></div><div class="w3-lado e"></div><div class="w3-lado d"></div><div class="w3-topo"></div>${prats}${divs}${vaos}</div>`;
    };
    return `<div class="w3" id="w3" style="--alt:${alt}px" aria-label="Vista 3D das estantes. Arraste para girar.">
      <div class="w3-cena" style="--rx:${V3.rx}deg;--ry:${V3.ry}deg;--z:${V3.z}">${ess.map(mod).join('')}<div class="w3-chao"></div></div>
      <div class="w3-ctl"><button class="btn sm" data-act="wms3dRot" data-d="-20" aria-label="Girar para a esquerda">⟲</button><button class="btn sm" data-act="wms3dFrente">Frente</button><button class="btn sm" data-act="wms3dRot" data-d="20" aria-label="Girar para a direita">⟳</button><button class="btn sm" data-act="wms3dZoom" data-d="0.15" aria-label="Aproximar">+</button><button class="btn sm" data-act="wms3dZoom" data-d="-0.15" aria-label="Afastar">−</button></div>
      <p class="small muted w3-dica">Arraste para girar · toque num vão para ver os livros${hi && hi.size ? ' · o vão procurado está aceso' : ''}</p></div>`;
  }
  function aplica3d() { const c = $('#w3 .w3-cena'); if (c) { c.style.setProperty('--rx', V3.rx + 'deg'); c.style.setProperty('--ry', V3.ry + 'deg'); c.style.setProperty('--z', V3.z); } }
  function after3d() {
    const w = $('#w3'); if (!w || w.dataset.ok) return; w.dataset.ok = '1';
    let p = null, moveu = false;
    w.addEventListener('pointerdown', e => { if (e.target.closest('.w3-ctl')) return; p = { x: e.clientX, y: e.clientY, rx: V3.rx, ry: V3.ry }; moveu = false; });
    w.addEventListener('pointermove', e => { if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; if (Math.abs(dx) + Math.abs(dy) > 6) moveu = true; if (!moveu) return; V3.ry = Math.max(-75, Math.min(75, p.ry + dx * 0.35)); V3.rx = Math.max(-35, Math.min(10, p.rx - dy * 0.25)); aplica3d(); });
    const solta = () => { p = null; };
    w.addEventListener('pointerup', solta); w.addEventListener('pointercancel', solta); w.addEventListener('pointerleave', solta);
    w.addEventListener('click', e => { if (moveu) { e.stopPropagation(); e.preventDefault(); moveu = false; } }, true);
    const hiEl = w.querySelector('.w3-vao.hi'); if (hiEl) w.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  /* ---------- indicadores ---------- */
  function indicadores() {
    const ess = E.estantes(), ens = E.enderecos(); if (!ens.length) return '';
    const porMod = ess.map(es => { const l = ens.filter(x => x.estanteId === es.id), n = l.reduce((s, en) => s + E.exNo(en.id).length, 0), c = l.reduce((s, en) => s + E.cap(en), 0); return { es, n, c, p: c ? Math.round(n * 100 / c) : 0 }; });
    const niveis = Math.max(...ess.map(es => es.niveis), 0), porNivel = []; for (let lv = niveis; lv >= 1; lv--) { const l = ens.filter(x => +x.nivel === lv), n = l.reduce((s, en) => s + E.exNo(en.id).length, 0), c = l.reduce((s, en) => s + E.cap(en), 0); porNivel.push({ lv, n, c, p: c ? Math.round(n * 100 / c) : 0 }); }
    const foraGen = ens.filter(en => en.genero).flatMap(en => E.exNo(en.id).filter(e => (obra(e.obraId) || {}).genero !== en.genero).map(e => ({ e, en })));
    const lim = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10), mov = (S.movimentos || []).filter(m => String(m.ts).slice(0, 10) >= lim);
    const porOrig = {}; mov.forEach(m => { porOrig[m.origem] = (porOrig[m.origem] || 0) + 1; });
    const semGen = {}; E.semEnd().forEach(e => { const g = (obra(e.obraId) || {}).genero || '—'; semGen[g] = (semGen[g] || 0) + 1; });
    const barra = (rot, x) => `<div class="wi-bar"><span class="wi-rot">${rot}</span><span class="wi-trilho"><b style="width:${Math.min(100, x.p)}%"></b></span><span class="wi-num">${x.n}/${x.c} · ${x.p}%</span></div>`;
    const ultimas = (S.movimentos || []).slice(-6).reverse();
    return `<section class="panel wms-ind"><div class="panel-head"><h2>Indicadores das estantes</h2></div>
      <div class="wi-grid">
        <div><h3 class="small">Ocupação por módulo</h3>${porMod.map(x => barra(esc(x.es.nome), x)).join('')}</div>
        <div><h3 class="small">Ocupação por prateleira <span class="muted">(1 = chão)</span></h3>${porNivel.map(x => barra('Prat. ' + x.lv, x)).join('')}</div>
        <div><h3 class="small">Movimentações em 30 dias</h3><p class="wi-big">${mov.length}</p><p class="small muted">${Object.keys(porOrig).map(k => `${esc(ORIG[k] || k)}: ${porOrig[k]}`).join(' · ') || 'Nenhuma ainda.'}</p>
          ${ultimas.length ? `<div class="wl-lista compacta">${ultimas.map(m => `<div class="wl-li"><span class="hash">${esc(m.codigo)}</span><span class="t"><span class="small"><span class="mono">${esc(m.de || '—')}</span> → <b class="mono">${esc(m.para)}</b></span><span class="small muted">${fmtStamp(m.ts)}</span></span></div>`).join('')}</div>` : ''}</div>
        <div><h3 class="small">Fora do gênero do vão</h3><p class="wi-big ${foraGen.length ? 'warn' : ''}">${foraGen.length}</p><p class="small muted">${foraGen.length ? 'livros num vão marcado para outro gênero' : 'Todos os livros estão no vão do seu gênero (ou em vãos sem gênero).'}</p>${foraGen.length ? `<button class="btn sm" data-act="wmsForaGen">Ver lista</button>` : ''}
          ${Object.keys(semGen).length ? `<h3 class="small" style="margin-top:12px">Sem endereço por gênero</h3><p class="small">${Object.entries(semGen).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([g, n]) => `<span class="est-gen" style="--c:${E.corGen(g)}">${esc(g)}</span> ${n}`).join(' &nbsp; ')}</p>` : ''}</div>
      </div></section>`;
  }

  /* ---------- ações ---------- */
  Object.assign(ACT, {
    wmsLote(t) { closeModal(); lote(t.dataset.id || ''); },
    wmsFim() { if (LT.opt && LT.opt.fim) LT.opt.fim(); else closeModal(); },
    wmsVer(t) { closeModal(); UI.est = UI.est || { q: '', sel: new Set() }; go('estantes', { hi: t.dataset.id }); },
    wmsOutro(t) { closeModal(); E.abrirPicker([t.dataset.id]); },
    wmsHist(t) { const ex = exem(t.dataset.id); if (!ex) return; run(async () => { const r = await api('movimentos.exemplar', { exId: ex.id }, { msg: 'Buscando o histórico…' }); openModal(histHtml(ex, r.movimentos || [])); }); },
    wmsSep() { printHTML(separacaoDoc(), 'doc-print'); },
    wmsSepMapa() { const ids = new Set(separacaoLinhas().filter(r => r.en).map(r => r.en.id)); UI.est = UI.est || { q: '', sel: new Set() }; UI.est.hi = ids; UI.est.q = ''; go('estantes'); if (!ids.size) toast('Os livros pedidos ainda não têm endereço.', 'bad'); },
    wmsAudEnd(t) { const T = UI.audNovo; if (!T) return; T.ends.has(t.dataset.id) ? T.ends.delete(t.dataset.id) : T.ends.add(t.dataset.id); render(); },
    wmsAudLer() { audLer(); },
    wmsAudOutro(t) { audOutro(t.dataset.id); },
    wmsRelMover(t) { run(async () => { await api('exemplar.endereco', { ids: [t.dataset.ex], enderecoId: t.dataset.en, origem: 'auditoria' }, { msg: 'Mudando o endereço…' }); render(); toast('Endereço corrigido'); }); },
    wmsAudMover(t) {
      const d = A.div.find(x => x.exId === t.dataset.ex && x.enId === t.dataset.en); if (!d) return;
      api('exemplar.endereco', { ids: [d.exId], enderecoId: d.enId, origem: 'auditoria' }, { silent: true }).then(() => { d.feito = true; d.para = codEn(d.enId); if ($('#wl-painel')) pinta(); else render(); toast(`Endereço mudado para ${d.para}`); }).catch(e => toast(e.message, 'bad'));
    },
    wmsAjustar(t) { ajustar(t.dataset.id, !!t.dataset.estado); },
    wmsAjFechar() { ajFim(); },
    wmsAjDados() { AJ.dados = true; ajMostra(); },
    wmsAjEst(t) { AJ.estado = AJ.estado === t.dataset.e ? '' : t.dataset.e; if (AJ.estado === 'Danificado' && $('#aj-manut')) $('#aj-manut').checked = true; ajMostra(); },
    wmsAjCapa(t) { AJ.capa = t.dataset.u; ajMostra(); },
    wmsAjBuscar() {
      const o = obra(exem(AJ.exId).obraId); $('#aj-capas').innerHTML = '<p class="small muted">Procurando…</p>';
      buscarCapas({ isbn: o.isbn, titulo: o.titulo, autor: o.autor }).then(l => { AJ.capas = l; if (!o.capa && AJ.capa === undefined && l[0]) AJ.capa = l[0]; ajMostra(); }).catch(() => { AJ.capas = []; ajMostra(); });
    },
    wmsAjIsbn() {
      const v = ($('#aj-isbn').value || '').replace(/[^0-9X]/gi, ''); if (![10, 13].includes(v.length)) { toast('Digite um ISBN com 10 ou 13 dígitos.', 'bad'); return; }
      run(async () => {
        const r = await buscarIsbn(v); if (!r) { toast('ISBN não encontrado nas fontes. Preencha à mão.', 'bad'); return; }
        const set = (id, val) => { const el = $(id); if (el && !el.value.trim() && val) el.value = val; };
        set('#aj-autor', r.autor); set('#aj-editora', r.editora); if (!$('#aj-semdata').checked) set('#aj-ano', r.ano);
        toast('Campos vazios completados. Confira antes de salvar.');
      });
    },
    wmsAjSalvar() {
      const ex = exem(AJ.exId), o = obra(ex.obraId), feitos = [];
      const capaNova = AJ.capa !== undefined && AJ.capa !== o.capa ? AJ.capa : null;
      const dados = !!$('#aj-autor'), estObs = $('#aj-estobs') ? $('#aj-estobs').value.trim() : '', manut = !!($('#aj-manut') && $('#aj-manut').checked);
      let p = null;
      if (dados) {
        const semIsbn = $('#aj-semisbn').checked, semData = $('#aj-semdata').checked;
        p = { id: o.id, titulo: o.titulo, edicao: o.edicao || '', idioma: o.idioma || '', obs: o.obs || '', semIsbn, isbn: semIsbn ? '' : $('#aj-isbn').value.trim(), autor: $('#aj-autor').value.trim(), editora: $('#aj-editora').value.trim(), genero: $('#aj-gen').value, semData, ano: semData ? 0 : parseInt($('#aj-ano').value, 10) };
        const igual = p.semIsbn === !!o.semIsbn && p.isbn === (o.isbn || '') && p.autor === (o.autor || '') && p.editora === (o.editora || '') && p.genero === o.genero && +p.ano === +o.ano;
        if (igual) p = null;
        else {
          const Y = new Date().getFullYear(), d = p.isbn.replace(/[^0-9X]/gi, '');
          const e = !p.semIsbn && ![10, 13].includes(d.length) ? 'Informe o ISBN (10 ou 13 dígitos) ou marque "Livro sem ISBN".' : !p.autor || !p.editora ? 'Autor e editora são obrigatórios.' : !p.semData && !(p.ano >= 1450 && p.ano <= Y) ? `Informe o ano (1450 a ${Y}) ou marque "Sem data".` : !p.genero ? 'Escolha o gênero.' : '';
          if (e) { toast(e, 'bad'); return; }
        }
      }
      const estado = AJ.estado && (AJ.estado !== ex.estado || estObs !== (ex.estadoObs || '') || manut) ? AJ.estado : '';
      if (!capaNova && !p && !estado) { ajFim('Nada foi alterado.'); return; }
      run(async () => {
        if (capaNova !== null) { await api('obra.capas', { capas: [{ id: o.id, capa: capaNova }] }, { msg: 'Salvando a capa…' }); o.capa = capaNova; feitos.push('capa'); }
        if (p) { await api('obra.salvar', p, { msg: 'Salvando os dados…' }); feitos.push('dados'); }
        if (estado) { const r = await api('exemplar.estado', { exId: ex.id, estado, obs: estObs, manutencao: manut }, { msg: 'Registrando o estado…' }); feitos.push(r && r.manutencao ? 'estado (enviado para manutenção)' : 'estado'); }
        ajFim(`${ex.codigo}: ${feitos.join(', ')} salvo${feitos.length > 1 ? 's' : ''}`);
      });
    },
    wmsAudSolta() { A.en = null; if ($('#wl-painel')) pinta(); else render(); },
    wmsAudSemVao() { A.lote = []; if ($('#wl-painel')) pinta(); else render(); toast('Livros ficam só como encontrados, sem registrar o vão.');
    },
    wms3d() { UI.est = UI.est || { q: '', sel: new Set() }; UI.est.v3d = !UI.est.v3d; render(); },
    wms3dRot(t) { V3.ry = Math.max(-75, Math.min(75, V3.ry + +t.dataset.d)); aplica3d(); },
    wms3dZoom(t) { V3.z = Math.max(0.5, Math.min(1.8, +(V3.z + +t.dataset.d).toFixed(2))); aplica3d(); },
    wms3dFrente() { V3.rx = -4; V3.ry = 0; V3.z = 1; aplica3d(); },
    wmsForaGen() {
      const l = E.enderecos().filter(en => en.genero).flatMap(en => E.exNo(en.id).filter(e => (obra(e.obraId) || {}).genero !== en.genero).map(e => ({ e, en }))).sort((a, b) => cmpEnd(a.en, b.en));
      openModal(`<h2>Livros fora do gênero do vão</h2><p class="small muted">O vão tem um gênero preferencial diferente do gênero do livro. Mova o livro ou mude o gênero do vão.</p>
        <div class="wl-lista">${l.map(({ e, en }) => `<div class="wl-li"><span class="est-gen" style="--c:${E.corGen((obra(e.obraId) || {}).genero)}">${esc((obra(e.obraId) || {}).genero || '')}</span><span class="t"><span><span class="hash">${e.codigo}</span> ${esc(tituloDe(e))}</span><span class="small muted">em <b class="mono">${en.codigo}</b> (vão de ${esc(generoNome(en.genero))})</span></span><button class="btn sm" data-act="wmsOutro" data-id="${e.id}">Mover</button></div>`).join('')}</div>
        <div class="modal-actions"><button class="btn primary" data-act="close">Fechar</button></div>`);
    },
  });
  Object.assign(CHG, {
    wmsAjFoto(el) {
      const f = el.files[0]; el.value = ''; if (!f) return;
      ajSnap();
      run(async () => { const blob = await recortarCapa(f); if (blob) AJ.capa = await capaReduzida(blob, 300, 20000); ajMostra(); });
    },
    wmsAjSemIsbn(el) { const i = $('#aj-isbn'); i.disabled = el.checked; if (el.checked) i.value = ''; },
    wmsAjSemData(el) { const i = $('#aj-ano'); i.disabled = el.checked; if (el.checked) i.value = ''; },
    wmsAudMod(el) { const T = UI.audNovo; if (!T) return; E.enderecos().filter(x => x.estanteId === el.dataset.id).forEach(en => { if (el.checked) { if (E.exNo(en.id).length) T.ends.add(en.id); } else T.ends.delete(en.id); }); render(); },
  });
  Object.assign(FORM, {
    wmsManual() { const i = $('#wl-man'), v = i.value.trim(); if (!v) return; i.value = ''; trata(v).then(() => i.focus()); },
  });

  window.WMS = { leitorLivre: leitor, guardar, separacaoPainel, audPick, audBotao, relOutroEnd, relEstado, relPend, lerUm, pendencias, avisosConcluir, filaAud, audEntrada, audPagina, pendLinha, marcaLido, mapa3d, after3d, indicadores, interpretar, _W: W, _A: A, _V3: V3 };
})();
