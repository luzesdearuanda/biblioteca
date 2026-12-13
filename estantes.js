/* Versão 2.2 — Estantes e endereços (etapa 1 do endereçamento estilo WMS).
   Endereço = Módulo-Prateleira-Vão (ex.: M2-5-D). Prateleira 1 = chão; vão E = esquerdo, D = direito.
   Dados vindos do servidor: S.estantes, S.enderecos e exemplar.enderecoId (o texto exemplar.local passa a ser o código do endereço). */
(function () {
  I.shelf = '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M3.5 9.5h17M3.5 15.5h17M12 3.5v17"/>';
  I.pin = '<path d="M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/>';
  I.qr = '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2h-2zM18 14h2M14 18h2M18 18h2v2"/>';
  TBL.Estantes = ['estantes', 'id']; TBL.Enderecos = ['enderecos', 'id'];
  const iCad = NAV.findIndex(n => n.id === 'catalogo');
  NAV.splice(iCad + 1, 0, { id: 'estantes', label: 'Estantes e endereços', ic: 'shelf' });

  const VAO = { E: 'esquerdo', D: 'direito' };
  const CORES = ['#2f6db5', '#b07f22', '#2f8a57', '#a3473d', '#6b4fa8', '#1f8a8a', '#b3577f', '#5f6f2a', '#c0672b', '#46628a', '#7a5a3a', '#3f7f6f', '#8f3f8f', '#4d6b9e', '#9a7a1f', '#5a5a5a'];
  const corGen = s => { const gs = [...(S.generos || [])].sort((a, b) => a.sigla.localeCompare(b.sigla)); const i = gs.findIndex(g => g.sigla === s); return i < 0 ? '#8a8f99' : CORES[i % CORES.length]; };
  const estantes = () => [...(S.estantes || [])].filter(e => e.ativa !== false).sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
  const enderecos = () => S.enderecos || [];
  const ender = id => enderecos().find(x => x.id === id);
  const enderDe = (est, n, v) => enderecos().find(x => x.estanteId === est && +x.nivel === +n && x.vao === v);
  const ativos = () => S.exemplares.filter(e => e.status !== 'Baixado');
  const exNo = id => ativos().filter(e => e.enderecoId === id);
  const semEnd = () => ativos().filter(e => !e.enderecoId || !ender(e.enderecoId));
  const cap = en => +en.capacidade || 30;
  const descEnd = en => { const es = (S.estantes || []).find(x => x.id === en.estanteId); return `${es ? es.nome : en.estanteId} · prateleira ${en.nivel} · vão ${VAO[en.vao] || en.vao}`; };
  const vaosDe = es => es.vaos === 1 ? ['U'] : es.vaos === 3 ? ['E', 'C', 'D'] : ['E', 'D'];
  VAO.C = 'central'; VAO.U = 'único';
  window.EST = { ender, exNo, semEnd, descEnd, corGen, estantes, enderecos, enderDe, cap, vaosDe, VAO, ativos,
    abrirPicker: (ids, op) => abrirPicker(ids, op), carregaQR: () => carregaQR(), moduloHtml: (es, o) => moduloHtml(es, o) };

  // sugestão: vão com o gênero preferencial da obra e espaço; depois vão onde já há livros do gênero; depois qualquer vão com espaço
  function sugestoes(genero, qtd = 1, fora = new Set()) {
    const livre = en => !en.bloqueado && !fora.has(en.id) && exNo(en.id).length + qtd <= cap(en);
    const all = enderecos().filter(livre);
    const pref = all.filter(en => en.genero === genero);
    const junto = all.filter(en => en.genero !== genero && exNo(en.id).some(e => (obra(e.obraId) || {}).genero === genero));
    const resto = all.filter(en => !en.genero && !junto.includes(en));
    return [...pref, ...junto, ...resto].slice(0, 3);
  }

  function vaoHtml(en, opt = {}) {
    if (!en) return '<div class="est-vao vazio-x"></div>';
    const xs = exNo(en.id), c = cap(en), pct = Math.min(100, Math.round(xs.length * 100 / c));
    const hi = opt.hi && opt.hi.has(en.id), sug = opt.sug && opt.sug.has(en.id);
    const lomb = xs.slice(0, 40).map(e => `<i style="background:${corGen((obra(e.obraId) || {}).genero)}"></i>`).join('');
    const cls = ['est-vao', hi ? 'hi' : '', sug ? 'sug' : '', xs.length >= c ? 'cheio' : '', !xs.length ? 'vazio' : '', en.bloqueado ? 'bloq' : ''].join(' ');
    return `<button class="${cls}" data-act="${opt.act || 'estVao'}" data-id="${en.id}" aria-label="Vão ${en.codigo}: ${xs.length} de ${c} livros${en.genero ? ', gênero ' + esc(generoNome(en.genero)) : ''}">
      <span class="est-cod">${en.codigo.split('-').slice(1).join('-')}</span><span class="est-n">${xs.length}/${c}</span>
      <span class="est-lomb">${lomb}</span><span class="est-bar"><b style="width:${pct}%"></b></span>
      ${en.genero ? `<span class="est-gen" style="--c:${corGen(en.genero)}">${en.genero}</span>` : ''}</button>`;
  }
  function moduloHtml(es, opt = {}) {
    const vs = vaosDe(es), ens = enderecos().filter(x => x.estanteId === es.id), n = ens.reduce((s, en) => s + exNo(en.id).length, 0), c = ens.reduce((s, en) => s + cap(en), 0);
    const linhas = []; for (let lv = es.niveis; lv >= 1; lv--) linhas.push(`<div class="est-nivel"><span class="est-lv">${lv}</span>${vs.map(v => vaoHtml(enderDe(es.id, lv, v), opt)).join('')}</div>`);
    return `<section class="est-mod ${opt.on ? 'on' : ''}" data-mod="${es.id}" style="--vaos:${vs.length}"><header><b>${esc(es.nome)}</b><span class="small muted">${n}/${c} · ${c ? Math.round(n * 100 / c) : 0}%</span>${isAdmin() && !opt.act ? `<button class="btn sm ghost est-edit" data-act="estEditar" data-id="${es.id}" aria-label="Editar ${esc(es.nome)}" title="Editar módulo">${ic('edit')}</button>` : ''}</header><div class="est-grade">${linhas.join('')}</div><footer class="small muted">chão</footer></section>`;
  }
  function busca(q) {
    const t = norm(q); if (!t || t.length < 2) return [];
    return ativos().filter(e => { const o = obra(e.obraId) || {}; return norm(`${o.titulo} ${o.autor} ${e.codigo} ${e.num}`).includes(t); }).slice(0, 12);
  }

  VIEWS.estantes = {
    render() {
      UI.est = UI.est || { q: '', mod: '', sel: new Set() };
      if (P.hi) { const en = ender(P.hi); if (en) { UI.est.hi = new Set([en.id]); UI.est.mod = en.estanteId; } P.hi = ''; }
      const ess = estantes(); if (!UI.est.mod || !ess.some(e => e.id === UI.est.mod)) UI.est.mod = ess.length ? ess[0].id : '';
      const ens = enderecos(), tot = ens.reduce((s, en) => s + cap(en), 0), alocados = ativos().length - semEnd().length, sem = semEnd();
      const res = busca(UI.est.q), hi = UI.est.hi || new Set(res.filter(e => e.enderecoId).map(e => e.enderecoId));
      const generosUsados = [...new Set(ens.map(en => en.genero).filter(Boolean))];
      return `<div class="page-head"><div><h1>Estantes e endereços</h1><p class="sub">${plural(ess.length, 'módulo', 'módulos')} · ${plural(ens.length, 'endereço', 'endereços')} · endereço = módulo, prateleira (1 é a do chão) e vão.</p></div>
        <div class="inline wrap">${window.WMS ? `<button class="btn primary" data-act="wmsLote">${ic('scan')} Alocar com a câmera</button><button class="btn" data-act="wms3d" aria-pressed="${!!UI.est.v3d}">${ic('cube')} ${UI.est.v3d ? 'Vista frontal' : 'Vista 3D'}</button>` : ''}<button class="btn" data-act="estEtiq">${ic('qr')} Etiquetas de endereço</button>${isAdmin() ? `<button class="btn" data-act="estNovo">${ic('plus')} Novo módulo</button>` : ''}</div></div>
        <div class="kpis">
          <div class="kpi"><span class="k-label">Ocupação</span><span class="k-val">${tot ? Math.round(alocados * 100 / tot) : 0}%</span><span class="k-note">${alocados} de ${tot} lugares</span></div>
          <button class="kpi ${sem.length ? 'warn' : ''}" data-act="estSemIr"><span class="k-label">Sem endereço</span><span class="k-val">${sem.length}</span><span class="k-note">${sem.length ? 'Toque para alocar' : 'Tudo alocado'}</span></button>
          <div class="kpi"><span class="k-label">Vãos cheios</span><span class="k-val">${ens.filter(en => exNo(en.id).length >= cap(en)).length}</span><span class="k-note">de ${ens.length}</span></div>
          <div class="kpi"><span class="k-label">Vãos vazios</span><span class="k-val">${ens.filter(en => !exNo(en.id).length).length}</span><span class="k-note">livres para alocar</span></div>
        </div>
        <section class="panel"><div class="toolbar"><label class="search"><span class="sr">Onde está?</span>${ic('search')}<input id="est-q" data-in="estQ" value="${esc(UI.est.q)}" placeholder="Onde está? Título, autor ou número da etiqueta" autocomplete="off"></label>${UI.est.q || UI.est.hi ? '<button class="btn sm" data-act="estLimpar">Limpar</button>' : ''}</div>
          <div id="est-res">${resHtml(res)}</div>
          <div class="seg est-tabs" role="group" aria-label="Módulo">${ess.map(es => `<button data-act="estMod" data-id="${es.id}" aria-pressed="${es.id === UI.est.mod}">${esc(es.nome)}</button>`).join('')}</div>
          ${UI.est.v3d && window.WMS ? WMS.mapa3d(hi) : `<div class="est-mapa">${ess.map(es => moduloHtml(es, { hi, on: es.id === UI.est.mod })).join('') || '<p class="muted">Nenhum módulo cadastrado.</p>'}</div>`}
          ${generosUsados.length ? `<div class="est-leg small muted">${generosUsados.sort().map(g => `<span><i style="background:${corGen(g)}"></i>${esc(generoNome(g))}</span>`).join('')}<span><i class="sug"></i>Sugerido</span></div>` : ''}
        </section>
        <section class="panel" id="est-sem"><div class="panel-head"><h2>Sem endereço (${sem.length})</h2>${sem.length ? `<div class="inline wrap"><select data-ch="estSemGen" aria-label="Filtrar por gênero"><option value="">Todos os gêneros</option>${[...new Set(sem.map(e => (obra(e.obraId) || {}).genero))].sort().map(g => `<option value="${g}" ${UI.est.gen === g ? 'selected' : ''}>${esc(generoNome(g))}</option>`).join('')}</select><button class="btn sm primary" data-act="estAlocarSel" ${UI.est.sel.size ? '' : 'disabled'}>${ic('pin')} Alocar ${UI.est.sel.size ? UI.est.sel.size + ' ' : ''}marcados</button></div>` : ''}</div>
          ${sem.length ? semHtml(sem) : '<p class="muted">Todos os exemplares estão com endereço.</p>'}</section>
        ${window.WMS ? WMS.indicadores() : ''}`;
    },
    after() { if (UI.est && UI.est.v3d && window.WMS) WMS.after3d(); if (UI.est && UI.est.hi && UI.est.hi.size) { const b = document.querySelector('.est-vao.hi'); if (b) b.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }
  };
  function resHtml(res) {
    if (!UI.est || !UI.est.q || UI.est.q.length < 2) return '';
    if (!res.length) return '<p class="small muted">Nada encontrado.</p>';
    return `<div class="est-res">${res.map(e => { const o = obra(e.obraId) || {}, en = ender(e.enderecoId); return `<div class="est-res-i"><span class="hash">${e.codigo}</span><span class="t"><b>${esc(o.titulo)}</b><span class="small muted">${esc(o.autor)}</span></span>${en ? `<button class="btn sm" data-act="estVer" data-id="${en.id}">${ic('pin')} ${en.codigo}</button>` : `<button class="btn sm" data-act="estAlocar" data-ids="${e.id}">Sem endereço · alocar</button>`}${e.status !== 'Disponível' ? pill(e.status, EX_CLS[e.status]) : ''}</div>`; }).join('')}</div>`;
  }
  function semHtml(sem) {
    const g = UI.est.gen, lista = sem.filter(e => !g || (obra(e.obraId) || {}).genero === g).sort((a, b) => a.num - b.num), mostra = lista.slice(0, 60);
    return `<div class="table-wrap"><table class="table"><thead><tr><th><input type="checkbox" data-ch="estSemTodos" aria-label="Marcar todos" ${mostra.length && mostra.every(e => UI.est.sel.has(e.id)) ? 'checked' : ''}></th><th>Código</th><th>Obra</th><th>Local antigo</th><th></th></tr></thead><tbody>
      ${mostra.map(e => { const o = obra(e.obraId) || {}; return `<tr><td><input type="checkbox" data-ch="estSemMarca" data-id="${e.id}" ${UI.est.sel.has(e.id) ? 'checked' : ''} aria-label="Marcar ${e.codigo}"></td><td data-label="Código"><span class="hash">${e.codigo}</span></td><td data-label="Obra"><div class="t">${esc(o.titulo)}</div><div class="s">${esc(o.autor)}</div></td><td data-label="Local antigo" class="small">${esc(e.localAntigo || e.local || '—')}</td><td class="actions"><button class="btn sm" data-act="estAlocar" data-ids="${e.id}">${ic('pin')} Alocar</button></td></tr>`; }).join('')}
      </tbody></table></div>${lista.length > mostra.length ? `<p class="small muted">Mostrando ${mostra.length} de ${lista.length}. Filtre por gênero ou aloque estes primeiro.</p>` : ''}`;
  }

  // escolha de endereço (alocar ou mover): módulo + grade com sugestões destacadas
  function pickerHtml() {
    const pk = UI.estPick, xs = pk.ids.map(exem), gen = (obra(xs[0].obraId) || {}).genero, ess = estantes();
    const sug = sugestoes(gen, xs.length, new Set(xs.map(e => e.enderecoId).filter(Boolean))); if (!pk.mod) pk.mod = sug.length ? sug[0].estanteId : (ess[0] || {}).id;
    const es = ess.find(e => e.id === pk.mod) || ess[0], destino = pk.dest ? ender(pk.dest) : null, atual = xs.length === 1 && xs[0].enderecoId ? ender(xs[0].enderecoId) : null;
    return `<h2>${pk.titulo || (atual ? 'Mudar de endereço' : 'Escolher o endereço')}</h2>
      <p>${xs.length === 1 ? `<b>${esc((obra(xs[0].obraId) || {}).titulo)}</b><br><span class="small muted"><span class="mono">${xs[0].codigo}</span>${atual ? ` · hoje em <b>${atual.codigo}</b>` : ' · sem endereço'}</span>` : `<b>${plural(xs.length, 'exemplar', 'exemplares')}</b> marcados`}</p>
      ${sug.length ? `<div class="est-sugs"><span class="small muted">Sugestão:</span>${sug.map(en => `<button class="btn sm ${pk.dest === en.id ? 'primary' : ''}" data-act="estPickDest" data-id="${en.id}">${en.codigo} <span class="small">${exNo(en.id).length}/${cap(en)}</span></button>`).join('')}</div>` : '<p class="small muted">Nenhum vão com espaço livre.</p>'}
      <div class="seg" role="group" aria-label="Módulo">${ess.map(e => `<button data-act="estPickMod" data-id="${e.id}" aria-pressed="${e.id === es.id}">${esc(e.nome)}</button>`).join('')}</div>
      <div class="est-mapa est-pick">${es ? moduloHtml(es, { on: true, act: 'estPickDest', hi: new Set(pk.dest ? [pk.dest] : []), sug: new Set(sug.map(s => s.id)) }) : ''}</div>
      <p class="small ${destino ? '' : 'muted'}" id="est-dest">${destino ? `Destino: <b>${destino.codigo}</b> — ${esc(descEnd(destino))} · ${exNo(destino.id).length}/${cap(destino)} livros${exNo(destino.id).length + xs.length > cap(destino) ? ' <span style="color:var(--warn)">· vai passar da capacidade</span>' : ''}` : 'Toque em um vão para escolher.'}</p>
      ${pk.extra ? pk.extra(destino) : ''}
      <div class="modal-actions">${atual && !pk.onOk ? '<button class="btn" data-act="estTirar">Tirar do endereço</button>' : ''}<button class="btn" data-act="close">Cancelar</button><button class="btn primary" data-act="estPickOk" ${destino ? '' : 'disabled'}>${pk.okTxt || 'Salvar'}</button></div>`;
  }
  function abrirPicker(ids, op = {}) { UI.estPick = Object.assign({ ids, mod: '', dest: '' }, op); openModal(pickerHtml()); const m = $('#modal-root .modal'); if (m) m.classList.add('modal-est'); }
  function repintarPicker() { const m = $('#modal-root .modal'); if (m) m.innerHTML = pickerHtml(); }
  function salvarEnd(ids, enderecoId) {
    run(async () => {
      const r = await api('exemplar.endereco', { ids, enderecoId }, { msg: 'Salvando…' });
      closeModal(); UI.est = UI.est || { q: '', sel: new Set() }; ids.forEach(id => UI.est.sel && UI.est.sel.delete(id));
      const en = ender(enderecoId); render();
      toast(enderecoId ? `${plural(r.alterados, 'exemplar alocado', 'exemplares alocados')} em ${en ? en.codigo : ''}` : 'Exemplar ficou sem endereço');
    });
  }

  function vaoModal(id) {
    const en = ender(id), xs = exNo(id).sort((a, b) => a.num - b.num), c = cap(en);
    return `<h2>Vão ${en.codigo}</h2><p class="small muted">${esc(descEnd(en))}</p>
      <div class="est-vao-info"><span><b>${xs.length}</b>/${c} livros</span>${en.genero ? `<span class="est-gen" style="--c:${corGen(en.genero)}">${esc(generoNome(en.genero))}</span>` : '<span class="small muted">Sem gênero preferencial</span>'}${en.bloqueado ? pill('Bloqueado', 'mute') : ''}</div>
      ${xs.length ? `<div class="est-lista">${xs.map(e => { const o = obra(e.obraId) || {}; return `<div class="est-li"><i style="background:${corGen(o.genero)}"></i><span class="hash">${e.codigo}</span><span class="t"><b>${esc(o.titulo)}</b><span class="small muted">${esc(o.autor)}</span></span>${e.status !== 'Disponível' ? pill(e.status, EX_CLS[e.status]) : ''}<button class="btn sm" data-act="estMover" data-id="${e.id}">Mover</button></div>`; }).join('')}</div>` : '<p class="muted">Vão vazio.</p>'}
      ${isAdmin() ? `<details class="est-cfg"><summary>Configurar o vão</summary><div class="fields">
        <div class="field"><label for="m-ecap">Capacidade (livros)</label><input id="m-ecap" type="number" min="1" max="200" value="${c}"></div>
        <div class="field"><label for="m-egen">Gênero preferencial</label><select id="m-egen"><option value="">Nenhum</option>${[...S.generos].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(g => `<option value="${g.sigla}" ${en.genero === g.sigla ? 'selected' : ''}>${esc(g.nome)} (${g.sigla})</option>`).join('')}</select></div>
        <label class="check"><input type="checkbox" id="m-ebloq" ${en.bloqueado ? 'checked' : ''}> Bloqueado (não recebe livros)</label></div>
        <button class="btn sm primary" data-act="estVaoSalvar" data-id="${en.id}">Salvar configuração</button></details>` : ''}
      <div class="modal-actions"><button class="btn" data-act="estEtiqUm" data-id="${en.id}">${ic('qr')} Etiqueta</button>${window.WMS ? `<button class="btn" data-act="wmsLote" data-id="${en.id}">${ic('scan')} Ler livros para este vão</button>` : ''}<button class="btn" data-act="estAlocarAqui" data-id="${en.id}">${ic('pin')} Alocar aqui</button><button class="btn primary" data-act="close">Fechar</button></div>`;
  }

  // etiquetas de endereço com QR (biblioteca qrcode-generator, carregada só quando precisa)
  function carregaQR() { return window.qrcode ? Promise.resolve() : new Promise((ok, err) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js'; s.onload = ok; s.onerror = () => err(new Error('Não foi possível carregar o gerador de QR Code. Confira a internet.')); document.head.appendChild(s); }); }
  function qrSvg(txt) { const q = qrcode(0, 'M'); q.addData(txt); q.make(); return q.createSvgTag({ cellSize: 3, margin: 0, scalable: true }); }
  function imprimirEtiquetas(ens) {
    run(async () => {
      await carregaQR();
      printHTML(`<div class="est-etq-folha">${ens.map(en => `<div class="est-etq"><div class="est-etq-qr">${qrSvg('END:' + en.codigo)}</div><div><b>${en.codigo}</b><span>${esc(descEnd(en))}</span>${en.genero ? `<em>${esc(generoNome(en.genero))}</em>` : ''}</div></div>`).join('')}</div>`, 'est-print');
    });
  }

  Object.assign(INP, { estQ(el) { UI.est.q = el.value; UI.est.hi = null; const res = busca(el.value); $('#est-res').innerHTML = resHtml(res); const hi = new Set(res.filter(e => e.enderecoId).map(e => e.enderecoId)); document.querySelectorAll('.est-mapa .est-vao').forEach(b => b.classList.toggle('hi', hi.has(b.dataset.id))); if (hi.size) { const en = ender([...hi][0]); if (en && en.estanteId !== UI.est.mod) { UI.est.mod = en.estanteId; document.querySelectorAll('.est-mod').forEach(m => m.classList.toggle('on', m.dataset.mod === en.estanteId)); document.querySelectorAll('.est-tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === en.estanteId)); } } } });
  Object.assign(CHG, {
    estSemGen(el) { UI.est.gen = el.value; render(); },
    estSemMarca(el) { UI.est.sel[el.checked ? 'add' : 'delete'](el.dataset.id); render(); },
    estSemTodos(el) { const g = UI.est.gen; semEnd().filter(e => !g || (obra(e.obraId) || {}).genero === g).sort((a, b) => a.num - b.num).slice(0, 60).forEach(e => UI.est.sel[el.checked ? 'add' : 'delete'](e.id)); render(); },
  });
  Object.assign(ACT, {
    estMod(t) { UI.est.mod = t.dataset.id; render(); },
    estLimpar() { UI.est.q = ''; UI.est.hi = null; render(); },
    estVer(t) { const en = ender(t.dataset.id); UI.est.hi = new Set([en.id]); UI.est.mod = en.estanteId; render(); },
    estVao(t) { openModal(vaoModal(t.dataset.id)); const m = $('#modal-root .modal'); if (m) m.classList.add('modal-est'); },
    estSemIr() { const s = $('#est-sem'); if (s) s.scrollIntoView({ behavior: 'smooth' }); },
    estAlocar(t) { abrirPicker(t.dataset.ids.split(',')); },
    estAlocarSel() { if (UI.est.sel.size) abrirPicker([...UI.est.sel]); },
    estMover(t) { abrirPicker([t.dataset.id]); },
    estAlocarAqui(t) { const sem = semEnd(); if (!sem.length) { toast('Não há exemplares sem endereço.'); return; } UI.est.gen = ender(t.dataset.id).genero || UI.est.gen; closeModal(); render(); ACT.estSemIr(); toast('Marque os exemplares e toque em "Alocar marcados".'); },
    estPickMod(t) { UI.estPick.mod = t.dataset.id; repintarPicker(); },
    estPickDest(t) { const en = ender(t.dataset.id); if (en.bloqueado) { toast('Este vão está bloqueado.', 'bad'); return; } UI.estPick.dest = en.id; UI.estPick.mod = en.estanteId; repintarPicker(); },
    estPickOk() { const pk = UI.estPick; if (pk.onOk) pk.onOk(pk.dest); else salvarEnd(pk.ids, pk.dest); },
    estTirar() { salvarEnd(UI.estPick.ids, ''); },
    estVaoSalvar(t) { const capv = parseInt($('#m-ecap').value); if (!(capv >= 1 && capv <= 200)) { toast('Capacidade entre 1 e 200.', 'bad'); return; } run(async () => { await api('endereco.salvar', { id: t.dataset.id, capacidade: capv, genero: $('#m-egen').value, bloqueado: $('#m-ebloq').checked }, { msg: 'Salvando…' }); openModal(vaoModal(t.dataset.id)); $('#modal-root .modal').classList.add('modal-est'); render(); toast('Vão atualizado'); }); },
    estEtiq() {
      const ess = estantes();
      openModal(`<h2>Etiquetas de endereço</h2><p class="muted">Uma etiqueta por vão, com QR Code, para colar na faixa da frente da prateleira. Na auditoria e na alocação, basta ler o QR.</p>
        <div class="field"><span class="lbl">Módulos</span>${ess.map(es => `<label class="check"><input type="checkbox" class="m-etq-mod" value="${es.id}" checked> ${esc(es.nome)} (${enderecos().filter(x => x.estanteId === es.id).length} etiquetas)</label>`).join('')}</div>
        <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn primary" data-act="estEtiqOk">${ic('print')} Imprimir</button></div>`);
    },
    estEtiqOk() { const ms = [...document.querySelectorAll('.m-etq-mod:checked')].map(i => i.value); if (!ms.length) { toast('Escolha ao menos um módulo.', 'bad'); return; } const ens = enderecos().filter(en => ms.includes(en.estanteId)).sort((a, b) => { const oa = ((S.estantes || []).find(x => x.id === a.estanteId) || {}).ordem || 0, ob = ((S.estantes || []).find(x => x.id === b.estanteId) || {}).ordem || 0, V = 'ECDU'; return oa - ob || a.nivel - b.nivel || V.indexOf(a.vao) - V.indexOf(b.vao); }); closeModal(); imprimirEtiquetas(ens); },
    estEtiqUm(t) { imprimirEtiquetas([ender(t.dataset.id)]); },
    estNovo() {
      const n = estantes().length + 1;
      openModal(`<h2>Novo módulo</h2><p class="muted">O app cria os endereços de cada vão. Exemplo: módulo ${n}, prateleira 3, vão esquerdo vira <span class="mono">M${n}-3-E</span>.</p>
        <div class="fields"><div class="field"><label for="m-mnome">Nome</label><input id="m-mnome" value="Módulo ${n}"></div>
        <div class="field"><label for="m-mniv">Prateleiras (altura)</label><input id="m-mniv" type="number" min="1" max="20" value="7"></div>
        <div class="field"><label for="m-mvao">Vãos por prateleira</label><select id="m-mvao"><option value="1">1 (sem divisão)</option><option value="2" selected>2 (esquerdo e direito)</option><option value="3">3 (esquerdo, central e direito)</option></select></div>
        <div class="field"><label for="m-mcap">Capacidade por vão (livros)</label><input id="m-mcap" type="number" min="1" max="200" value="30"></div></div>
        <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn primary" data-act="estNovoOk">Criar módulo</button></div>`);
    },
    // versão 2.5.1: editar (nome e prateleiras) e excluir módulo vazio
    estEditar(t) {
      const es = (S.estantes || []).find(x => x.id === t.dataset.id); if (!es) return;
      const ens = enderecos().filter(x => x.estanteId === es.id), n = ens.reduce((s2, en) => s2 + exNo(en.id).length, 0);
      openModal(`<h2>Editar ${esc(es.nome)}</h2>
        <div class="fields"><div class="field"><label for="m-enome">Nome</label><input id="m-enome" maxlength="60" value="${esc(es.nome)}"></div>
        <div class="field"><label for="m-eniv">Prateleiras (altura)</label><input id="m-eniv" type="number" min="1" max="20" value="${es.niveis}"></div></div>
        <p class="small muted">Ao diminuir, os vãos das prateleiras de cima são apagados (só se estiverem vazios). Ao aumentar, os vãos novos são criados com a capacidade do módulo. Os vãos por prateleira (${vaosDe(es).length}) não mudam.</p>
        <div class="modal-actions"><button class="btn danger" data-act="estExcluir" data-id="${es.id}" ${n ? `disabled title="Tem ${n} livros"` : ''}>Excluir módulo</button><span style="flex:1"></span><button class="btn" data-act="close">Cancelar</button><button class="btn primary" data-act="estEditarOk" data-id="${es.id}">Salvar</button></div>
        ${n ? `<p class="small muted">Para excluir, o módulo precisa estar vazio (hoje tem ${plural(n, 'livro', 'livros')}).</p>` : ''}`);
    },
    estEditarOk(t) {
      const nome = $('#m-enome').value.trim(), niveis = parseInt($('#m-eniv').value);
      if (!nome || !(niveis >= 1 && niveis <= 20)) { toast('Confira o nome e as prateleiras (1 a 20).', 'bad'); return; }
      run(async () => {
        const r = await api('estante.editar', { id: t.dataset.id, nome, niveis }, { msg: 'Salvando o módulo…' });
        const fora = new Set(r.removidos || []); S.enderecos = (S.enderecos || []).filter(x => !fora.has(x.id));
        closeModal(); render();
        toast(`${nome} salvo` + (fora.size ? ` · ${plural(fora.size, 'vão removido', 'vãos removidos')}` : '') + (r.criados ? ` · ${plural(r.criados, 'vão criado', 'vãos criados')}` : ''));
      });
    },
    estExcluir(t) {
      const es = (S.estantes || []).find(x => x.id === t.dataset.id);
      openModal(`<h2>Excluir ${esc(es.nome)}?</h2><p>Os ${plural(enderecos().filter(x => x.estanteId === es.id).length, 'endereço', 'endereços')} do módulo serão apagados. As etiquetas impressas dele deixam de valer. Isso não pode ser desfeito.</p>
        <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn danger" data-act="estExcluirOk" data-id="${es.id}">Excluir módulo</button></div>`);
    },
    estExcluirOk(t) {
      run(async () => {
        const r = await api('estante.excluir', { id: t.dataset.id }, { msg: 'Excluindo…' });
        const fora = new Set(r.removidos || []); S.enderecos = (S.enderecos || []).filter(x => !fora.has(x.id)); S.estantes = (S.estantes || []).filter(x => x.id !== r.estante);
        closeModal(); if (UI.est) UI.est.mod = ''; render(); toast('Módulo excluído');
      });
    },
    estNovoOk() {
      const nome = $('#m-mnome').value.trim(), niveis = parseInt($('#m-mniv').value), vaos = parseInt($('#m-mvao').value), capacidade = parseInt($('#m-mcap').value);
      if (!nome || !(niveis >= 1 && niveis <= 20) || !(capacidade >= 1 && capacidade <= 200)) { toast('Confira nome, prateleiras (1 a 20) e capacidade (1 a 200).', 'bad'); return; }
      run(async () => { const r = await api('estante.salvar', { nome, niveis, vaos, capacidade }, { msg: 'Criando os endereços…' }); closeModal(); UI.est = UI.est || { q: '', sel: new Set() }; UI.est.mod = r.id; render(); toast(`${nome} criado com ${plural(r.enderecos, 'endereço', 'endereços')}`); });
    },
    // na ficha da obra, "mudar a prateleira" passa a escolher o endereço
    exLocal(t) { const ids = t.dataset.id ? [t.dataset.id] : S.exemplares.filter(e => e.obraId === t.dataset.obra && e.status !== 'Baixado').map(e => e.id); if (ids.length) abrirPicker(ids); },
  });
})();
