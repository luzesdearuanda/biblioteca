/* Biblioteca da Associação Centro de Umbanda Luzes de Aruanda — aplicativo web.
   Os dados ficam na planilha da conta da biblioteca; este arquivo só conversa com a API (Apps Script). */
'use strict';
/* ============ Utilitários ============ */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const z = n => String(n).padStart(2, '0');
const isoLocal = d => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
const TODAY = () => isoLocal(new Date());
const addDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return isoLocal(new Date(y, m - 1, d + n)); };
const diffDays = (a, b) => { const p = s => s.split('-').map(Number); const [y1, m1, d1] = p(a), [y2, m2, d2] = p(b); return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 864e5); };
const fmtD = iso => { if (!iso) return '—'; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
const nowStamp = () => { const d = new Date(); return `${isoLocal(d)} ${z(d.getHours())}:${z(d.getMinutes())}`; };
const fmtStamp = s => s ? `${fmtD(s.slice(0, 10))} ${s.slice(11)}` : '—';
const hhmm = () => { const d = new Date(); return `${z(d.getHours())}:${z(d.getMinutes())}`; };
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const digits = s => String(s || '').replace(/\D/g, '');
/* Padronização do preenchimento (as mesmas regras na API e no site).
   nome: iniciais maiúsculas, com da/das/de/do/dos/e em minúsculo (José Augusto da Silva; Rua Sete de Setembro; Passo Fundo/RS).
   frase: começa com maiúscula; texto todo em caixa alta vira minúsculo (siglas como PIX e CNH continuam em maiúsculas).
   tel: (54) 9 9999-9999 para celular e (54) 3333-3333 para fixo; devolve null quando falta o DDD. */
const PADRAO = (() => {
  const PART = ['da', 'das', 'de', 'do', 'dos', 'e', 'di', 'du', 'del', 'van', 'von'];
  const SIGLAS = ['PIX', 'CPF', 'RG', 'CNH', 'CIN', 'CEP', 'CNPJ', 'INSS', 'SUS', 'LTDA', 'MEI', 'ONG', 'TV', 'DVD', 'CD', 'USB', 'LED', 'BR', 'RS', 'SC', 'PR', 'SP', 'RJ', 'MG'];
  const UF = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
  const ROMANO = /^(?=[ivx]{2,}$)x{0,3}(ix|iv|v?i{0,3})$/;
  const ACENTO = { mae: 'Mãe', irma: 'Irmã', irmao: 'Irmão', conjuge: 'Cônjuge', tio: 'Tio', tia: 'Tia', 'nao': 'Não', 'sim': 'Sim' };
  const limpa = s => String(s == null ? '' : s).replace(/[\t\u00a0 ]+/g, ' ').trim();
  const cap = w => w.replace(/\p{L}/u, c => c.toUpperCase());
  function palavra(w, primeira) {
    if (/\d/.test(w)) return w.toUpperCase(); // BR-285, 201A, 1º
    const lw = w.toLowerCase(), so = w.replace(/[^\p{L}]/gu, '');
    if (!primeira && PART.indexOf(lw) >= 0) return lw;
    if (ROMANO.test(lw)) return lw.toUpperCase(); // João Paulo II
    if (so.length >= 2 && SIGLAS.indexOf(so) >= 0 && so === so.toUpperCase()) return w; // CEP, RS digitados em sigla
    // partes separadas por hífen, apóstrofo ou barra (Maria-Clara, D'Ávila, Passo Fundo/RS)
    return lw.split(/([-'’\/])/).map((p, i, arr) => {
      const l = p.replace(/[^\p{L}]/gu, '');
      return i > 0 && arr[i - 1] === '/' && l.length === 2 && UF.indexOf(l.toUpperCase()) >= 0 ? p.toUpperCase() : cap(p);
    }).join('');
  }
  const nome = s => limpa(s).split(' ').filter(Boolean).map((w, i) => palavra(w, i === 0)).join(' ');
  function caixaAlta(t) { // TUDO EM CAIXA ALTA → minúsculo, preservando as siglas
    const letras = t.replace(/[^\p{L}]/gu, '');
    if (letras.length < 2 || letras !== letras.toUpperCase() || letras === letras.toLowerCase()) return t;
    return t.toLowerCase().replace(/\p{L}+/gu, w => w.length > 1 && SIGLAS.indexOf(w.toUpperCase()) >= 0 ? w.toUpperCase() : w);
  }
  function frase(s, multilinha) {
    let t = String(s == null ? '' : s).replace(/\r\n?/g, '\n');
    t = multilinha ? t.split('\n').map(limpa).join('\n').replace(/\n{3,}/g, '\n\n').trim() : limpa(t.replace(/\n+/g, ' '));
    t = t.split('\n').map(caixaAlta).join('\n'); // em texto de várias linhas, linha a linha
    return t.replace(/(^|[.!?]\s+|\n)([^\p{L}\p{N}]*?)(\p{L})/gu, (m, a, b, c) => a + b + c.toUpperCase());
  }
  // parentesco e respostas curtas: corrige acentos comuns (MAE → Mãe)
  const curto = s => { const f = frase(s), k = f.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return ACENTO[k] || f; };
  function tel(s) {
    const t = limpa(s); if (!t) return '';
    if (/^\+/.test(t) && !/^\+\s*55/.test(t)) return t; // número de fora do Brasil
    let d = t.replace(/\D/g, '');
    if ((d.length === 12 || d.length === 13) && d.slice(0, 2) === '55') d = d.slice(2);
    if ((d.length === 11 || d.length === 12) && d[0] === '0') d = d.slice(1);
    if (d.length === 10 && /[6-9]/.test(d[2])) d = d.slice(0, 2) + '9' + d.slice(2); // celular gravado sem o 9
    if (d.length === 11) return `(${d.slice(0, 2)}) ${d[2]} ${d.slice(3, 7)}-${d.slice(7)}`;
    if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return null;
  }
  const upper = s => limpa(s).toUpperCase();
  // tipo: nome | frase | texto (várias linhas) | curto | tel | upper
  function campo(tipo, v) {
    if (tipo === 'nome') return nome(v);
    if (tipo === 'frase') return frase(v);
    if (tipo === 'texto') return frase(v, true);
    if (tipo === 'curto') return curto(v);
    if (tipo === 'tel') return tel(v);
    if (tipo === 'upper') return upper(v);
    return v;
  }
  return { nome, frase, curto, tel, upper, campo };
})();
// Campos que se ajustam sozinhos ao sair deles (a API aplica as mesmas regras ao gravar)
const FMT_ID = { 'f-nome': 'nome', 'f-tel': 'tel', 'f-uobs': 'texto' };
document.addEventListener('focusout', e => {
  const el = e.target, tipo = el && el.id && FMT_ID[el.id];
  if (!tipo || el.readOnly || el.disabled || !('value' in el)) return;
  const v = PADRAO.campo(tipo, el.value);
  if (v !== null && v !== el.value) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }
});
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function rndHex(n) {
  const a = new Uint8Array(Math.ceil(n / 2));
  if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(a); else for (let i = 0; i < a.length; i++) a[i] = Math.random() * 256 | 0;
  return Array.from(a, b => b.toString(16).padStart(2, '0')).join('').slice(0, n).toUpperCase();
}
function newId(prefix, groups = 3) { return prefix + '-' + rndHex(groups * 4).match(/.{4}/g).join('-'); }
/* Código do exemplar: LIV-0001-ESP (número único no acervo + sigla do gênero). Gerado pelo servidor. */
const fmtNum = n => String(n).padStart(4, '0');
// Aceita "42", "0042", "42esp", "liv 0042 esp", "LIV-0042-ESP". Devolve {num, sigla} ou null.
function parseCodigo(v) {
  let s = String(v || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (s.startsWith('LIV')) s = s.slice(3);
  const m = s.match(/^([A-Z]{3})?(\d{1,6})([A-Z]{3})?$/);
  if (!m) return null;
  return { num: parseInt(m[2], 10), sigla: m[3] || m[1] || '' };
}
const codeCompact = c => c.replace(/[^0-9A-Z]/g, '').replace(/^LIV/, '');

/* CPF */
function cpfDV(b9) {
  let s = 0; for (let i = 0; i < 9; i++) s += +b9[i] * (10 - i);
  let d1 = (s * 10) % 11; if (d1 === 10) d1 = 0;
  s = 0; const b10 = b9 + d1; for (let i = 0; i < 10; i++) s += +b10[i] * (11 - i);
  let d2 = (s * 10) % 11; if (d2 === 10) d2 = 0;
  return '' + d1 + d2;
}
function cpfValido(c) { c = digits(c); if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false; return cpfDV(c.slice(0, 9)) === c.slice(9); }
function fmtCPF(c) { c = digits(c); return c.length === 11 ? `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}` : c; }
function maskCPF(c) { c = digits(c); return `***.${c.slice(3, 6)}.${c.slice(6, 9)}-**`; }
function typeCPF(v) {
  const d = digits(v).slice(0, 11); let o = d.slice(0, 3);
  if (d.length > 3) o += '.' + d.slice(3, 6);
  if (d.length > 6) o += '.' + d.slice(6, 9);
  if (d.length > 9) o += '-' + d.slice(9);
  return o;
}
const showCPF = c => isAdmin() ? fmtCPF(c) : maskCPF(c);

/* Ícones */
const I = {
  upload: '<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 20h16"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  tablet: '<rect x="5" y="2.5" width="14" height="19" rx="2"/><path d="M9 7h6M9 10.5h6M9 14h4"/><path d="M11 18.5h2"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  book: '<path d="M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2 2 2 0 0 0 2 2h13"/><path d="M8 7h7"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>',
  swap: '<path d="M4 7h14l-4-4"/><path d="M20 17H6l4 4"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
  tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
  portal: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  tema: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M2.5 12h3M18.5 12h3M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1"/>',
  shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 8v8M10 8v8M13 8v8M17 8v8"/>',
  flash: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  ret: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  logout: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4"/><path d="M10 17l5-5-5-5M15 12H3"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>',
  alert: '<path d="M12 3l9.5 17h-19z"/><path d="M12 10v4.5M12 17.5h.01"/>',
  print: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  clip: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 2.5h6v3H9z"/><path d="M9 13l2 2 4-4.5"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14-5L4 8"/><path d="M4 3v5h5"/><path d="M4 13a8 8 0 0 0 14 5l2-2"/><path d="M20 21v-5h-5"/>',
};
// versão 2.6: ícones novos (estantes, auditoria, empréstimo)
Object.assign(I, {
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>',
  wa: '<path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-1.8-1.8l.8-1-1-2z"/>',
  cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  hourglass: '<path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9"/>',
});
const ic = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n] || ''}</svg>`;

/* ============ Estado e comunicação com a API ============ */
const CFG = window.BIBLIOTECA_CONFIG || {};
const LOGO = 'logo.png';
let S = null; // dados carregados da planilha (via Apps Script)
const UI = { login: 'start', loginMsg: '', deniedMsg: '', errMsg: '', menu: false, lastUpdate: hhmm(), lastSync: 0, draft: null, lbl: null, mailTab: 0, gb: [], busy: 0, prev: null, prot: null };
const TOKEN_KEY = 'biblioteca-luzes-token';
const DEFAULT_ASSOC = { nome: 'Associação Centro de Umbanda Luzes de Aruanda', cnpj: '', endereco: '', telefone: '', email: '', site: '' };
function cnpjValido(c) {
  c = digits(c); if (c.length !== 14 || /^(\d)\1{13}$/.test(c)) return false;
  const dv = (b, w) => { let s = 0; for (let i = 0; i < b.length; i++) s += +b[i] * w[i]; const r = s % 11; return r < 2 ? 0 : 11 - r; };
  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], w2 = [6, ...w1];
  const d1 = dv(c.slice(0, 12), w1), d2 = dv(c.slice(0, 12) + d1, w2);
  return c.slice(12) === '' + d1 + d2;
}
const fmtCNPJ = c => { c = digits(c); return c.length === 14 ? `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}` : c; };
function assocLinhas() {
  const a = { ...DEFAULT_ASSOC, ...((S && S.config && S.config.assoc) || {}) };
  const l1 = [a.cnpj ? `CNPJ ${fmtCNPJ(a.cnpj)}` : '', a.endereco].filter(Boolean).join(' · ');
  const l2 = [a.telefone, a.email, a.site].filter(Boolean).join(' · ');
  return { nome: a.nome || DEFAULT_ASSOC.nome, l1, l2 };
}
const fmtBRL = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const termoTexto = () => String(S.config.termo || '').split('{valor}').join(fmtBRL(S.config.valorTaxa));
const configurado = () => CFG.API_URL && CFG.CLIENT_ID && !/COLE_AQUI/.test(CFG.API_URL + CFG.CLIENT_ID);

function getToken() { try { return sessionStorage.getItem(TOKEN_KEY) || UI.token || ''; } catch (e) { return UI.token || ''; } }
function setToken(t) { UI.token = t || ''; try { if (t) sessionStorage.setItem(TOKEN_KEY, t); else sessionStorage.removeItem(TOKEN_KEY); } catch (e) { } }

class ApiError extends Error { constructor(code, message, extra) { super(message); this.code = code; this.extra = extra; } }
function busy(on, msg) {
  UI.busy = Math.max(0, UI.busy + (on ? 1 : -1));
  const el = $('#busy'); if (!el) return;
  el.hidden = UI.busy === 0;
  if (on && msg) $('#busy-msg').textContent = msg; else if (!UI.busy) $('#busy-msg').textContent = 'Salvando…';
}
async function api(action, payload = {}, opt = {}) {
  if (!opt.silent) busy(true, opt.msg);
  try {
    let res;
    try { res = await fetch(CFG.API_URL, { method: 'POST', body: JSON.stringify({ action, token: getToken(), payload }), redirect: 'follow' }); }
    catch (e) { throw new ApiError('NET', 'Sem conexão com o servidor. Confira a internet e tente de novo.'); }
    if (!res.ok) throw new ApiError('NET', `O servidor respondeu com erro (${res.status}). Tente de novo.`);
    let j; try { j = await res.json(); } catch (e) { throw new ApiError('NET', 'Resposta inválida do servidor. Confira se a implantação do Apps Script está como "Qualquer pessoa".'); }
    if (!j.ok) {
      if (j.error && j.error.detail) console.error('Erro no servidor:', j.error.detail);
      throw new ApiError(j.error.code, j.error.message, j.error.extra);
    }
    if (j.data.changes) applyChanges(j.data.changes);
    return j.data.result;
  } catch (e) {
    if (e.code === 'AUTH' && action !== 'bootstrap') sessionExpired(e.message);
    throw e;
  } finally { if (!opt.silent) busy(false); }
}
const TBL = { Obras: ['obras', 'id'], Exemplares: ['exemplares', 'id'], Usuarios: ['usuarios', 'id'], Emprestimos: ['emprestimos', 'id'], Protocolos: ['protocolos', 'id'], Ocorrencias: ['ocorrencias', 'id'], Generos: ['generos', 'sigla'], Operadores: ['operadores', 'email'], Auditorias: ['auditorias', 'id'], Solicitacoes: ['solicitacoes', 'id'], Acessos: ['acessos', 'userId'], Cantigas: ['cantigas', 'id'], CantSecoes: ['cantSecoes', 'id'], CantToques: ['cantToques', 'id'], Digitais: ['digitais', 'id'] , Espera: ['esperas', 'id']};
function applyChanges(ch) {
  if (!S) return;
  Object.keys(TBL).forEach(name => {
    const [key, id] = TBL[name];
    (ch[name] || []).forEach(o => {
      const arr = S[key], i = arr.findIndex(x => x[id] === o[id]);
      if (name === 'Auditorias') o.itens = i >= 0 ? arr[i].itens : (o.itens || []);
      if (i >= 0) arr[i] = o; else arr.push(o);
    });
  });
  (ch.AuditoriaItens || []).forEach(it => {
    const a = S.auditorias.find(x => x.id === it.audId); if (!a) return;
    const i = a.itens.findIndex(x => x.exId === it.exId); if (i >= 0) a.itens[i] = it; else a.itens.push(it);
  });
  S.emprestimos = S.emprestimos.filter(l => !l.cancelado);
  if (ch.config) S.config = ch.config;
  if (ch.seq != null) S.seq = ch.seq;
  if (ch.LogAlertas) S.alertLog.push(...ch.LogAlertas);
  if (ch.RegistroAtividades) S.atividades.unshift(...ch.RegistroAtividades.slice().reverse());
  UI.lastUpdate = hhmm();
}
// Executa uma ação e mostra o erro de forma amigável
async function run(fn) {
  try { return await fn(); }
  catch (e) { if (e && e.code === 'AUTH') return; console.error(e); toast((e && e.message) || 'Erro inesperado. Tente de novo.', 'bad'); }
}

/* ---- Login com Google ---- */
function renderGoogleButton() {
  const el = $('#g-btn'); if (!el) return;
  if (!(window.google && google.accounts && google.accounts.id)) { setTimeout(renderGoogleButton, 300); return; }
  if (!UI.gInit) { google.accounts.id.initialize({ client_id: CFG.CLIENT_ID, callback: r => { setToken(r.credential); boot(); }, auto_select: false, cancel_on_tap_outside: true, ux_mode: 'popup' }); UI.gInit = true; }
  el.innerHTML = '';
  google.accounts.id.renderButton(el, { theme: 'filled_blue', size: 'large', text: 'signin_with', shape: 'pill', locale: 'pt-BR', width: 280 });
}
async function boot(keepView) {
  if (!keepView) { UI.login = 'loading'; render(); }
  try {
    const d = await api('bootstrap', {}, { silent: !keepView, msg: 'Atualizando…' });
    d.session = d.me; d.emprestimos = d.emprestimos.filter(l => !l.cancelado);
    S = d; UI.lastSync = Date.now(); UI.lastUpdate = hhmm(); UI.login = 'start'; UI.loginMsg = '';
    if (keepView) render(); else go(VIEW || 'inicio');
    return true;
  } catch (e) {
    if (e.code === 'FORBIDDEN') { setToken(''); S = null; UI.login = 'denied'; UI.deniedMsg = e.message; render(); }
    else if (e.code === 'AUTH') sessionExpired(e.message);
    else if (keepView) toast(e.message, 'bad');
    else { UI.login = 'error'; UI.errMsg = e.message; render(); }
  }
}
function sessionExpired(msg) { setToken(''); S = null; UI.login = 'start'; UI.loginMsg = msg || 'Sua sessão expirou. Entre com Google de novo.'; closeModal(); render(); }
/* ============ Consultas ============ */
const isAdmin = () => S && S.session && S.session.perfil === 'Admin';
const obra = id => S.obras.find(o => o.id === id);
const exem = id => S.exemplares.find(e => e.id === id);
const exByNum = n => S.exemplares.find(e => e.num === n);
const genero = s => (S.generos || []).find(g => g.sigla === s);
const generoNome = s => (genero(s) || { nome: s }).nome;
const user = id => S.usuarios.find(u => u.id === id);
// CPF próprio (um menor associado pode usar o CPF do responsável: cpfResp)
const userByCPF = c => S.usuarios.find(u => u.cpf === digits(c) && !u.cpfResp);
const usersByCPF = c => S.usuarios.filter(u => u.cpf === digits(c));
const fmtMat = n => String(n || 0).padStart(4, '0');
const MARCA_SECRETARIA = 'Desligado(a) ou falecido(a) na Secretaria.';
const assocInfo = u => u.assocId ? `Associado(a) · matrícula ${fmtMat(u.matricula)}` : '';
const activeLoans = () => S.emprestimos.filter(l => !l.dataDev);
const activeOf = uid => activeLoans().filter(l => l.userId === uid);
const loanOfEx = h => activeLoans().find(l => l.exId === h);
const firstName = () => (S.session.nome || S.session.email).split(' ')[0];
const protocolo = id => S.protocolos.find(p => p.id === id);
// versão 2.6: um protocolo de retirada pode ter vários livros (loanIds)
const protLoans = pr => (Array.isArray(pr.loanIds) && pr.loanIds.length ? pr.loanIds : [pr.loanId]);
const protsOf = l => S.protocolos.filter(p => protLoans(p).includes(l.id) && p.status !== 'cancelado').sort((a, b) => a.geradoEm.localeCompare(b.geradoEm));
const protRet = l => S.protocolos.find(p => protLoans(p).includes(l.id) && p.tipo === 'retirada' && p.status !== 'cancelado');
const protRenov = l => S.protocolos.find(p => p.loanId === l.id && p.tipo === 'renovacao' && p.status === 'pendente');
const ocsPendUser = uid => S.ocorrencias.filter(o => o.userId === uid && o.status === 'pendente');
const diasDesde = ts => ts ? diffDays(ts.slice(0, 10), TODAY()) : 0;

function loanSt(l) {
  if (l.dataDev) {
    const late = diffDays(l.dataPrev, l.dataDev);
    if (l.encerramento === 'extravio') return { code: 'devolvido', label: 'Extraviado', cls: 'bad', note: `registrado em ${fmtD(l.dataDev)}` };
    return { code: 'devolvido', label: l.encerramento === 'avaria' ? 'Devolvido com avaria' : 'Devolvido', cls: l.encerramento === 'avaria' ? 'warn' : 'mute', note: `em ${fmtD(l.dataDev)}${late > 0 ? ` · ${plural(late, 'dia', 'dias')} de atraso` : ''}` };
  }
  if (l.pendente) {
    const pr = protRet(l), dd = pr ? diasDesde(pr.geradoEm) : 0;
    return { code: 'pendente', label: 'Aguardando protocolo', cls: dd >= 1 ? 'bad' : 'warn', note: dd >= 1 ? `gerado há ${plural(dd, 'dia', 'dias')}` : 'gerado hoje', antigo: dd >= 1 };
  }
  const d = diffDays(TODAY(), l.dataPrev);
  if (d < 0) return { code: 'atrasado', label: 'Atrasado', cls: 'bad', dias: -d, note: `${plural(-d, 'dia', 'dias')} de atraso` };
  if (d <= S.config.antecedencia) return { code: 'breve', label: 'Vence em breve', cls: 'warn', dias: d, note: d === 0 ? 'vence hoje' : `vence em ${plural(d, 'dia', 'dias')}` };
  return { code: 'emdia', label: 'Em dia', cls: 'info', dias: d, note: `faltam ${d} dias` };
}
const EX_CLS = { 'Separado': 'warn', 'Disponível': 'ok', 'Emprestado': 'info', 'Reservado': 'warn', 'Em manutenção': 'warn', 'Baixado': 'mute' };
const US_CLS = { 'Ativo': 'ok', 'Bloqueado': 'bad', 'Inativo': 'mute' };
// versão 2.5: cadastro pelo portal (aguardando aprovação) e menor de 18 anos com responsável legal
const PARENTESCOS = ['Mãe', 'Pai', 'Avó', 'Avô', 'Tia', 'Tio', 'Irmã', 'Irmão', 'Tutor(a) legal', 'Outro'];
const idadeDe = n => { if (!/^\d{4}-\d{2}-\d{2}$/.test(n || '')) return null; const [y, m, d] = n.split('-').map(Number), [Y, M, D] = TODAY().split('-').map(Number); return Y - y - (M < m || (M === m && D < d) ? 1 : 0); };
const menorResp = u => !!(u && u.respNome && idadeDe(u.nascimento) !== null && idadeDe(u.nascimento) < 18);
const cadPend = () => (S.usuarios || []).filter(u => u.aprovacao === 'pendente');
const opNome = e => { const o = (S.operadores || []).find(x => x.email === e); return o ? o.nome : e || '—'; };
const usPill = u => u.aprovacao === 'pendente' ? pill('Aguardando aprovação', 'warn') : pill(u.status, US_CLS[u.status]);
const OC_CLS = { pendente: 'bad', quitada: 'ok', cancelada: 'mute' };
const OC_LBL = { pendente: 'Pendente', quitada: 'Quitada', cancelada: 'Cancelada' };
const pill = (txt, cls) => `<span class="pill ${cls}">${esc(txt)}</span>`;

function kpis() {
  const ex = S.exemplares.filter(e => e.status !== 'Baixado');
  const act = activeLoans().map(loanSt);
  const renovPend = S.protocolos.filter(p => p.tipo === 'renovacao' && p.status === 'pendente');
  return {
    titulos: S.obras.length, exemplares: ex.length,
    disp: ex.filter(e => e.status === 'Disponível').length,
    emp: ex.filter(e => e.status === 'Emprestado').length,
    manut: ex.filter(e => e.status === 'Em manutenção').length,
    usuarios: S.usuarios.filter(u => u.status === 'Ativo').length,
    breve: act.filter(s => s.code === 'breve').length,
    atrasados: act.filter(s => s.code === 'atrasado').length,
    pend: act.filter(s => s.code === 'pendente').length + renovPend.length,
    pendAntigos: act.filter(s => s.antigo).length + renovPend.filter(p => diasDesde(p.geradoEm) >= 1).length,
    ocPend: S.ocorrencias.filter(o => o.status === 'pendente').length,
  };
}

function userBlocks(u) {
  const r = []; const cfg = S.config;
  if (!u) return ['CPF não encontrado no cadastro de usuários autorizados'];
  if (u.status !== 'Ativo') r.push(`Cadastro ${u.status.toLowerCase()}${u.obs ? ` (${u.obs})` : ''}`);
  if (u.bloqueioAssoc) r.push(u.bloqueioAssoc.replace(/\.$/, '') + '. Regularize na Secretaria');
  if (u.aprovacao === 'pendente') r.push('Cadastro de menor feito pelo portal aguardando aprovação. Confira os dados e aprove no cadastro do usuário');
  const act = activeOf(u.id);
  if (act.length >= cfg.maxExemplares) r.push(`Já está com ${act.length} de ${cfg.maxExemplares} exemplares permitidos`);
  if (cfg.bloqueiaAtraso && act.some(l => loanSt(l).code === 'atrasado')) r.push('Tem empréstimo em atraso. Precisa devolver antes de retirar outro livro');
  const oc = ocsPendUser(u.id);
  if (oc.length) r.push(`Tem ${plural(oc.length, 'ocorrência pendente', 'ocorrências pendentes')} de avaria ou extravio. Precisa regularizar antes de retirar outro livro`);
  return r;
}
function exBlocks(ex, u) {
  const r = [];
  if (!ex) return ['Código não encontrado no catálogo'];
  if (ex.status !== 'Disponível') {
    const l = loanOfEx(ex.id);
    r.push(ex.status === 'Emprestado' && l ? `Exemplar emprestado para ${user(l.userId).nome} até ${fmtD(l.dataPrev)}` : ex.status === 'Reservado' && l ? `Exemplar reservado: aguardando o protocolo assinado de ${user(l.userId).nome}` : `Exemplar ${ex.status.toLowerCase()}`);
  }
  if (u && S.config.impedeMesmaObra && activeOf(u.id).some(l => exem(l.exId).obraId === ex.obraId)) r.push('O usuário já está com outro exemplar desta obra');
  return r;
}
function renewBlocks(l) {
  const r = []; const u = user(l.userId);
  if (l.dataDev) r.push('Empréstimo já encerrado');
  if (l.pendente) r.push('O empréstimo ainda aguarda o protocolo de retirada');
  // versão 2.6: com atraso, a renovação segue a configuração (não permitir, só admin ou qualquer operador) e pode passar do limite
  const atraso = !l.dataDev && loanSt(l).code === 'atrasado', quem = S.config.renovaAtraso || 'admin';
  if (atraso) { if (quem === 'nao') r.push('Empréstimo em atraso não pode ser renovado (veja em Configurações). Registre a devolução'); else if (quem === 'admin' && !isAdmin()) r.push('Empréstimo em atraso: só o administrador pode renovar'); }
  else if (l.renovacoes >= S.config.renovacoes) r.push(`Limite de ${plural(S.config.renovacoes, 'renovação', 'renovações')} atingido`);
  if (u.status !== 'Ativo') r.push(`Usuário ${u.status.toLowerCase()}`);
  if (u.bloqueioAssoc) r.push(u.bloqueioAssoc.replace(/\.$/, ''));
  if (ocsPendUser(u.id).length) r.push('O usuário tem ocorrência pendente');
  if (protRenov(l)) r.push('Já existe um protocolo de renovação aguardando assinatura');
  return r;
}

/* ============ Navegação ============ */
const NAV = [
  { sec: 'Operação' },
  { id: 'inicio', label: 'Início', ic: 'home' },
  { id: 'emprestar', label: 'Novo empréstimo', ic: 'swap' },
  { id: 'emprestados', label: 'Livros emprestados', ic: 'list', badge: () => kpis().atrasados },
  { id: 'pedidos', label: 'Pedidos do portal', ic: 'bell', badge: () => solPend().length },
  { id: 'ocorrencias', label: 'Ocorrências', ic: 'alert', badge: () => kpis().ocPend },
  { sec: 'Cadastros' },
  { id: 'catalogo', label: 'Catálogo', ic: 'book' },
  { id: 'usuarios', label: 'Usuários autorizados', ic: 'users', badge: () => cadPend().length },
  { id: 'etiquetas', label: 'Etiquetas', ic: 'tag' },
  { id: 'cantigas', label: 'Cantigas', ic: 'music' },
  { id: 'virtual', label: 'Biblioteca Virtual', ic: 'tablet' },
  { sec: 'Rotinas' },
  { id: 'alertas', label: 'Alertas por e-mail', ic: 'bell' },
  { id: 'auditoria', label: 'Auditoria do acervo', ic: 'clip', badge: () => audAtual() ? '•' : 0 },
  { sec: 'Administração', admin: true },
  { id: 'configuracoes', label: 'Configurações', ic: 'gear', admin: true },
  { id: 'operadores', label: 'Operadores', ic: 'shield', admin: true },
  { id: 'atividades', label: 'Registro de atividades', ic: 'clock', admin: true },
  { id: 'acessos', label: 'Acessos do Portal', ic: 'chart', admin: true, badge: () => (ACS.resumo && ACS.resumo.problemas) || 0 },
];
const PARENT = { receber: 'emprestados', obra: 'catalogo', obraForm: 'catalogo', obraSalva: 'catalogo', usuario: 'usuarios', usuarioForm: 'usuarios', emprestimoOk: 'emprestar', protocolo: 'emprestados', auditoriaRel: 'auditoria' };
let VIEW = 'inicio', P = {};
// versão 1.13: estado da tela Acessos do Portal
const ACS = { per: '30', de: '', ate: '', aba: 'livrosDig', dados: null, resumo: null, resumoEm: 0, resumoPedido: 0, leitor: {} };

function go(v, params = {}) {
  VIEW = v; P = params; UI.menu = false;
  if (v === 'emprestar' && !params.keep) {
    const T = TODAY();
    UI.draft = { cpf: '', userId: null, userChecked: false, cod: '', itens: [], exMsg: '', dataEmp: T, dataPrev: addDays(T, S.config.prazo), err: '' };
    if (params.cpf) { UI.draft.cpf = fmtCPF(params.cpf); findLoanUser(); }
    if (params.userId && user(params.userId)) { UI.draft.userId = params.userId; UI.draft.userChecked = true; UI.draft.cpf = user(params.userId).nome; }
    if (params.cod) { const r = loanAdd(params.cod); if (!r.ok) UI.draft.exMsg = r.msg; }
  }
  if (v === 'etiquetas' && (!UI.lbl || params.sel)) {
    UI.lbl = { sel: new Set(params.sel ? String(params.sel).split(',') : []), filtro: params.sel ? 'todas' : 'pendentes', obraId: '', preset: 'a4-3x10', cols: 3, rows: 10, start: 1, mt: 13, ml: 7, gx: 2.5, gy: 0 };
  }
  render();
  window.scrollTo(0, 0);
}

/* ============ Render ============ */
function render() {
  const app = $('#app');
  if (!configurado()) { app.innerHTML = vSetup(); return; }
  if (!S) { app.innerHTML = UI.login === 'denied' ? vDenied() : vLogin(); if (UI.login === 'start') renderGoogleButton(); return; }
  let v = VIEWS[VIEW];
  if (!v || (v.admin && !isAdmin())) { VIEW = 'inicio'; v = VIEWS.inicio; }
  app.innerHTML = shell(v.render());
  if (v.after) v.after();
}

function shell(content) {
  const cur = PARENT[VIEW] || VIEW;
  const nav = NAV.filter(n => !n.admin || isAdmin()).map(n => n.sec ? `<div class="nav-sec">${n.sec}</div>` :
    `<button data-act="go" data-v="${n.id}" ${cur === n.id ? 'aria-current="page"' : ''}>${ic(n.ic)}<span>${n.label}</span>${n.badge && n.badge() ? `<span class="count">${n.badge()}</span>` : ''}</button>`).join('');
  const k = kpis();
  const bn = (id, label, icn, badge = 0, cls = '') => `<button class="${cls}" data-act="go" data-v="${id}" ${cur === id && !UI.menu ? 'aria-current="page"' : ''}><span class="bn-ic">${ic(icn)}${badge ? `<span class="dot">${cnt(badge)}</span>` : ''}</span><span class="bn-lb">${label}</span></button>`;
  return `
  <div class="shell">
    <aside class="side">
      <div class="side-brand"><div class="logo-sm"><img src="${LOGO}" alt=""></div><div><b>Luzes de Aruanda</b><span>Biblioteca da associação</span></div></div>
      <nav class="nav" aria-label="Menu principal">${nav}<div class="nav-sec">Leitores</div><button data-act="portal" title="Abre o portal do leitor numa nova aba">${ic('portal')}<span>Portal do leitor</span></button></nav>
      <div class="side-user"><div><b>${esc(S.session.nome)}</b> <span class="role">${S.session.perfil}</span></div><div class="email">${esc(S.session.email)}</div><button data-act="tema" title="Trocar entre automático, claro e escuro">Tema: ${TEMA.nomes[TEMA.get()]}</button><button data-act="logout">Sair</button></div>
    </aside>
    <div class="main">
      <header class="topbar"><div class="logo-sm"><img src="${LOGO}" alt=""></div><b>Biblioteca Luzes de Aruanda</b><span class="role">${S.session.perfil}</span></header>
      <main class="page">${content}</main>
    </div>
  </div>
  <nav class="bottom-nav" aria-label="Navegação">
    ${bn('inicio', 'Início', 'home')}
    ${bn('catalogo', 'Catálogo', 'book')}
    ${bn('emprestar', 'Emprestar', 'swap', 0, 'main-act')}
    ${bn('emprestados', 'Emprestados', 'list', k.atrasados)}
    <button data-act="menu" ${UI.menu || MAIS_VIEWS.includes(cur) ? 'aria-current="page"' : ''} aria-haspopup="dialog" aria-expanded="${!!UI.menu}"><span class="bn-ic">${ic('more')}${k.ocPend + solPend().length + cadPend().length ? `<span class="dot">${cnt(k.ocPend + solPend().length + cadPend().length)}</span>` : ''}</span><span class="bn-lb">Mais</span></button>
  </nav>
  ${UI.menu ? maisMenu(k, cur) : ''}`;
}
// versão 2.3: menu "Mais" do celular em folha com seções e blocos
I.x = '<path d="M6 6l12 12M18 6L6 18"/>';
const MAIS_VIEWS = ['pedidos', 'ocorrencias', 'estantes', 'etiquetas', 'auditoria', 'virtual', 'cantigas', 'usuarios', 'alertas', 'configuracoes', 'operadores', 'atividades', 'acessos'];
const cnt = n => n > 9 ? '9+' : String(n);
function maisMenu(k, cur) {
  const tile = (v, label, icn, badge) => `<button class="mm-tile" data-act="go" data-v="${v}" ${cur === v ? 'aria-current="page"' : ''}><span class="mm-ic">${ic(icn)}${badge ? `<span class="dot">${cnt(badge)}</span>` : ''}</span><span class="mm-lb">${label}</span></button>`;
  const sec = (titulo, tiles) => `<section class="mm-sec"><h3>${titulo}</h3><div class="mm-grid">${tiles.join('')}</div></section>`;
  const t = TEMA.get();
  return `<div class="overlay mm-overlay" data-act="menuClose"></div>
  <div class="sheet-menu mm" role="dialog" aria-modal="true" aria-label="Mais opções">
    <div class="mm-alca" aria-hidden="true"></div>
    <header class="mm-head"><div class="mm-av" aria-hidden="true">${esc((S.session.nome || S.session.email || '?').trim().charAt(0).toUpperCase())}</div><div class="mm-who"><b>${esc(S.session.nome || S.session.email)}</b><span>${esc(S.session.perfil)} · ${esc(S.session.email)}</span></div><button class="icon-btn mm-x" data-act="menuClose" aria-label="Fechar">${ic('x')}</button></header>
    <div class="mm-corpo">
      ${sec('Atendimento', [tile('pedidos', 'Pedidos do portal', 'bell', solPend().length), tile('ocorrencias', 'Ocorrências', 'alert', k.ocPend), tile('usuarios', 'Usuários', 'users', cadPend().length)])}
      ${sec('Acervo', [tile('estantes', 'Estantes', 'shelf'), tile('etiquetas', 'Etiquetas', 'tag'), tile('auditoria', 'Auditoria', 'clip', audAtual() ? '•' : 0), tile('virtual', 'Biblioteca Virtual', 'tablet'), tile('cantigas', 'Cantigas', 'music'), tile('alertas', 'Alertas por e-mail', 'mail')])}
      ${isAdmin() ? sec('Administração', [tile('configuracoes', 'Configurações', 'gear'), tile('operadores', 'Operadores', 'shield'), tile('atividades', 'Atividades', 'clock'), tile('acessos', 'Acessos do Portal', 'chart', ACS.resumo && ACS.resumo.problemas)]) : ''}
      <section class="mm-sec"><h3>Tema</h3><div class="seg mm-tema" role="group" aria-label="Tema">${['auto', 'claro', 'escuro'].map(o => `<button data-act="temaSet" data-t="${o}" aria-pressed="${t === o}">${TEMA.nomes[o]}</button>`).join('')}</div></section>
    </div>
    <footer class="mm-pe"><button class="btn" data-act="portal">${ic('portal')} Portal do leitor</button><button class="btn mm-sair" data-act="logout">${ic('logout')} Sair</button></footer>
  </div>`;
}

/* Tabela de empréstimos reutilizável */
function loanRows(list, opt = {}) {
  if (!list.length) return `<div class="table-wrap"><div class="empty">${opt.empty || 'Nenhum empréstimo encontrado.'}</div></div>`;
  const rows = list.map(l => {
    const u = user(l.userId), ex = exem(l.exId), o = obra(ex.obraId), st = loanSt(l), pr = protRet(l), rv = protRenov(l);
    const act = opt.actions ? `<td class="actions">
        ${l.pendente ? `<button class="btn sm primary" data-act="go" data-v="protocolo" data-id="${pr ? pr.id : ''}">${ic('copy')} Anexar protocolo</button>`
        : !l.dataDev ? `<button class="btn sm primary" data-act="devolver" data-id="${l.id}">${ic('ret')} Devolver</button>${rv ? `<button class="btn sm" data-act="go" data-v="protocolo" data-id="${rv.id}">Protocolo de renovação</button>` : `<button class="btn sm" data-act="renovar" data-id="${l.id}">Renovar</button>`}` : ''}
        ${!l.dataDev && !l.pendente && ['atrasado', 'breve'].includes(st.code) ? waBtn(u, waMsg(st.code === 'atrasado' ? 'atraso' : 'lembrete', u, o.titulo, l.dataPrev, st.dias), st.code === 'atrasado' ? 'Cobrar' : 'Lembrar') : ''}
        <button class="btn sm ghost" data-act="detalhe" data-id="${l.id}">Detalhes</button></td>` : '';
    return `<tr>
      <td class="lead" data-label="Usuário"><div class="t">${esc(u.nome)}</div>${opt.compact ? '' : `<div class="s mono">${showCPF(u.cpf)}</div>`}</td>
      <td class="lead" data-label="Livro"><div class="${opt.compact ? 's' : 't'}">${esc(o.titulo)}</div>${opt.compact ? '' : `<div class="s mono">${ex.codigo}</div>`}</td>
      ${opt.compact ? '' : `<td data-label="Retirada" class="num">${fmtD(l.dataEmp)}</td>`}
      <td data-label="Vencimento" class="num"><div>${fmtD(l.dataPrev)}${l.renovacoes ? `<div class="s">renovado</div>` : ''}</div></td>
      <td data-label="Situação"><div>${pill(st.label, st.cls)}<div class="s">${st.note}</div>${rv ? `<div class="s" style="color:var(--warn)">renovação aguardando protocolo</div>` : ''}</div></td>
      ${act}
    </tr>`;
  }).join('');
  return `<div class="table-wrap cards"><table><thead><tr><th>Usuário</th><th>Livro</th>${opt.compact ? '' : '<th>Retirada</th>'}<th>Vencimento</th><th>Situação</th>${opt.actions ? '<th><span class="sr">Ações</span></th>' : ''}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

/* ============ Telas de acesso ============ */
// versão 2.0: entrada no mesmo desenho do Portal do Leitor (apresentação à esquerda, acesso à direita)
const loginCard = (body, titulo = 'Entrar no sistema', sub = 'Acervo, empréstimos e devoluções da biblioteca.') => `<div class="lx-entrada">
  <section class="lx-ent-arte" aria-hidden="true"><div class="lx-luz"></div><div class="lx-ent-arte-in"><p class="lx-eyebrow claro">Biblioteca Luzes de Aruanda</p>
    <p class="lx-ent-frase">Conhecimento também é <em>caminho de luz.</em></p><p class="lx-ent-sub">O sistema da equipe da biblioteca: acervo, empréstimos, pedidos do portal e muito mais.</p>
    <ul class="lx-ent-trio"><li>${ic('swap')}<span><b>Empréstimos e devoluções</b>Com protocolo assinado</span></li><li>${ic('book')}<span><b>Catálogo e etiquetas</b>Do acervo físico</span></li><li>${ic('bell')}<span><b>Pedidos do portal</b>Separe e confirme</span></li></ul></div></section>
  <section class="lx-ent-painel"><div class="lx-ent-card">
    <div class="lx-ent-marca"><img src="${LOGO}" alt="Logo da Associação Centro de Umbanda Luzes de Aruanda"><div><span class="lx-eyebrow">Biblioteca</span><b>Associação Centro de Umbanda Luzes de Aruanda</b></div></div>
    <div class="lx-ent-tit"><h1>${titulo}</h1>${sub ? `<p>${sub}</p>` : ''}</div>
    ${body}
    <p class="lx-ent-rodape"><a href="privacidade.html" target="_blank" rel="noopener">Política de privacidade</a></p>
  </div></section></div>`;
function vLogin() {
  if (UI.login === 'loading') return loginCard(`<div class="spinner" role="status" aria-label="Carregando"></div><p class="muted">Validando acesso e carregando o acervo…</p>`);
  if (UI.login === 'error') return loginCard(`<div class="note bad" style="text-align:left"><b>Não foi possível carregar o sistema</b><span>${esc(UI.errMsg)}</span></div><button class="btn primary" data-act="retryBoot">Tentar de novo</button><button class="btn ghost" data-act="loginReset">Entrar com outra conta</button>`);
  // versão 1.6.5: primeiro escolhe Leitor ou Operador (a escolha de operador fica lembrada neste aparelho)
  if (UI.operador === undefined) { let a = ''; try { a = localStorage.getItem('bibAcesso'); } catch (e) { } UI.operador = a === 'operador' || !!UI.loginMsg; }
  if (!UI.operador) return loginCard(`
      <div class="acesso-opcoes">
        <a class="acesso" href="leitor.html">${ic('book')}<span><b>Leitor</b><span>Consultar o acervo, pedir livros e ver as cantigas. Entra com CPF e senha.</span></span></a>
        <button class="acesso" data-act="acessoOperador">${ic('shield')}<span><b>Operador</b><span>Empréstimos, cadastros e gestão da biblioteca. Entra com a conta Google.</span></span></button>
      </div>`, 'Como você quer entrar?', 'Leitores entram com CPF e senha; a equipe da biblioteca entra com a conta Google.');
  return loginCard(`${UI.loginMsg ? `<div class="note warn" style="text-align:left"><span>${esc(UI.loginMsg)}</span></div>` : ''}<div id="g-btn" class="g-btn" aria-label="Entrar com Google"></div>
      <p class="small muted">O acesso é liberado apenas para operadores cadastrados pela administração da biblioteca. O app nunca pede sua senha do Google.</p>
      <button class="btn ghost" data-act="acessoVoltar" style="justify-self:start">← Sou leitor / voltar</button>`, 'Acesso do operador', '');
}
function vDenied() {
  return loginCard(`<div class="note bad" style="text-align:left"><b>Esta conta não tem acesso</b><span>${esc(UI.deniedMsg)}</span></div>
    <p class="muted small">Peça ao administrador da biblioteca para liberar este e-mail na lista de operadores. Nenhum dado da biblioteca foi carregado.</p>
    <button class="btn primary" data-act="loginReset">Entrar com outra conta</button>`, 'Acesso não liberado', '');
}
function vSetup() {
  return loginCard(`<div class="note warn" style="text-align:left"><b>Sistema ainda não configurado</b><span>Preencha <span class="mono">API_URL</span> e <span class="mono">CLIENT_ID</span> no arquivo <span class="mono">config.js</span>, conforme o guia de implantação.</span></div>`);
}

const VIEWS = {};

/* ---- Início (versão 2.6): busca, tarefas do dia, acervo e movimento ---- */
function inicioTarefas() {
  const T = [], item = (sev, ico, tit, sub, btn) => T.push({ sev, html: `<li class="td-i ${sev}"><span class="td-ic">${ic(ico)}</span><span class="td-t"><b>${tit}</b><span class="small muted">${sub}</span></span><span class="td-a">${btn}</span></li>` });
  const act = activeLoans().map(l => ({ l, st: loanSt(l) }));
  act.filter(x => x.st.code === 'atrasado').sort((a, b) => b.st.dias - a.st.dias).forEach(({ l, st }) => { const u = user(l.userId), o = obra(exem(l.exId).obraId); item('bad', 'clock', `${esc(u.nome)} · atrasado`, `${esc(o.titulo)} · ${st.note}`, `${waBtn(u, waMsg('atraso', u, o.titulo, l.dataPrev, st.dias), 'Cobrar')}<button class="btn sm" data-act="detalhe" data-id="${l.id}">Abrir</button>`); });
  const prVistos = new Set();
  act.filter(x => x.st.code === 'pendente').forEach(({ l, st }) => { const u = user(l.userId), pr = protRet(l); if (pr) { if (prVistos.has(pr.id)) return; prVistos.add(pr.id); } const n = pr ? protLoans(pr).length : 1; item(st.antigo ? 'bad' : 'warn', 'copy', `Protocolo de ${esc(u.nome)}`, `${n > 1 ? plural(n, 'livro', 'livros') : esc(obra(exem(l.exId).obraId).titulo)} · ${st.note}`, `<button class="btn sm primary" data-act="go" data-v="protocolo" data-id="${pr ? pr.id : ''}">Anexar</button>`); });
  S.protocolos.filter(p => p.tipo === 'renovacao' && p.status === 'pendente').forEach(p => item(diasDesde(p.geradoEm) >= 1 ? 'bad' : 'warn', 'copy', 'Protocolo de renovação', 'aguardando assinatura', `<button class="btn sm primary" data-act="go" data-v="protocolo" data-id="${p.id}">Anexar</button>`));
  const sp = solPend(); if (sp.length) { const v = sp.map(x => x.expiraEm).sort()[0].slice(0, 10); item('warn', 'bell', plural(sp.length, 'pedido do portal', 'pedidos do portal'), `o mais antigo vence ${v === TODAY() ? 'hoje' : v === addDays(TODAY(), 1) ? 'amanhã' : 'em ' + fmtD(v)}`, `<button class="btn sm primary" data-act="go" data-v="pedidos">Ver pedidos</button>`); }
  const oc = S.ocorrencias.filter(o => o.status === 'pendente').length; if (oc) item('bad', 'alert', plural(oc, 'ocorrência pendente', 'ocorrências pendentes'), 'avarias e extravios a regularizar', `<button class="btn sm" data-act="go" data-v="ocorrencias">Ver</button>`);
  const cp = cadPend(); if (cp.length) item('warn', 'user', plural(cp.length, 'cadastro de menor aguarda', 'cadastros de menores aguardam') + ' aprovação', cp.slice(0, 3).map(u => esc(u.nome)).join(', ') + (cp.length > 3 ? '…' : ''), `<button class="btn sm primary" data-act="cadPendVer">Ver</button>`);
  const au = audAtual(); if (au) { const s = audStats(au); item('info', 'check', 'Auditoria do acervo em andamento', `${s.ok + s.falta} conferidos · ${s.pend} pendentes`, `<button class="btn sm" data-act="go" data-v="auditoria">Continuar</button>`); }
  act.filter(x => x.st.code === 'breve').sort((a, b) => a.st.dias - b.st.dias).forEach(({ l, st }) => { const u = user(l.userId), o = obra(exem(l.exId).obraId); item('info', 'clock', `${esc(u.nome)} · ${st.note}`, esc(o.titulo), `${waBtn(u, waMsg('lembrete', u, o.titulo, l.dataPrev, st.dias), 'Lembrar')}<button class="btn sm ghost" data-act="detalhe" data-id="${l.id}">Abrir</button>`); });
  const ord = { bad: 0, warn: 1, info: 2 }, l = T.sort((a, b) => ord[a.sev] - ord[b.sev]), MAX = UI.inTodas ? 999 : 7;
  return `<section class="panel in-hoje"><div class="panel-head"><h2>Para fazer hoje</h2>${l.length ? `<span class="chip">${l.length}</span>` : ''}</div>
    ${l.length ? `<ul class="td-lista">${l.slice(0, MAX).map(x => x.html).join('')}</ul>${l.length > MAX ? `<button class="btn sm ghost" data-act="inTodas">Ver mais ${l.length - MAX}</button>` : UI.inTodas && l.length > 7 ? `<button class="btn sm ghost" data-act="inTodas">Ver menos</button>` : ''}` : `<div class="empty">${ic('check')} Tudo em dia. Nenhuma pendência agora.</div>`}</section>`;
}
function inicioAcervo() {
  const ex = S.exemplares.filter(e => e.status !== 'Baixado'), linhas = [];
  const lin = (tit, val, sub, btn, cls = '') => linhas.push(`<li class="ac-i ${cls}"><span class="ac-v">${val}</span><span class="td-t"><b>${tit}</b><span class="small muted">${sub}</span></span>${btn ? `<span class="td-a">${btn}</span>` : ''}</li>`);
  let barra = '';
  if (window.EST && EST.enderecos().length) {
    const ens = EST.enderecos(), n = ens.reduce((s, en) => s + EST.exNo(en.id).length, 0), c = ens.reduce((s, en) => s + EST.cap(en), 0), p = c ? Math.round(n * 100 / c) : 0;
    barra = `<div class="ac-ocup"><div class="inline" style="justify-content:space-between"><b>Ocupação das estantes</b><span class="num">${p}%</span></div><div class="ac-bar"><span style="width:${Math.min(p, 100)}%" class="${p > 90 ? 'bad' : p > 75 ? 'warn' : ''}"></span></div><span class="small muted">${n} de ${c} lugares em ${plural(EST.estantes().length, 'módulo', 'módulos')}</span></div>`;
    const sem = ex.filter(e => !e.enderecoId && !['Emprestado', 'Reservado'].includes(e.status)).length;
    if (sem) lin('Sem endereço na estante', sem, 'exemplares ainda não alocados', `<button class="btn sm" data-act="go" data-v="estantes">Alocar</button>`, 'warn');
  }
  if (window.WMS) { const inc = S.obras.filter(o => WMS.pendencias(o).length).length; if (inc) lin('Cadastro incompleto', inc, 'obras sem capa ou sem algum dado', `<button class="btn sm" data-act="inIncompletos">Ajustar</button>`, 'warn'); }
  const etq = ex.filter(e => !e.etiqueta).length; if (etq) lin('Etiquetas a imprimir', etq, 'exemplares com etiqueta pendente', `<button class="btn sm" data-act="go" data-v="etiquetas">Imprimir</button>`);
  const man = ex.filter(e => e.status === 'Em manutenção').length; if (man) lin('Em manutenção', man, 'fora da lista de disponíveis', `<button class="btn sm" data-act="go" data-v="catalogo">Catálogo</button>`);
  const dan = ex.filter(e => e.estado === 'Danificado' && e.status !== 'Em manutenção').length; if (dan) lin('Danificados', dan, 'registrados na auditoria, ainda em uso', '', 'bad');
  return `<section class="panel"><div class="panel-head"><h2>Acervo</h2></div>${barra}${linhas.length ? `<ul class="td-lista">${linhas.join('')}</ul>` : '<p class="small muted">Nada pendente no acervo.</p>'}</section>`;
}
function inicioMovimento() {
  const hoje = TODAY(), meses = [];
  for (let k = 11; k >= 0; k--) { const d = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1 - k, 1); meses.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); }
  const cont = Object.fromEntries(meses.map(m => [m, 0])), porObra = {};
  S.emprestimos.forEach(l => { const m = String(l.dataEmp).slice(0, 7); if (m in cont) { cont[m]++; const o = (exem(l.exId) || {}).obraId; if (o) porObra[o] = (porObra[o] || 0) + 1; } });
  const max = Math.max(1, ...Object.values(cont)), NM = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const mesAt = cont[meses[11]], mesAnt = cont[meses[10]], tot = Object.values(cont).reduce((a, b) => a + b, 0);
  const top = Object.entries(porObra).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return `<section class="panel"><div class="panel-head"><h2>Movimento</h2><span class="small muted">últimos 12 meses</span></div>
    <p class="small"><b>${mesAt}</b> empréstimos este mês${mesAnt || mesAt ? ` · ${mesAnt} no mês passado` : ''} · ${tot} no período</p>
    <div class="mv-graf" role="img" aria-label="Empréstimos por mês nos últimos 12 meses">${meses.map(m => `<div class="mv-col" title="${NM[+m.slice(5) - 1]}/${m.slice(2, 4)}: ${cont[m]}"><span class="mv-n">${cont[m] || ''}</span><span class="mv-b ${m === meses[11] ? 'at' : ''}" style="height:${Math.round(cont[m] * 100 / max)}%"></span><span class="mv-m">${NM[+m.slice(5) - 1]}</span></div>`).join('')}</div>
    ${top.length ? `<h3 class="small muted" style="margin:14px 0 6px">Mais emprestados</h3><ol class="mv-top">${top.map(([id, n]) => `<li><button class="linklike mv-link" data-act="go" data-v="obra" data-id="${id}">${esc((obra(id) || {}).titulo || '')}</button><span class="small muted">${plural(n, 'vez', 'vezes')}</span></li>`).join('')}</ol>` : ''}</section>`;
}
function inicioBuscaRes(q) {
  q = String(q || '').trim(); if (q.length < 2) return '';
  const nq = norm(q), d = digits(q), R = [];
  const pc = parseCodigo(q); if (pc) { const ex = exByNum(pc.num); if (ex) R.push(`<button class="bs-i" data-act="go" data-v="obra" data-id="${ex.obraId}"><span class="hash">${ex.codigo}</span><span>${esc((obra(ex.obraId) || {}).titulo || '')}<span class="small muted"> · ${esc(ex.status)} · ${esc(ex.local || '')}</span></span></button>`); }
  S.obras.filter(o => norm(`${o.titulo} ${o.autor}`).includes(nq) || (d.length >= 6 && digits(o.isbn).includes(d))).slice(0, 5).forEach(o => R.push(`<button class="bs-i" data-act="go" data-v="obra" data-id="${o.id}">${ic('book')}<span>${esc(o.titulo)}<span class="small muted"> · ${esc(o.autor || '')} · ${exSummary(o.id).txt}</span></span></button>`));
  S.usuarios.filter(u => norm(u.nome).includes(nq) || (d.length >= 4 && digits(u.cpf).includes(d))).slice(0, 5).forEach(u => R.push(`<div class="bs-row"><button class="bs-i" data-act="go" data-v="usuario" data-id="${u.id}">${ic('user')}<span>${esc(u.nome)}<span class="small muted"> · ${esc(u.status)}${activeOf(u.id).length ? ` · ${plural(activeOf(u.id).length, 'livro', 'livros')} com ele` : ''}</span></span></button>${u.status === 'Ativo' ? `<button class="btn sm" data-act="go" data-v="emprestar" data-user-id="${u.id}">${ic('swap')} Emprestar</button>` : ''}</div>`));
  return R.length ? R.join('') : `<p class="small muted bs-vazio">Nada encontrado para "${esc(q)}".</p>`;
}
VIEWS.inicio = {
  render() {
    const k = kpis();
    const recent = [...S.emprestimos].sort((a, b) => b.dataEmp.localeCompare(a.dataEmp)).slice(0, 5);
    const kpi = (label, val, note, cls = '', act = '') => act
      ? `<button class="kpi ${cls}" ${act}><span class="k-label">${label}</span><span class="k-val">${val}</span><span class="k-note">${note}</span></button>`
      : `<div class="kpi ${cls}"><span class="k-label">${label}</span><span class="k-val">${val}</span><span class="k-note">${note}</span></div>`;
    const fx = (label, val, note, act) => `<${act ? `button ${act}` : 'div'} class="fx-i"><span class="fx-v">${val}</span><span class="fx-l">${label}</span>${note ? `<span class="fx-n">${note}</span>` : ''}</${act ? 'button' : 'div'}>`;
    return `
    <div class="page-head in-head"><div><h1>Olá, ${esc(firstName())}</h1><p class="sub">Dados atualizados às ${UI.lastUpdate}.</p></div>
      <button class="btn sm" data-act="refresh">${ic('refresh')} Atualizar</button></div>
    <div class="in-busca"><form data-form="inBusca" class="search big" role="search"><span class="sr">Buscar</span>${ic('search')}<input id="in-q" data-in="inBusca" value="${esc(UI.inQ || '')}" placeholder="Buscar livro, autor, ISBN, usuário, CPF ou código (ex.: 23)" autocomplete="off" aria-controls="in-res">${window.WMS ? `<button type="button" class="btn sm" data-act="inLer" aria-label="Ler código com a câmera">${ic('scan')}</button>` : ''}</form>
      <div id="in-res" class="bs-res" role="listbox">${inicioBuscaRes(UI.inQ)}</div></div>
    <div class="quick">
      <button class="btn primary" data-act="go" data-v="emprestar">${ic('swap')} Novo empréstimo</button>
      <button class="btn" data-act="go" data-v="receber">${ic('ret')} Receber livros</button>
      <button class="btn" data-act="go" data-v="obraForm">${ic('book')} Cadastrar livro</button>
      <button class="btn" data-act="go" data-v="usuarioForm">${ic('user')} Cadastrar usuário</button>
    </div>
    <div class="fx">
      ${fx('títulos', k.titulos, `${k.exemplares} exemplares`, 'data-act="go" data-v="catalogo"')}
      ${fx('disponíveis', k.disp, k.manut ? `${k.manut} em manutenção` : '')}
      ${fx('emprestados', k.emp, k.atrasados ? `<b class="bad">${k.atrasados} atrasados</b>` : 'nenhum atrasado', 'data-act="go" data-v="emprestados" data-f="ativos"')}
      ${fx('usuários ativos', k.usuarios, '', 'data-act="go" data-v="usuarios"')}
    </div>
    <div class="in-grid">
      <div class="in-col">${inicioTarefas()}
        <section class="panel"><div class="panel-head"><h2>Empréstimos recentes</h2><button class="btn sm ghost" data-act="go" data-v="emprestados" data-f="todos">Histórico</button></div>
          ${recent.length ? `<ul class="td-lista">${recent.map(l => { const u = user(l.userId), o = obra(exem(l.exId).obraId), st = loanSt(l); return `<li class="td-i"><span class="td-t"><b>${esc(u.nome)}</b><span class="small muted">${esc(o.titulo)} · ${fmtD(l.dataEmp)}</span></span><span class="td-a">${pill(st.label, st.cls)}</span></li>`; }).join('')}</ul>` : '<div class="empty">Nenhum empréstimo ainda.</div>'}</section></div>
      <div class="in-col">${inicioAcervo()}${inicioMovimento()}</div>
    </div>
    ${(S.digitais || []).length ? (() => { // versão 1.10.1: resumo da Biblioteca Virtual no Início
      const pend = S.digitais.filter(d => d.ativo && d.autorizacao === 'pendente').length, ativos = S.digitais.filter(d => d.ativo).length - pend, lt = Object.values(S.leiturasDig || {}).reduce((a, b) => a + b, 0), ult = [...S.digitais].sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm))).slice(0, 5);
      return `<section class="panel" style="margin-top:16px"><div class="panel-head"><h2>Biblioteca Virtual</h2><button class="btn sm ghost" data-act="go" data-v="virtual">Ver todos</button></div>
        <div class="kpis">${kpi('Livros no portal', ativos, pend ? `${pend} aguardando autorização` : 'todos liberados', pend ? 'warn' : '')}${kpi('Leituras no mês', S.leiturasDigMes || 0, 'livros abertos no portal')}${kpi('Leituras no total', lt, 'desde o início')}</div>
        <h3 class="small muted" style="margin:14px 0 6px">Últimos cadastrados</h3><div class="dig-ult">${ult.map(d => `<button class="dig-ult-i" data-act="digEditar" data-id="${d.id}"><span class="dig-capa">${d.capa ? `<img src="${esc(d.capa)}" alt="">` : ic('tablet')}</span><span><b>${esc(d.titulo)}</b><span class="small muted">${esc(d.autor || 'Autor não informado')} · ${d.ativo ? '' : 'desativado · '}${plural((S.leiturasDig || {})[d.id] || 0, 'leitura', 'leituras')}</span></span></button>`).join('')}</div></section>`; })() : ''}
    ${isAdmin() ? acsResumoHTML() : ''}`;
  },
  after() { if (UI.inFoco) { UI.inFoco = false; const i = $('#in-q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } }
};
/* ---- Catálogo ---- */
function exSummary(oid) {
  const ex = S.exemplares.filter(e => e.obraId === oid && e.status !== 'Baixado');
  const c = s => ex.filter(e => e.status === s).length;
  const parts = [];
  if (c('Disponível')) parts.push(`${c('Disponível')} ${c('Disponível') > 1 ? 'disponíveis' : 'disponível'}`);
  if (c('Emprestado')) parts.push(`${c('Emprestado')} ${c('Emprestado') > 1 ? 'emprestados' : 'emprestado'}`);
  if (c('Em manutenção')) parts.push(`${c('Em manutenção')} em manutenção`);
  return { total: ex.length, txt: parts.join(' · ') || 'nenhum exemplar ativo', disp: c('Disponível') };
}
// versão 2.6.1: o mesmo filtro do catálogo (gênero e busca) vale para buscar e fotografar as capas que faltam
function catalogFiltro() {
  const q = P.q || '', nq = norm(q), hq = q.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^LIV/, '');
  return o => {
    if (P.cat && o.genero !== P.cat) return false;
    if (!nq) return true;
    if (norm(`${o.titulo} ${o.autor} ${o.editora} ${generoNome(o.genero)}`).includes(nq)) return true;
    if (digits(q).length >= 4 && digits(o.isbn).includes(digits(q))) return true;
    const pc = parseCodigo(q);
    if (hq && S.exemplares.some(e => e.obraId === o.id && ((pc && e.num === pc.num) || (hq.length >= 3 && codeCompact(e.codigo).includes(hq))))) return true;
    return false;
  };
}
function catalogResults() {
  const q = P.q || '';
  const list = S.obras.filter(catalogFiltro()).sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'));
  if (!list.length) return `<div class="table-wrap"><div class="empty">Nenhuma obra encontrada para "${esc(q)}". <button class="btn sm" data-act="go" data-v="obraForm">Cadastrar nova obra</button></div></div>`;
  // versão 2.4: lista em cartões compactos (capa, gênero, disponibilidade e endereço), carregada em partes
  const max = UI.catMax || 60, mostra = list.slice(0, max);
  return `<p class="small muted cat-tot">${plural(list.length, 'obra', 'obras')}${P.q || P.cat ? ' encontradas' : ''} · toque para ver os exemplares</p>
    <div class="cat-lista">${mostra.map(catCard).join('')}</div>
    ${list.length > max ? `<button class="btn cat-mais" data-act="catMais">Mostrar mais (${list.length - max})</button>` : ''}`;
}
function catCard(o) {
  const ex = S.exemplares.filter(e => e.obraId === o.id && e.status !== 'Baixado'), disp = ex.filter(e => e.status === 'Disponível').length;
  const cor = window.EST ? EST.corGen(o.genero) : 'var(--brand)';
  const ends = window.EST ? [...new Set(ex.map(e => e.enderecoId && EST.ender(e.enderecoId) ? EST.ender(e.enderecoId).codigo : ''))] : [];
  const endTxt = !ex.length ? '' : ends.length === 1 && ends[0] ? ends[0] : ends.filter(Boolean).length ? ends.filter(Boolean).join(', ') + (ends.includes('') ? ' + sem endereço' : '') : 'Sem endereço';
  const st = !ex.length ? ['Baixado', 'mute'] : disp === ex.length ? [ex.length > 1 ? `${disp} disponíveis` : 'Disponível', 'ok'] : disp ? [`${disp} de ${ex.length} disponíveis`, 'ok'] : [ex.some(e => e.status === 'Emprestado') ? (ex.length > 1 ? 'Todos emprestados' : 'Emprestado') : (ex[0].status), ex.some(e => e.status === 'Emprestado') ? 'info' : 'warn'];
  const capa = o.capa ? `<img src="${esc(o.capa)}" alt="" loading="lazy" decoding="async">` : `<span style="--c:${cor}">${esc((o.titulo || '?').trim().charAt(0).toUpperCase())}</span>`;
  return `<button class="cat-card" data-act="go" data-v="obra" data-id="${o.id}">
    <span class="cat-capa">${capa}</span>
    <span class="cat-info"><b class="cat-tit">${esc(o.titulo)}</b><span class="cat-sub">${esc(o.autor)} · ${esc(o.editora)} · ${o.ano || 's.d.'}</span>
      <span class="cat-tags"><span class="cat-gen" style="--c:${cor}"><i></i>${esc(generoNome(o.genero))}</span>${pill(st[0], st[1])}${endTxt ? `<span class="cat-end ${endTxt === 'Sem endereço' ? 'sem' : ''}">${ic('pin')}${esc(endTxt)}</span>` : ''}</span></span>
  </button>`;
}
VIEWS.catalogo = {
  render() {
    const cats = [...new Set(S.obras.map(o => o.genero))].sort((a, b) => generoNome(a).localeCompare(generoNome(b), 'pt-BR'));
    return `<div class="page-head"><div><h1>Catálogo</h1><p class="sub">${S.obras.length} títulos · ${kpis().exemplares} exemplares. Cada exemplar físico tem seu próprio código de etiqueta.</p></div>
      <div class="inline wrap cat-topo">${S.obras.some(o => !o.capa) ? `<button class="btn cat-acao" data-act="capasFaltam" aria-label="Buscar capas que faltam" title="Buscar capas que faltam">${ic('search')}<span>Buscar capas que faltam</span></button><button class="btn cat-acao" data-act="filaCapas" aria-label="Fotografar capas" title="Fotografar capas">${ic('camera')}<span>Fotografar capas</span></button>` : ''}<button class="btn primary" data-act="go" data-v="obraForm">${ic('plus')} Nova obra</button></div></div>
      <div class="toolbar cat-busca"><label class="search"><span class="sr">Buscar</span>${ic('search')}<input id="cat-q" data-in="catQ" value="${esc(P.q || '')}" placeholder="Título, autor, ISBN ou código da etiqueta" autocomplete="off"></label>
      ${podeEscanear() ? `<button type="button" class="btn cat-scan" data-act="scanCat" aria-label="Ler ISBN">${ic('scan')}<span>Ler ISBN</span></button>` : ''}
      <div class="field" style="flex:0 1 220px"><label class="sr" for="cat-cat">Gênero</label><select id="cat-cat" data-ch="catCat"><option value="">Todos os gêneros</option>${cats.map(c => `<option value="${esc(c)}" ${P.cat === c ? 'selected' : ''}>${esc(generoNome(c))} (${esc(c)})</option>`).join('')}</select></div></div>
      <div id="cat-res">${catalogResults()}</div>`;
  }
};

VIEWS.obra = {
  render() {
    const o = obra(P.id); if (!o) return `<p>Obra não encontrada.</p>`;
    const exs = S.exemplares.filter(e => e.obraId === o.id);
    const hist = S.emprestimos.filter(l => exem(l.exId).obraId === o.id).sort((a, b) => b.dataEmp.localeCompare(a.dataEmp));
    const s = exSummary(o.id);
    return `<div><button class="back" data-act="go" data-v="catalogo">${ic('back')} Catálogo</button>
      <div class="page-head"><div><h1>${esc(o.titulo)}</h1><p class="sub">${esc(o.autor)} · ${plural(s.total, 'exemplar ativo', 'exemplares ativos')} · ${s.txt}</p></div>
      <div class="toolbar"><button class="btn" data-act="go" data-v="obraForm" data-id="${o.id}">${ic('edit')} Editar obra</button><button class="btn primary" data-act="addEx" data-id="${o.id}">${ic('plus')} Adicionar exemplar</button></div></div></div>
      <section class="panel"><dl class="facts">
        <div><dt>ISBN</dt><dd class="mono">${o.isbn ? esc(o.isbn) : 'Sem ISBN'}</dd></div>
        <div><dt>Editora</dt><dd>${esc(o.editora)}</dd></div>
        <div><dt>Ano</dt><dd>${o.ano || 'Sem data (s.d.)'}</dd></div>
        <div><dt>Edição</dt><dd>${esc(o.edicao || '—')}</dd></div>
        <div><dt>Idioma</dt><dd>${esc(o.idioma || '—')}</dd></div>
        <div><dt>Gênero</dt><dd>${esc(generoNome(o.genero))} <span class="chip mono">${esc(o.genero)}</span></dd></div>
        <div><dt>ID da obra</dt><dd class="mono">${o.id}</dd></div>
        <div><dt>Cadastro</dt><dd>${fmtD(o.dataCadastro)}</dd></div>
        ${o.obs ? `<div style="grid-column:1/-1"><dt>Observações</dt><dd>${esc(o.obs)}</dd></div>` : ''}
      </dl></section>
      <section class="panel"><div class="panel-head"><h2>Exemplares</h2><div class="inline wrap">${exs.some(e => e.status !== 'Baixado') ? `<button class="btn sm" data-act="exLocal" data-obra="${o.id}">${ic('edit')} Mudar prateleira de todos</button>` : ''}<button class="btn sm" data-act="go" data-v="etiquetas" data-sel="${exs.filter(e => e.status !== 'Baixado').map(e => e.id).join(',')}">${ic('tag')} Etiquetas desta obra</button></div></div>
        <div class="table-wrap cards"><table><thead><tr><th>Código</th><th>Localização</th><th>Situação</th><th>Etiqueta</th><th><span class="sr">Ações</span></th></tr></thead><tbody>
        ${exs.map(e => {
          const l = loanOfEx(e.id);
          const acts = e.status === 'Disponível' ? `<button class="btn sm primary" data-act="go" data-v="emprestar" data-cod="${e.codigo}">Emprestar</button><button class="btn sm" data-act="exStatus" data-id="${e.id}" data-to="Em manutenção">Manutenção</button><button class="btn sm danger" data-act="exStatus" data-id="${e.id}" data-to="Baixado">Dar baixa</button>`
            : e.status === 'Emprestado' ? `<button class="btn sm" data-act="go" data-v="emprestados" data-f="ativos" data-q="${e.codigo}">Ver empréstimo</button>`
            : e.status === 'Reservado' && l ? `<button class="btn sm primary" data-act="go" data-v="protocolo" data-id="${(protRet(l) || {}).id}">Ver protocolo</button>`
            : e.status === 'Em manutenção' ? `<button class="btn sm" data-act="exStatus" data-id="${e.id}" data-to="Disponível">Disponibilizar</button><button class="btn sm danger" data-act="exStatus" data-id="${e.id}" data-to="Baixado">Dar baixa</button>`
            : (isAdmin() ? `<button class="btn sm" data-act="exStatus" data-id="${e.id}" data-to="Disponível">Reativar</button>` : '');
          return `<tr><td data-label="Código"><span class="hash">${e.codigo}<button class="icon-btn" data-act="copy" data-txt="${e.codigo}" aria-label="Copiar código">${ic('copy')}</button></span>${isAdmin() ? `<button class="icon-btn" data-act="exFix" data-id="${e.id}" aria-label="Corrigir sigla do código" title="Corrigir sigla">${ic('edit')}</button>` : ''}</td>
            <td data-label="Localização">${esc(e.local)}${e.enderecoId && window.EST && EST.ender(e.enderecoId) ? `<button class="icon-btn" data-act="go" data-v="estantes" data-hi="${e.enderecoId}" aria-label="Ver ${esc(e.local)} na estante" title="Ver na estante">${ic('pin')}</button>` : ''}${e.status !== 'Baixado' ? `<button class="icon-btn" data-act="exLocal" data-id="${e.id}" aria-label="Mudar a prateleira de ${e.codigo}" title="Mudar a prateleira">${ic('edit')}</button>` : ''}${window.WMS ? `<button class="icon-btn" data-act="wmsHist" data-id="${e.id}" aria-label="Histórico de endereços de ${e.codigo}" title="Histórico de endereços">${ic('clock')}</button>` : ''}</td>
            <td data-label="Situação">${pill(e.status, EX_CLS[e.status])}${l ? `<div class="s">com ${esc(user(l.userId).nome)} até ${fmtD(l.dataPrev)}</div>` : e.obs ? `<div class="s">${esc(e.obs)}</div>` : ''}${e.estado && e.status !== 'Baixado' ? `<div class="s">Estado: <b>${esc(e.estado)}</b>${e.estadoObs ? ` · ${esc(e.estadoObs)}` : ''}${window.WMS ? ` <button class="icon-btn" data-act="wmsAjustar" data-id="${e.id}" data-estado="1" aria-label="Atualizar estado" title="Atualizar estado">${ic('edit')}</button>` : ''}</div>` : e.status !== 'Baixado' && window.WMS ? `<div class="s"><button class="btn sm ghost" data-act="wmsAjustar" data-id="${e.id}" data-estado="1">Registrar estado</button></div>` : ''}</td>
            <td data-label="Etiqueta">${e.etiqueta ? 'Impressa' : '<span class="chip">Pendente</span>'}</td>
            <td class="actions">${acts}</td></tr>`;
        }).join('')}</tbody></table></div></section>
      ${esperaPainel(o)}
      <section class="panel"><h2>Histórico de empréstimos</h2>${loanRows(hist, { empty: 'Esta obra ainda não foi emprestada.' })}</section>`;
  }
};

VIEWS.obraForm = {
  render() {
    const o = P.id ? obra(P.id) : null, ed = !!o;
    const gens = [...S.generos].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    const v = (k, d = '') => esc(o ? (o[k] ?? d) : d);
    return `<div><button class="back" data-act="go" data-v="${ed ? 'obra' : 'catalogo'}" ${ed ? `data-id="${o.id}"` : ''}>${ic('back')} ${ed ? 'Voltar para a obra' : 'Catálogo'}</button>
      <div class="page-head"><div><h1>${ed ? 'Editar obra' : 'Nova obra'}</h1><p class="sub">${ed ? 'Os códigos dos exemplares não mudam quando os dados da obra são corrigidos.' : 'Cadastre a obra e informe quantos exemplares físicos existem. Cada um recebe um código de etiqueta: número do acervo + sigla do gênero.'}</p></div></div></div>
      <form class="panel form" data-form="obra" novalidate>
        <fieldset><legend>Identificação</legend>
          <div class="fields">
            <div class="field" id="fw-isbn"><label for="f-isbn">ISBN</label>
              <div class="inline"><input id="f-isbn" value="${o ? v('isbn') : esc(P.isbn || '')}" inputmode="numeric" placeholder="978-85-..." ${o && o.semIsbn ? 'disabled' : ''}><button type="button" class="btn" data-act="gbIsbn" ${o && o.semIsbn ? 'disabled' : ''}>${ic('search')} Buscar</button></div>
              ${podeEscanear() ? `<button type="button" class="btn scan-cta" data-act="scanIsbnForm" ${o && o.semIsbn ? 'disabled' : ''}>${ic('scan')} Ler código de barras</button>` : ''}
              <span class="hint">Preenche título, autor, editora e ano automaticamente.</span><span class="msg" id="m-isbn"></span>
              ${S.geminiOk ? `<label class="btn scan-cta" style="margin-top:6px">${ic('camera')} Ler foto da capa ou da ficha<input type="file" accept="image/*" multiple hidden data-ch="obFotoLer"></label><span class="hint">Para livro sem ISBN ou que a internet não conhece: fotografe a capa e/ou a ficha catalográfica (até 2 fotos). O Gemini lê e completa os campos vazios.</span>` : ''}</div>
            <div class="field" style="align-content:center"><label class="check"><input type="checkbox" id="f-semisbn" data-ch="semIsbn" ${o && o.semIsbn ? 'checked' : ''}> Livro sem ISBN</label>
              <span class="hint">Apostilas, materiais da casa e livros antigos.</span></div>
          </div>
          <details ${UI.gb.length ? 'open' : ''}><summary class="small" style="cursor:pointer;font-weight:600;color:var(--brand)">Buscar por título e autor na internet</summary>
            <div class="inline" style="margin-top:8px"><input id="f-gbq" class="" placeholder="Ex.: Conceição Evaristo" style="padding:9px 11px;border:1px solid var(--line);border-radius:8px;background:var(--surface);min-height:42px"><button type="button" class="btn" data-act="gbSearch">Buscar</button></div>
            <div id="gb-res" style="display:grid;gap:6px;margin-top:8px"></div></details>
          <div id="gb-note"></div>
        </fieldset>
        <fieldset><legend>Dados da obra</legend><div class="fields">
          <div class="field full"><label for="f-titulo">Título <span class="req">*</span></label><input id="f-titulo" value="${v('titulo')}"><span class="msg" id="m-titulo"></span></div>
          <div class="field"><label for="f-autor">Autor <span class="req">*</span></label><input id="f-autor" value="${v('autor')}"><span class="msg" id="m-autor"></span></div>
          <div class="field"><label for="f-genero">Gênero <span class="req">*</span></label>
            <div class="inline"><select id="f-genero" data-ch="obraGen"><option value="">Escolha o gênero…</option>${gens.map(g => `<option value="${g.sigla}" ${o && o.genero === g.sigla ? 'selected' : ''}>${esc(g.nome)} (${g.sigla})</option>`).join('')}</select>${isAdmin() ? `<button type="button" class="btn" data-act="genNew" aria-label="Novo gênero">${ic('plus')}</button>` : ''}</div>
            <span class="hint">${ed ? 'Exemplares já cadastrados mantêm o código atual. Novos exemplares usam a sigla do gênero escolhido.' : isAdmin() ? 'A sigla entra no código da etiqueta. Use + para criar um gênero.' : 'A sigla entra no código da etiqueta. Gênero faltando? Peça ao administrador.'}</span><span class="msg" id="m-genero"></span></div>
          <div class="field"><label for="f-editora">Editora <span class="req">*</span></label><input id="f-editora" value="${v('editora')}"><span class="msg" id="m-editora"></span></div>
          <div class="field"><label for="f-ano">Ano de publicação <span class="req">*</span></label><input id="f-ano" inputmode="numeric" maxlength="4" value="${o && !o.ano ? '' : v('ano')}" ${o && !o.ano ? 'disabled' : ''}><label class="check small"><input type="checkbox" id="f-semdata" data-ch="semData" ${o && !o.ano ? 'checked' : ''}> Sem data (s.d.)</label><span class="hint">Marque quando o livro não traz o ano de publicação.</span><span class="msg" id="m-ano"></span></div>
          <div class="field"><label for="f-edicao">Edição</label><input id="f-edicao" value="${v('edicao')}" placeholder="Ex.: 3ª edição"></div>
          <div class="field"><label for="f-idioma">Idioma</label><input id="f-idioma" value="${v('idioma', 'Português')}"></div>
          <div class="field full"><label for="f-obs">Observações</label><textarea id="f-obs">${v('obs')}</textarea></div>
          <div class="field full"><span class="lbl" style="font-weight:600">Capa</span>
            <div class="capa-linha"><span id="ob-capa-prev" class="dig-capa">${o && o.capa ? `<img src="${esc(o.capa)}" alt="">` : ic('book')}</span>
              <div class="inline wrap"><button type="button" class="btn sm" data-act="obCapaBuscar">${ic('search')} Buscar na internet</button><label class="btn sm">${ic('camera')} Tirar foto<input type="file" accept="image/*" capture="environment" hidden data-ch="obCapaFoto"></label><label class="btn sm">${ic('upload')} Escolher da galeria<input type="file" accept="image/*" hidden data-ch="obCapaFoto"></label><button type="button" class="btn sm ghost" data-act="obCapaTirar">Tirar a capa</button></div></div>
            <div id="ob-capas"></div><span class="hint">Aparece no portal do leitor. Sem capa escolhida, o portal tenta achar pelo ISBN.</span></div>
        </div></fieldset>
        ${ed ? '' : `<fieldset><legend>Exemplares físicos</legend><div class="fields">
          <div class="field"><label for="f-qtd">Quantidade de exemplares <span class="req">*</span></label><input id="f-qtd" type="number" min="1" max="50" value="1" data-in="obraQtd"><span class="hint">Cada exemplar recebe um código próprio.</span><span class="msg" id="m-qtd"></span></div>
          <div class="field"><label for="f-local">Localização física <span class="req">*</span></label><input id="f-local" list="dl-local" placeholder="Ex.: Estante A · Prateleira 2"><datalist id="dl-local">${[...new Set(S.exemplares.map(e => e.local))].sort().map(l => `<option value="${esc(l)}">`).join('')}</datalist><span class="msg" id="m-local"></span></div>
          <div class="field full" id="cod-preview">${codPreview()}</div>
        </div></fieldset>`}
        <div class="form-actions"><button type="button" class="btn" data-act="go" data-v="${ed ? 'obra' : 'catalogo'}" ${ed ? `data-id="${o.id}"` : ''}>Cancelar</button><button class="btn primary">${ed ? 'Salvar alterações' : 'Salvar e gerar códigos'}</button></div>
      </form>`;
  },
  after() { UI.gb = []; const o = P.id ? obra(P.id) : null; UI.obCapa = (o && o.capa) || ''; if (!P.id && P.isbn && $('#f-isbn')) ACT.gbIsbn(); if (!P.id) api('obra.seq', {}, { silent: true }).then(r => { S.seq = r.seq; const pv = $('#cod-preview'); if (pv) pv.innerHTML = codPreview(); }).catch(() => { }); }
};
function codPreview(sig, qtd) {
  sig = sig ?? ($('#f-genero') ? $('#f-genero').value : '');
  qtd = qtd ?? ($('#f-qtd') ? parseInt($('#f-qtd').value) || 1 : 1);
  if (!sig) return '<div class="note"><span>Escolha o gênero para ver os códigos que serão gerados.</span></div>';
  const a = (S.seq || 0) + 1, b = a + Math.max(1, qtd) - 1;
  return `<div class="note info"><span>${qtd > 1 ? 'Códigos previstos' : 'Código previsto'}: <b class="mono">LIV-${fmtNum(a)}-${sig}</b>${qtd > 1 ? ` a <b class="mono">LIV-${fmtNum(b)}-${sig}</b>` : ''}. <span class="small">O definitivo aparece ao salvar (outra pessoa pode estar catalogando ao mesmo tempo).</span></span></div>`;
}

VIEWS.obraSalva = {
  render() {
    const o = obra(P.id); const hs = String(P.ids || '').split(',').filter(Boolean).map(id => exem(id)).filter(Boolean);
    return `<div class="page-head"><div><h1>${P.added ? 'Exemplares adicionados' : 'Obra cadastrada'}</h1><p class="sub">${esc(o.titulo)} · ${esc(o.autor)}</p></div></div>
      <section class="panel"><div class="note ok"><b>${plural(hs.length, 'código gerado', 'códigos gerados')}</b><span>Imprima a etiqueta de cada exemplar. O código é permanente; no empréstimo basta digitar o número (ex.: ${hs.length ? hs[0].num : 1}).</span></div>
        <div class="hash-list">${hs.map((h, i) => `<div class="hash-row"><span><span class="small muted">Exemplar ${i + 1}</span><br><span class="hash">${h.codigo}</span></span><button class="btn sm" data-act="copy" data-txt="${h.codigo}">${ic('copy')} Copiar</button></div>`).join('')}</div>
        <div class="form-actions"><button class="btn" data-act="go" data-v="obraForm">Cadastrar outro livro</button><button class="btn" data-act="go" data-v="obra" data-id="${o.id}">Ver obra</button><button class="btn primary" data-act="go" data-v="etiquetas" data-sel="${hs.map(h => h.id).join(',')}">${ic('tag')} Gerar etiquetas</button></div>
      </section>`;
  }
};

/* ---- Usuários ---- */
function userResults() {
  const q = P.q || '', nq = norm(q), dq = digits(q), stf = P.st || 'Todos';
  const list = S.usuarios.filter(u => (stf === 'Todos' || (stf === 'Aguardando' ? u.aprovacao === 'pendente' : u.status === stf)) && (!q || norm(u.nome + ' ' + u.email).includes(nq) || (dq.length >= 3 && u.cpf.includes(dq)) || (u.assocId && dq && dq.length <= 6 && +dq === u.matricula)))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  if (!list.length) return `<div class="table-wrap"><div class="empty">Nenhum usuário encontrado. ${dq.length === 11 ? `<button class="btn sm" data-act="go" data-v="usuarioForm" data-cpf="${dq}">Cadastrar este CPF</button>` : ''}</div></div>`;
  return `<div class="table-wrap cards"><table><thead><tr><th>Nome</th><th>CPF</th><th>Telefone</th><th>Situação</th><th>Com livros</th></tr></thead><tbody>
    ${list.map(u => `<tr class="click" data-act="go" data-v="usuario" data-id="${u.id}"><td class="lead"><div class="t">${esc(u.nome)}</div><div class="s">${u.assocId ? `${assocInfo(u)} · ` : ''}${esc(u.email || 'sem e-mail')}</div></td>
      <td data-label="CPF" class="mono small">${u.cpf ? showCPF(u.cpf) : '—'}${u.cpfResp ? ' <span class="small muted">(responsável)</span>' : ''}</td><td data-label="Telefone">${esc(u.telefone || '—')}</td>
      <td data-label="Situação">${usPill(u)}</td><td data-label="Com livros" class="num">${activeOf(u.id).length} de ${S.config.maxExemplares}</td></tr>`).join('')}
    </tbody></table></div>`;
}
VIEWS.usuarios = {
  render() {
    const c = s => s === 'Todos' ? S.usuarios.length : s === 'Aguardando' ? cadPend().length : S.usuarios.filter(u => u.status === s).length;
    return `<div class="page-head"><div><h1>Usuários autorizados</h1><p class="sub">Pessoas aptas a retirar livros. Todo associado já tem cadastro, que vem da Secretaria. Busque por CPF, nome, e-mail ou matrícula.</p></div>
      <button class="btn primary" data-act="go" data-v="usuarioForm">${ic('plus')} Novo usuário</button></div>
      <div class="toolbar"><label class="search"><span class="sr">Buscar</span>${ic('search')}<input id="us-q" data-in="usQ" value="${esc(P.q || '')}" placeholder="CPF, nome ou e-mail" autocomplete="off"></label>
      <div class="seg" role="group" aria-label="Situação">${['Todos', 'Ativo', 'Bloqueado', 'Inativo'].concat(cadPend().length || P.st === 'Aguardando' ? ['Aguardando'] : []).map(s => `<button data-act="usSt" data-st="${s}" aria-pressed="${(P.st || 'Todos') === s}">${s === 'Todos' ? 'Todos' : s === 'Aguardando' ? 'Aguardando aprovação' : s + 's'}<span class="n">${c(s)}</span></button>`).join('')}</div></div>
      ${isAdmin() ? '' : '<p class="small muted">Seu perfil vê o CPF parcialmente mascarado. A busca pelo CPF completo funciona normalmente.</p>'}
      <div id="us-res">${userResults()}</div>`;
  }
};
VIEWS.usuario = {
  render() {
    const u = user(P.id); if (!u) return '<p>Usuário não encontrado.</p>';
    const hist = S.emprestimos.filter(l => l.userId === u.id).sort((a, b) => b.dataEmp.localeCompare(a.dataEmp));
    const bl = userBlocks(u);
    return `<div><button class="back" data-act="go" data-v="usuarios">${ic('back')} Usuários</button>
      <div class="page-head"><div><h1>${esc(u.nome)}</h1><p class="sub">${usPill(u)}${menorResp(u) ? ' ' + pill('Menor de idade', 'info') : ''} · ${activeOf(u.id).length} de ${S.config.maxExemplares} exemplares em uso</p></div>
      <div class="toolbar"><button class="btn" data-act="go" data-v="usuarioForm" data-id="${u.id}">${ic('edit')} Editar</button>
        ${u.status === 'Ativo' ? `<button class="btn danger" data-act="usStatus" data-id="${u.id}" data-to="Bloqueado">Bloquear</button><button class="btn" data-act="usStatus" data-id="${u.id}" data-to="Inativo">Inativar</button>` : u.obs === MARCA_SECRETARIA ? '<span class="small muted">Reative na Secretaria</span>' : `<button class="btn" data-act="usStatus" data-id="${u.id}" data-to="Ativo">Reativar</button>`}
        <button class="btn primary" data-act="go" data-v="emprestar" data-cpf="${u.cpf}" ${bl.length ? 'disabled' : ''}>${ic('swap')} Novo empréstimo</button></div></div></div>
      ${u.aprovacao === 'pendente' ? `<div class="note warn"><b>Cadastro de menor feito pelo portal em ${fmtD(u.dataCadastro)}, aguardando aprovação</b><span>O responsável legal confirmou pelo e-mail. Confira os dados abaixo e, se possível, fale com o responsável. Ao aprovar, o menor passa a poder pedir e retirar livros, e o responsável recebe um aviso por e-mail.</span><span class="btns"><button class="btn primary" data-act="cadAprovar" data-id="${u.id}">${ic('check')} Aprovar cadastro</button><button class="btn danger" data-act="cadRecusar" data-id="${u.id}">Recusar</button></span></div>`
        : bl.length ? `<div class="note warn"><b>Não pode retirar livros agora</b><ul>${bl.map(r => `<li>${esc(r)}</li>`).join('')}</ul></div>` : ''}
      ${portalInfo(u)}
      ${isAdmin() ? acsLeitorHTML(u.id) : ''}
      ${u.assocId ? `<div class="note info"><b>${assocInfo(u)}</b><span>Cadastro criado e atualizado pela Secretaria. Nome, CPF, e-mail, telefone e situação de associado são alterados lá.${u.sincEm ? ` Última atualização: ${fmtD(u.sincEm.slice(0, 10))}.` : ''}</span></div>` : ''}
      <section class="panel"><dl class="facts">
        <div><dt>CPF${u.cpfResp ? ' (do responsável)' : ''}</dt><dd class="mono">${u.cpf ? showCPF(u.cpf) : '—'}</dd></div>
        <div><dt>E-mail${u.emailResp ? ' (do responsável)' : ''}</dt><dd>${esc(u.email || '—')}${u.email ? '' : ' <span class="small muted">(não recebe lembretes)</span>'}</dd></div>
        <div><dt>Telefone</dt><dd>${esc(u.telefone || '—')}</dd></div>
        ${u.nascimento ? `<div><dt>Nascimento</dt><dd>${fmtD(u.nascimento)} <span class="small muted">(${idadeDe(u.nascimento)} anos)</span></dd></div>` : ''}
        ${u.endereco ? `<div style="grid-column:1/-1"><dt>Endereço</dt><dd>${esc(u.endereco)}</dd></div>` : ''}
        <div><dt>Autorizado em</dt><dd>${u.dataAut ? fmtD(u.dataAut) : '—'}</dd></div>
        <div><dt>Cadastro</dt><dd>${fmtD(u.dataCadastro)}${u.cadastradoPor === 'Portal do leitor' ? ' <span class="small muted">(pelo portal)</span>' : ''}</dd></div>
        ${u.aprovacao === 'aprovado' || u.aprovacao === 'recusado' ? `<div><dt>${u.aprovacao === 'aprovado' ? 'Aprovado' : 'Recusado'}</dt><dd>${fmtD(String(u.aprovadoEm).slice(0, 10))} <span class="small muted">por ${esc(opNome(u.aprovadoPor))}</span></dd></div>` : ''}
        <div><dt>ID interno</dt><dd class="mono">${u.id}</dd></div>
        ${u.obs ? `<div style="grid-column:1/-1"><dt>Observações</dt><dd>${esc(u.obs)}</dd></div>` : ''}
      </dl></section>
      ${u.respNome ? `<section class="panel"><h2>Responsável legal</h2>${menorResp(u) ? '<p class="small muted">Assina os protocolos de retirada e de renovação e recebe os e-mails.</p>' : '<p class="small muted">Já é maior de idade: volta a assinar os próprios protocolos.</p>'}<dl class="facts">
        <div><dt>Nome</dt><dd>${esc(u.respNome)}</dd></div><div><dt>Parentesco</dt><dd>${esc(u.respParentesco || '—')}</dd></div>
        <div><dt>CPF</dt><dd class="mono">${showCPF(u.respCpf)}</dd></div><div><dt>Telefone</dt><dd>${esc(u.respTelefone || '—')}</dd></div><div><dt>E-mail</dt><dd>${esc(u.respEmail || '—')}</dd></div></dl></section>` : ''}
      ${(() => { const ocs = S.ocorrencias.filter(o => o.userId === u.id).sort((x, y) => y.registradaEm.localeCompare(x.registradaEm)); return ocs.length ? `<section class="panel"><h2>Ocorrências</h2>${ocRows(ocs)}</section>` : ''; })()}
      <section class="panel"><h2>Histórico de empréstimos</h2>${loanRows(hist, { actions: true, empty: 'Nenhum empréstimo registrado.' })}</section>`;
  }
};
function cpfCheckHTML(val, selfId) {
  const d = digits(val);
  if (d.length < 11) return d.length ? '<span class="hint">Digite os 11 dígitos.</span>' : '';
  if (!cpfValido(d)) return '<div class="note bad"><b>CPF inválido</b><span>Os dígitos verificadores não conferem. Confira o número digitado.</span></div>';
  const ex = userByCPF(d);
  if (ex && ex.id !== selfId) return `<div class="note warn"><b>CPF já cadastrado</b><span>${esc(ex.nome)} · ${pill(ex.status, US_CLS[ex.status])}</span><span><button type="button" class="btn sm" data-act="go" data-v="usuario" data-id="${ex.id}">Abrir cadastro existente</button></span></div>`;
  return '<div class="note ok"><b>CPF válido e disponível</b></div>';
}
VIEWS.usuarioForm = {
  render() {
    const u = P.id ? user(P.id) : null, ed = !!u;
    const v = (k, d = '') => esc(u ? (u[k] ?? d) : d);
    const cpf = u ? fmtCPF(u.cpf) : (P.cpf ? fmtCPF(P.cpf) : '');
    const vinc = ed && !!u.assocId, cpfLock = ed && (!isAdmin() || vinc), ro = vinc ? 'readonly' : '';
    return `<div><button class="back" data-act="go" data-v="${ed ? 'usuario' : 'usuarios'}" ${ed ? `data-id="${u.id}"` : ''}>${ic('back')} ${ed ? 'Voltar para o cadastro' : 'Usuários'}</button>
      <div class="page-head"><div><h1>${ed ? 'Editar usuário' : 'Novo usuário autorizado'}</h1><p class="sub">${ed ? 'O histórico de empréstimos é mantido.' : 'Comece pelo CPF: o sistema verifica se a pessoa já tem cadastro.'}</p></div></div></div>
      <form class="panel form" data-form="usuario" novalidate>${vinc ? `<div class="note info"><b>${assocInfo(u)}</b><span>Nome, CPF, e-mail e telefone vêm do cadastro da Secretaria e só podem ser alterados lá. Aqui dá para mudar a situação na biblioteca e as observações.</span></div>` : ''}<div class="fields">
        <div class="field full"><label for="f-cpf">CPF <span class="req">*</span></label><input id="f-cpf" class="mono" data-in="cpfForm" inputmode="numeric" value="${cpfLock ? maskCPF(u.cpf) : cpf}" placeholder="000.000.000-00" ${cpfLock ? 'readonly' : ''} style="max-width:260px">
          ${cpfLock && !vinc ? '<span class="hint">Somente o administrador pode corrigir o CPF.</span>' : ''}<div id="cpf-check">${cpfLock ? '' : cpfCheckHTML(cpf, u && u.id)}</div></div>
        <div class="field full"><label for="f-nome">Nome completo <span class="req">*</span></label><input id="f-nome" value="${v('nome')}" autocomplete="off" ${ro}><span class="msg" id="m-nome"></span></div>
        <div class="field"><label for="f-email">E-mail <span class="req">*</span></label><input id="f-email" type="email" value="${v('email')}" ${ro}><span class="hint">Obrigatório: é para onde vão os lembretes de devolução.</span><span class="msg" id="m-email"></span></div>
        <div class="field"><label for="f-tel">Telefone${vinc ? '' : ' <span class="req">*</span>'}</label><input id="f-tel" inputmode="tel" value="${v('telefone')}" placeholder="(54) 9 0000-0000" ${ro}><span class="msg" id="m-tel"></span></div>
        ${vinc ? '' : `<div class="field"><label for="f-nasc">Data de nascimento <span class="req">*</span></label><input id="f-nasc" type="date" max="${TODAY()}" value="${v('nascimento')}" data-ch="usNasc"><span class="msg" id="m-nasc"></span></div>
        <div class="field full"><label for="f-end">Endereço</label><input id="f-end" maxlength="250" value="${v('endereco')}" placeholder="Rua, número, bairro e cidade"></div>
        <div class="field full" id="resp-box" ${idadeDe(u && u.nascimento) !== null && idadeDe(u.nascimento) < 18 ? '' : 'hidden'}>${respBox(u)}</div>`}
        <div class="field"><label for="f-aut">Data de autorização <span class="req">*</span></label><input id="f-aut" type="date" value="${v('dataAut', TODAY())}"></div>
        <div class="field"><label for="f-status">Situação</label><select id="f-status">${['Ativo', 'Bloqueado', 'Inativo'].map(s => `<option ${(u ? u.status : 'Ativo') === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
        <div class="field full"><label for="f-uobs">Observações</label><textarea id="f-uobs">${v('obs')}</textarea></div>
      </div>
      <div class="form-actions"><button type="button" class="btn" data-act="go" data-v="${ed ? 'usuario' : 'usuarios'}" ${ed ? `data-id="${u.id}"` : ''}>Cancelar</button><button class="btn primary" id="btn-us-save">${ed ? 'Salvar alterações' : 'Cadastrar usuário'}</button></div>
      </form>`;
  }
};

function respBox(u) {
  const r = k => esc(u ? u['resp' + k] || '' : '');
  return `<fieldset class="resp-box"><legend>Responsável legal <span class="small muted">(obrigatório para menores de 18 anos)</span></legend>
    <p class="small muted">O responsável assina os protocolos de retirada e de renovação e recebe os e-mails da biblioteca.</p>
    <label class="check"><input type="checkbox" id="f-semcpf" data-ch="usSemCpf" ${u && u.cpfResp ? 'checked' : ''}> O menor não tem CPF: usar o CPF do responsável</label>
    <div class="fields">
      <div class="field full"><label for="f-rnome">Nome completo do responsável <span class="req">*</span></label><input id="f-rnome" value="${r('Nome')}" autocomplete="off"><span class="msg" id="m-rnome"></span></div>
      <div class="field"><label for="f-rcpf">CPF do responsável <span class="req">*</span></label><input id="f-rcpf" class="mono" inputmode="numeric" data-in="cpfMask" value="${u && u.respCpf ? fmtCPF(u.respCpf) : ''}" placeholder="000.000.000-00"><span class="msg" id="m-rcpf"></span></div>
      <div class="field"><label for="f-rpar">Parentesco <span class="req">*</span></label><select id="f-rpar"><option value="">Escolha…</option>${PARENTESCOS.map(x => `<option ${u && u.respParentesco === x ? 'selected' : ''}>${x}</option>`).join('')}</select><span class="msg" id="m-rpar"></span></div>
      <div class="field"><label for="f-rtel">Telefone do responsável <span class="req">*</span></label><input id="f-rtel" inputmode="tel" value="${r('Telefone')}" placeholder="(54) 9 0000-0000"><span class="msg" id="m-rtel"></span></div>
      <div class="field"><label for="f-remail">E-mail do responsável <span class="req">*</span></label><input id="f-remail" type="email" value="${r('Email')}"><span class="msg" id="m-remail"></span></div>
    </div></fieldset>`;
}

/* ---- Empréstimo ---- */
// versão 2.6: empréstimo rápido — CPF, matrícula ou nome; vários livros por protocolo; leitura pela câmera
function findLoanUser() {
  const d = UI.draft; d.userChecked = true; d.err = ''; d.choices = null;
  const txt = String(d.cpf || '').trim(), c = digits(txt);
  if (/[a-zà-ú]/i.test(txt)) { // nome
    const nq = norm(txt); if (nq.length < 3) { d.userId = null; d.userMsg = 'Digite ao menos 3 letras do nome.'; return; }
    const us = S.usuarios.filter(u => norm(u.nome).includes(nq)).sort((a, b) => (a.status === 'Ativo' ? 0 : 1) - (b.status === 'Ativo' ? 0 : 1) || a.nome.localeCompare(b.nome, 'pt-BR'));
    if (us.length === 1) { d.userId = us[0].id; d.userMsg = ''; return; }
    d.userId = null; d.choices = us.slice(0, 8).map(u => u.id); d.choicesNome = true; d.userMsg = us.length ? '' : `Ninguém cadastrado com "${txt}".`; if (!us.length) d.choices = null; return;
  }
  d.choicesNome = false;
  if (c.length >= 1 && c.length <= 6) { // matrícula do associado
    const u = S.usuarios.find(x => x.assocId && x.matricula === +c); d.userId = u ? u.id : null; d.userMsg = u ? '' : `Nenhum associado com a matrícula ${fmtMat(c)}.`; return;
  }
  if (c.length !== 11 || !cpfValido(c)) { d.userId = null; d.userMsg = c.length === 11 ? 'CPF inválido. Confira os dígitos.' : 'Digite o CPF, a matrícula do associado ou o nome.'; return; }
  const us = usersByCPF(c);
  if (us.length > 1) { d.userId = null; d.choices = us.map(x => x.id); d.userMsg = ''; return; } // responsável e dependentes com o mesmo CPF
  const u = us[0]; d.userId = u ? u.id : null; d.userMsg = u ? '' : 'CPF não encontrado. A pessoa precisa ser cadastrada como usuário autorizado.';
}
// livro separado (pedido do portal ou lista de espera) para esta mesma pessoa pode sair direto
const solDela = (ex, u) => u && (S.solicitacoes || []).find(x => x.exId === ex.id && x.status === 'pendente' && x.userId === u.id);
function loanItemBlocks(ex, u, itens) {
  const r = ex.status === 'Separado' && solDela(ex, u) ? exBlocks(Object.assign({}, ex, { status: 'Disponível' }), u) : exBlocks(ex, u);
  if (S.config.impedeMesmaObra && itens.some(i => i.exId !== ex.id && (exem(i.exId) || {}).obraId === ex.obraId)) r.push('Já tem outro exemplar desta obra neste empréstimo');
  return r;
}
// devolve { ok, msg } — acrescenta o livro lido/digitado ao empréstimo
function loanAdd(txt) {
  const d = UI.draft, u = d.userId ? user(d.userId) : null; d.err = '';
  txt = String(txt || '').trim(); if (!txt) return { ok: false, msg: 'Digite ou leia o código da etiqueta.' };
  let ex = null;
  const isbn = digits(txt);
  if (/^97[89]\d{10}$/.test(isbn) || /^\d{9}[\dX]$/i.test(txt.replace(/[-\s]/g, ''))) {
    const o = obraPorIsbn(isbn); if (!o) return { ok: false, msg: `O ISBN ${isbn} não está no catálogo.` };
    const cs = S.exemplares.filter(e => e.obraId === o.id && e.status !== 'Baixado' && !d.itens.some(i => i.exId === e.id));
    ex = cs.find(e => e.status === 'Separado' && solDela(e, u)) || cs.find(e => e.status === 'Disponível') || cs[0];
    if (!ex) return { ok: false, msg: `${o.titulo}: nenhum exemplar ativo.` };
  } else {
    const pc = parseCodigo(txt); if (!pc) return { ok: false, msg: 'Digite o número da etiqueta (ex.: 42), o código completo ou o ISBN.' };
    ex = exByNum(pc.num); if (!ex) return { ok: false, msg: `Nenhum exemplar com o número ${fmtNum(pc.num)}.` };
    if (pc.sigla && !ex.codigo.endsWith('-' + pc.sigla)) return { ok: false, msg: `O número ${fmtNum(pc.num)} é ${ex.codigo}, não ${pc.sigla}. Confira a etiqueta.` };
  }
  if (d.itens.some(i => i.exId === ex.id)) return { ok: false, msg: `${ex.codigo} já está na lista.` };
  const b = loanItemBlocks(ex, u, d.itens); if (b.length) return { ok: false, msg: `${ex.codigo}: ${b.join('; ')}` };
  const lim = u ? S.config.maxExemplares - activeOf(u.id).length : S.config.maxExemplares;
  if (d.itens.length >= lim) return { ok: false, msg: `Limite de ${S.config.maxExemplares} livros por pessoa${u ? ` (já está com ${activeOf(u.id).length})` : ''}.` };
  d.itens.push({ exId: ex.id, estado: ex.estado && ex.estado !== 'Danificado' ? ex.estado : 'Bom', obs: '' });
  return { ok: true, msg: `${ex.codigo} · ${obra(ex.obraId).titulo}` };
}
function loanState() {
  const d = UI.draft, u = d.userId ? user(d.userId) : null;
  const ub = u ? userBlocks(u) : null;
  const itens = d.itens.map(i => ({ i, ex: exem(i.exId) })).filter(x => x.ex), eb = u ? itens.map(x => loanItemBlocks(x.ex, u, d.itens)) : [];
  let dateErr = '';
  if (!d.dataEmp || !d.dataPrev) dateErr = 'Informe as duas datas.';
  else if (d.dataPrev < d.dataEmp) dateErr = 'A devolução prevista não pode ser anterior à data do empréstimo.';
  const lim = u ? S.config.maxExemplares - activeOf(u.id).length : 0;
  const ok = !!u && ub.length === 0 && itens.length > 0 && itens.length <= lim && eb.every(b => !b.length) && !dateErr;
  return { u, ub, itens, eb, dateErr, ok, lim };
}
VIEWS.emprestar = {
  render() {
    const d = UI.draft, s = loanState(), cfg = S.config, u = s.u;
    const uRes = !d.userChecked ? '<p class="small muted">CPF, matrícula do associado ou nome. Enter para buscar.</p>'
      : !u && d.choices ? `<div class="note info"><b>${d.choicesNome ? 'Escolha a pessoa' : 'Este CPF está em mais de um cadastro'}</b>${d.choicesNome ? '' : '<span>Responsável e dependentes usam o mesmo CPF. Escolha quem vai retirar:</span>'}<span class="btns">${d.choices.map(id => user(id)).filter(Boolean).map(x => `<button class="btn sm" data-act="loanPick" data-id="${x.id}">${esc(x.nome)}${x.assocId ? ` · ${fmtMat(x.matricula)}` : ''}${x.status !== 'Ativo' ? ` · ${esc(x.status.toLowerCase())}` : ''}</button>`).join('')}</span></div>`
      : !u ? `<div class="note bad"><b>${esc(d.userMsg)}</b>${digits(d.cpf).length === 11 && cpfValido(d.cpf) ? `<span><button class="btn sm" data-act="go" data-v="usuarioForm" data-cpf="${digits(d.cpf)}">Cadastrar este CPF</button></span>` : ''}</div>`
      : `<div class="result ln-user"><span class="big">${esc(u.nome)}</span><span>${pill(u.status, US_CLS[u.status])} <span class="small muted">· ${activeOf(u.id).length} de ${cfg.maxExemplares} livros em uso${menorResp(u) ? ' · menor: o responsável assina' : ''}</span> <button class="btn sm ghost" data-act="loanTroca">Trocar</button></span>
         ${s.ub.length ? `<div class="note bad"><b>Empréstimo bloqueado</b><ul>${s.ub.map(r => `<li>${esc(r)}</li>`).join('')}</ul></div>` : ''}
         ${(() => { const sep = (S.solicitacoes || []).filter(x => x.status === 'pendente' && x.userId === u.id && !d.itens.some(i => i.exId === x.exId)); return sep.length ? `<div class="note info"><b>${plural(sep.length, 'livro separado', 'livros separados')} para ${esc(u.nome.split(' ')[0])}</b><span>${sep.map(x => `<button class="btn sm" data-act="loanAddSep" data-id="${x.exId}">${ic('plus')} ${esc((obra(x.obraId) || {}).titulo || '')}</button>`).join(' ')}</span></div>` : ''; })()}</div>`;
    const done1 = u && !s.ub.length, done2 = s.itens.length > 0 && s.eb.every(b => !b.length);
    const EST = ['Bom', 'Desgastado', 'Danificado'];
    const itensHTML = s.itens.map(({ i, ex }, k) => { const o = obra(ex.obraId), b = s.eb[k] || []; return `<li class="ln-item ${b.length ? 'bad' : ''}"><span class="ln-capa">${o.capa ? `<img src="${esc(o.capa)}" alt="">` : ic('book')}</span>
      <span class="td-t"><b>${esc(o.titulo)}</b><span class="small muted"><span class="mono">${ex.codigo}</span> · ${esc(o.autor || '')}</span>${b.length ? `<span class="small" style="color:var(--bad)">${esc(b.join('; '))}</span>` : ''}
        <span class="seg sm" role="group" aria-label="Estado de ${esc(o.titulo)}">${EST.map(e => `<button type="button" data-act="loanEst" data-k="${k}" data-e="${e}" aria-pressed="${i.estado === e}">${e}</button>`).join('')}</span>
        ${i.estado !== 'Bom' ? `<input class="ln-obs" data-in="loanObs" data-k="${k}" value="${esc(i.obs)}" placeholder="O que tem? (ex.: capa riscada)">` : ''}</span>
      <button class="icon-btn" data-act="loanDel" data-k="${k}" aria-label="Tirar ${esc(o.titulo)}">${ic('x')}</button></li>`; }).join('');
    const atalhos = [[cfg.prazo, `${cfg.prazo} dias`], [7, '7 dias'], [14, '14 dias'], [30, '30 dias']].filter((x, k, a) => a.findIndex(y => y[0] === x[0]) === k);
    return `<div class="page-head"><div><h1>Novo empréstimo</h1><p class="sub">Pessoa, livros e pronto: um protocolo só para todos os livros.</p></div></div>
    <div class="steps ln">
      <section class="panel"><h2 class="step-title"><span class="step-n ${done1 ? 'done' : ''}">${done1 ? '✓' : '1'}</span>Quem vai levar</h2>
        ${u ? '' : `<form data-form="loanUser" class="field"><label for="l-cpf">CPF, matrícula ou nome</label><div class="inline"><input id="l-cpf" data-in="loanCpf" value="${esc(d.cpf)}" placeholder="CPF, matrícula ou nome" autocomplete="off"><button class="btn" aria-label="Buscar usuário">${ic('search')}</button></div></form>`}
        ${uRes}</section>
      <section class="panel"><h2 class="step-title"><span class="step-n ${done2 ? 'done' : ''}">${done2 ? '✓' : '2'}</span>Livros <span class="small muted">${s.itens.length}${u ? ` de ${Math.max(s.lim, 0)}` : ''}</span></h2>
        <form data-form="loanEx" class="field"><label for="l-hash">Etiqueta ou ISBN</label><div class="inline"><input id="l-hash" class="mono" data-in="loanHash" value="${esc(d.cod)}" placeholder="Ex.: 42 · Enter para incluir" autocomplete="off" autocapitalize="characters"><button class="btn" aria-label="Incluir livro">${ic('plus')}</button>${window.WMS ? `<button type="button" class="btn" data-act="loanCam" aria-label="Ler com a câmera">${ic('scan')}</button>` : ''}</div></form>
        ${d.exMsg ? `<div class="note bad"><span>${esc(d.exMsg)}</span></div>` : ''}
        ${s.itens.length ? `<ul class="ln-lista">${itensHTML}</ul>` : `<p class="small muted">Leia ou digite a etiqueta de cada livro. <button class="btn sm ghost" data-act="go" data-v="catalogo">Procurar no catálogo</button></p>`}</section>
      <section class="panel"><h2 class="step-title"><span class="step-n ${s.ok ? 'done' : ''}">${s.ok ? '✓' : '3'}</span>Devolução e protocolo</h2>
        <div class="field"><label for="l-prev">Devolver até</label><input id="l-prev" type="date" data-ch="loanPrev" value="${d.dataPrev}" min="${d.dataEmp}">
          <div class="inline wrap" style="margin-top:6px">${atalhos.map(([n, l]) => `<button type="button" class="chip ${d.dataPrev === addDays(d.dataEmp, n) ? 'on' : ''}" data-act="loanPrazo" data-n="${n}">${l}</button>`).join('')}</div></div>
        ${isAdmin() ? `<details class="ln-mais"><summary>Data da retirada (${fmtD(d.dataEmp)})</summary><div class="field"><label for="l-emp">Data do empréstimo</label><input id="l-emp" type="date" data-ch="loanEmp" value="${d.dataEmp}"><span class="hint">Só o admin pode registrar retirada em outra data.</span></div></details>` : ''}
        ${s.dateErr ? `<div class="note bad"><b>${s.dateErr}</b></div>` : ''}
        ${d.err ? `<div class="note bad"><b>${esc(d.err)}</b></div>` : ''}
        ${s.ok ? `<div class="note info"><b>Resumo</b><span>${esc(u.nome)} leva <b>${plural(s.itens.length, 'livro', 'livros')}</b> e devolve até <b>${fmtD(d.dataPrev)}</b> (${plural(diffDays(d.dataEmp, d.dataPrev), 'dia', 'dias')}).</span></div>` : ''}
        <details class="termo"><summary><b>Termo de responsabilidade</b> <span class="small muted">vai impresso no protocolo</span></summary><p>${esc(termoTexto())}</p></details>
        <button class="btn primary lg" data-act="confirmLoan" ${s.ok ? '' : 'disabled'}>${ic('check')} Gerar protocolo${s.itens.length > 1 ? ` (${s.itens.length} livros)` : ''}</button>
        <p class="small muted" style="text-align:center">O empréstimo fica ativo quando o protocolo assinado for anexado. Até lá, os livros ficam reservados.</p>
        <button class="btn ghost sm" data-act="go" data-v="emprestar">Limpar</button></section>
    </div>`;
  },
  after() { const d = UI.draft, f = d.foco; d.foco = ''; if (window.innerWidth <= 900 && !f) return; const el = f ? $(f) : !d.userId ? $('#l-cpf') : $('#l-hash'); if (el) el.focus(); }
};
VIEWS.emprestimoOk = {
  render() {
    const l = S.emprestimos.find(x => x.id === P.id), u = user(l.userId), ex = exem(l.exId), o = obra(ex.obraId);
    return `<div class="page-head"><div><h1>Empréstimo ativo</h1><p class="sub">Protocolo assinado anexado. O exemplar agora aparece como emprestado.</p></div></div>
      <section class="panel"><div class="note ok"><b>Tudo certo.</b><span>Entregue o livro e lembre a pessoa da data de devolução.</span></div>
        <dl class="facts"><div><dt>Usuário</dt><dd>${esc(u.nome)}</dd></div><div><dt>Livro</dt><dd>${esc(o.titulo)}</dd></div><div><dt>Código</dt><dd class="mono">${ex.codigo}</dd></div>
        <div><dt>Retirada</dt><dd>${fmtD(l.dataEmp)}</dd></div><div><dt>Devolver até</dt><dd style="font-size:1.3rem;font-family:var(--f-display)">${fmtD(l.dataPrev)}</dd></div><div><dt>Registro</dt><dd class="mono small">${l.id}</dd></div></dl>
        ${termoBox(l)}
        <p class="small muted">${esc(u.email)} vai receber um lembrete por e-mail ${plural(S.config.antecedencia, 'dia', 'dias')} antes do vencimento.</p>
        <div class="form-actions"><button class="btn" data-act="go" data-v="emprestados" data-f="ativos">Ver livros emprestados</button><button class="btn primary" data-act="go" data-v="emprestar">${ic('swap')} Novo empréstimo</button></div></section>`;
  }
};

/* ---- Protocolos (retirada e renovação) ---- */
const LOCAL_PROT = 'Passo Fundo/RS'; // versão 1.4: local e data saem preenchidos (data da geração do protocolo)
function protocoloDoc(pr) {
  const l = S.emprestimos.find(x => x.id === pr.loanId) || {}, u = user(l.userId), ex = exem(l.exId), o = obra(ex.obraId), op = S.operadores.find(x => x.email === pr.geradoPor);
  const varios = pr.tipo === 'retirada' ? protLoans(pr).map(id => S.emprestimos.find(x => x.id === id)).filter(Boolean) : [l];
  const al = assocLinhas(), ren = pr.tipo === 'renovacao', rs = menorResp(u);
  const row = (k, v, cls = '') => `<tr><th>${k}</th><td class="${cls}">${v}</td></tr>`;
  return `<article class="doc" aria-label="Protocolo">
    <header class="doc-h"><img src="${LOGO}" alt=""><div><b>Biblioteca da ${esc(al.nome)}</b>${al.l1 ? `<em class="doc-info">${esc(al.l1)}</em>` : ''}${al.l2 ? `<em class="doc-info">${esc(al.l2)}</em>` : ''}<span>${ren ? 'Protocolo de renovação de empréstimo' : 'Protocolo de empréstimo'}</span></div><div class="doc-n">Nº ${pr.id}<br>${fmtD(pr.geradoEm.slice(0, 10))}</div></header>
    <h4>Usuário</h4><table class="doc-t">${row('Nome', esc(u.nome))}${row(u.cpfResp ? 'CPF (do responsável)' : 'CPF', fmtCPF(u.cpf), 'mono')}${row('E-mail', esc(u.email || '—'))}${row('Telefone', esc(u.telefone || '—'))}${rs ? row('Nascimento', fmtD(u.nascimento)) : ''}</table>
    ${rs ? `<h4>Responsável legal</h4><table class="doc-t">${row('Nome', esc(u.respNome))}${row('Parentesco', esc(u.respParentesco))}${row('CPF', fmtCPF(u.respCpf), 'mono')}${row('Telefone', esc(u.respTelefone))}${row('E-mail', esc(u.respEmail))}</table>` : ''}
    ${varios.length > 1 ? `<h4>Livros (${varios.length})</h4><table class="doc-t doc-livros"><thead><tr><th>Código</th><th>Título e autor</th><th>Estado na retirada</th></tr></thead><tbody>${varios.map(x => { const e = exem(x.exId), ob = obra(e.obraId); return `<tr><td class="mono">${e.codigo}</td><td>${esc(ob.titulo)}<br><span class="small">${esc(ob.autor)}</span></td><td>${esc(x.estadoRetirada || 'Não informado')}</td></tr>`; }).join('')}</tbody></table>`
      : `<h4>Livro</h4><table class="doc-t">${row('Título', esc(o.titulo))}${row('Autor', esc(o.autor))}${row('Código', ex.codigo, 'mono')}${row('Gênero', esc(generoNome(o.genero)))}${row('Localização', esc(ex.local))}</table>`}
    <h4>${ren ? 'Renovação' : 'Empréstimo'}</h4><table class="doc-t">${ren
      ? row('Empréstimo nº', l.id, 'mono') + row('Retirada', fmtD(l.dataEmp)) + row('Vencimento anterior', fmtD(pr.dataPrevAnterior)) + row('Novo vencimento', `<b>${fmtD(pr.novaDataPrev)}</b>`) + (pr.motivo ? row('Renovação com atraso', esc(pr.motivo)) : '')
      : row('Retirada', fmtD(l.dataEmp)) + row('Devolver até', `<b>${fmtD(pr.novaDataPrev)}</b>`) + (varios.length > 1 ? '' : row('Estado na retirada', esc(l.estadoRetirada || 'Não informado')))}${row('Operador', esc(op ? op.nome : pr.geradoPor))}</table>
    <h4>Termo de responsabilidade</h4><p class="doc-termo">${rs ? `Eu, ${esc(u.respNome)}, responsável legal por ${esc(u.nome)}, assumo as condições abaixo. ` : ''}${esc(pr.termoTexto)}</p>
    <p class="doc-place">${LOCAL_PROT}, ${fmtD(pr.geradoEm.slice(0, 10))}.</p>
    <div class="doc-sign"><div><span class="sig-box"></span><span class="line"></span>${rs ? `Assinatura do responsável legal<br><b>${esc(u.respNome)}</b>` : `Assinatura do usuário<br><b>${esc(u.nome)}</b>`}</div><div><span class="sig-box">${op && op.assinatura ? `<img src="data:image/png;base64,${op.assinatura}" alt="Assinatura de ${esc(op.nome)}">` : ''}</span><span class="line"></span>Operador responsável<br><b>${esc(op ? op.nome : pr.geradoPor)}</b></div></div>
    <footer>Documento gerado em ${fmtStamp(pr.geradoEm)}. Depois de assinado, digitalize ou fotografe este protocolo e anexe no sistema (protocolo nº ${pr.id}).</footer>
  </article>`;
}
function protPreviewHTML() {
  const f = UI.prot && UI.prot.file;
  if (!f) return '';
  const kb = f.tamanho > 1048576 ? (f.tamanho / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(f.tamanho / 1024)) + ' KB';
  return `<div class="attach">${f.thumb ? `<img src="${f.thumb}" alt="Prévia do protocolo anexado">` : `<div class="pdf-ic">PDF</div>`}<div class="attach-i"><b>${esc(f.nome)}</b><span class="small muted">${kb}${f.comprimida ? ' · otimizada para envio' : ''}</span><button type="button" class="btn sm ghost" data-act="protClear">Trocar arquivo</button></div></div>`;
}
function protRefresh() {
  $('#prot-prev').innerHTML = protPreviewHTML();
  const b = $('#btn-prot'); if (b) b.disabled = !(UI.prot.file && UI.prot.ok);
  const dz = $('#prot-drop'); if (dz) dz.hidden = !!UI.prot.file;
}
function anexoInfo(pr) {
  const op = S.operadores.find(o => o.email === pr.anexadoPor);
  return `<div class="note ok"><b>${pr.tipo === 'renovacao' ? 'Protocolo de renovação assinado' : 'Protocolo assinado'}</b><span>Anexado em ${fmtStamp(pr.anexadoEm)} por ${esc(op ? op.nome : pr.anexadoPor)} · ${esc(pr.arquivoNome || '')}</span><span><button class="btn sm" data-act="protView" data-id="${pr.id}">${ic('copy')} Ver documento assinado</button></span></div>`;
}
VIEWS.protocolo = {
  render() {
    const pr = protocolo(P.id), l = pr && S.emprestimos.find(x => x.id === pr.loanId);
    if (!pr || !l) return `<div class="page-head"><div><h1>Protocolo não encontrado</h1><p class="sub">O empréstimo pode ter sido cancelado.</p></div></div><button class="btn" data-act="go" data-v="emprestados">Livros emprestados</button>`;
    if (!UI.prot || UI.prot.id !== pr.id) UI.prot = { id: pr.id, file: null, ok: false, printed: false };
    const u = user(l.userId), o = obra(exem(l.exId).obraId), pend = pr.status === 'pendente', ren = pr.tipo === 'renovacao';
    const nL = ren ? 1 : protLoans(pr).length, titulos = nL > 1 ? plural(nL, 'livro', 'livros') : esc(o.titulo);
    const step = (n, t, done, cur) => `<li class="${done ? 'done' : cur ? 'cur' : ''}"><span class="step-n ${done ? 'done' : ''}">${done ? '✓' : n}</span>${t}</li>`;
    const dd = diasDesde(pr.geradoEm);
    return `<div><button class="back" data-act="go" data-v="emprestados" data-f="${pend ? 'pendente' : 'todos'}">${ic('back')} Livros emprestados</button>
      <div class="page-head"><div><h1>${ren ? 'Protocolo de renovação' : 'Protocolo de empréstimo'}</h1><p class="sub mono">${pr.id}</p><p class="sub">${esc(u.nome)} · ${titulos} · ${pill(pend ? 'Aguardando protocolo assinado' : pr.status === 'anexado' ? 'Protocolo anexado' : 'Cancelado', pend ? (dd >= 1 ? 'bad' : 'warn') : pr.status === 'anexado' ? 'ok' : 'mute')}</p></div></div></div>
      ${pend && dd >= 1 ? `<div class="note bad"><span>Este protocolo foi gerado há ${plural(dd, 'dia', 'dias')} e ainda não tem o documento assinado. ${ren ? 'Enquanto isso, vale o vencimento anterior.' : 'O exemplar segue reservado.'}</span></div>` : ''}
      ${pend ? `<ol class="prot-steps">${step(1, 'Imprimir', UI.prot.printed, !UI.prot.printed)}${step(2, 'Colher a assinatura', false, UI.prot.printed)}${step(3, 'Anexar o documento assinado', false, false)}</ol>` : ''}
      <div class="prot-layout">
        <section class="panel prot-doc"><div class="panel-head"><h2>Documento para impressão</h2><button class="btn sm" data-act="protPrint">${ic('print')} Imprimir protocolo</button></div>
          ${pend ? protEnvioHTML(pr, u) : ''}
          <div class="doc-wrap">${protocoloDoc(pr)}</div></section>
        <section class="panel prot-side">
          ${pend ? `<h2>Anexar o protocolo assinado</h2>
            <p class="small muted">Depois que ${menorResp(u) ? `o responsável legal (${esc(u.respNome.split(' ')[0])})` : esc(u.nome.split(' ')[0])} assinar, escaneie ou fotografe o documento inteiro. ${ren ? 'A nova data só vale depois do anexo.' : 'O empréstimo só fica ativo com o anexo.'}</p>
            <label class="drop" id="prot-drop" for="prot-file" ${UI.prot.file ? 'hidden' : ''}>${ic('plus')}<b>Escanear ou fotografar o protocolo</b><span class="small muted">Imagem (JPG, PNG) ou PDF, até 10 MB. No celular, dá para usar a câmera.</span></label>
            <input type="file" id="prot-file" class="sr" accept="image/*,application/pdf" data-ch="protFile">
            <div id="prot-prev">${protPreviewHTML()}</div>
            <label class="check"><input type="checkbox" id="prot-ok" data-ch="protOk" ${UI.prot.ok ? 'checked' : ''}> Conferi: está assinado, legível e é o protocolo nº ${pr.id}</label>
            <button class="btn primary lg" id="btn-prot" data-act="protAttach" data-id="${pr.id}" ${UI.prot.file && UI.prot.ok ? '' : 'disabled'}>${ic('check')} ${ren ? 'Anexar e renovar' : 'Anexar e ativar empréstimo'}</button>
            ${ren ? '' : `<div class="note"><span>${nL > 1 ? `Os ${nL} livros estão <b>reservados</b> e não entram` : 'O exemplar está <b>reservado</b> e não entra'} na contagem de atrasos nem nos alertas até o empréstimo ser ativado.</span></div>`}
            <button class="btn danger sm" data-act="protCancel" data-id="${pr.id}" style="justify-self:start">${ren ? 'Cancelar renovação' : 'Cancelar empréstimo'}</button>`
          : pr.status === 'anexado' ? `<h2>Documento assinado</h2>${anexoInfo(pr)}` : `<h2>Protocolo cancelado</h2><p class="muted">Cancelado em ${fmtStamp(pr.canceladoEm)}.</p>`}
        </section>
      </div>`;
  }
};
/* ---- Livros emprestados ---- */
const EMP_F = [['ativos', 'Ativos'], ['pendente', 'Aguardando protocolo'], ['atrasado', 'Atrasados'], ['breve', 'Vencem em breve'], ['emdia', 'Em dia'], ['devolvido', 'Devolvidos'], ['todos', 'Todos']];
function empFilter(f) {
  return S.emprestimos.filter(l => {
    const c = loanSt(l).code;
    return f === 'todos' ? true : f === 'ativos' ? c !== 'devolvido' : c === f;
  });
}
function empResults() {
  const f = P.f || 'ativos', q = P.q || '', nq = norm(q), dq = digits(q), hq = q.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^LIV/, '');
  let list = empFilter(f).filter(l => {
    if (P.de && l.dataEmp < P.de) return false;
    if (P.ate && l.dataEmp > P.ate) return false;
    if (!q) return true;
    const u = user(l.userId), o = obra(exem(l.exId).obraId);
    return norm(u.nome + ' ' + o.titulo).includes(nq) || (dq.length >= 3 && u.cpf.includes(dq)) || (() => { const ex = exem(l.exId), pc = parseCodigo(q); return (pc && pc.num === ex.num && (!pc.sigla || ex.codigo.endsWith('-' + pc.sigla))) || (hq.length >= 4 && codeCompact(ex.codigo).includes(hq)); })();
  });
  list.sort((a, b) => (!a.dataDev && !b.dataDev) ? a.dataPrev.localeCompare(b.dataPrev) : (a.dataDev && b.dataDev) ? b.dataDev.localeCompare(a.dataDev) : (a.dataDev ? 1 : -1));
  const per = 10, pages = Math.max(1, Math.ceil(list.length / per)), pg = Math.min(+P.p || 1, pages);
  const slice = list.slice((pg - 1) * per, pg * per);
  return loanRows(slice, { actions: true, empty: 'Nenhum empréstimo com esses filtros.' }) +
    (list.length ? `<div class="pager"><span>${plural(list.length, 'empréstimo', 'empréstimos')} · página ${pg} de ${pages}</span><span class="toolbar">
      <button class="btn sm" data-act="page" data-p="${pg - 1}" ${pg <= 1 ? 'disabled' : ''}>Anterior</button><button class="btn sm" data-act="page" data-p="${pg + 1}" ${pg >= pages ? 'disabled' : ''}>Próxima</button></span></div>` : '');
}
VIEWS.emprestados = {
  render() {
    const f = P.f || 'ativos';
    return `<div class="page-head"><div><h1>Livros emprestados</h1><p class="sub">Acompanhe vencimentos, registre devoluções e consulte o histórico. Os mais urgentes aparecem primeiro.</p></div>
      <span class="inline wrap"><button class="btn" data-act="go" data-v="receber">${ic('ret')} Receber livros</button><button class="btn primary" data-act="go" data-v="emprestar">${ic('swap')} Novo empréstimo</button></span></div>
      <div class="toolbar"><label class="search"><span class="sr">Buscar</span>${ic('search')}<input id="emp-q" data-in="empQ" value="${esc(P.q || '')}" placeholder="CPF, nome, título ou código" autocomplete="off"></label>
        <div class="field" style="flex:0 1 160px"><label class="sr" for="emp-de">Retirados a partir de</label><input id="emp-de" type="date" data-ch="empDe" value="${P.de || ''}" title="Retirados a partir de"></div>
        <div class="field" style="flex:0 1 160px"><label class="sr" for="emp-ate">Retirados até</label><input id="emp-ate" type="date" data-ch="empAte" value="${P.ate || ''}" title="Retirados até"></div></div>
      <div class="seg" role="group" aria-label="Situação">${EMP_F.map(([k, l]) => `<button data-act="empF" data-f="${k}" aria-pressed="${f === k}">${l}<span class="n">${empFilter(k).length}</span></button>`).join('')}</div>
      <div id="emp-res">${empResults()}</div>`;
  }
};

/* ---- Etiquetas ---- */
const PRESETS = [
  { id: 'a4-3x10', label: 'A4 · 3 colunas × 10 linhas (30 por folha)', cols: 3, rows: 10, mt: 13, ml: 7, gx: 2.5, gy: 0 },
  { id: 'a4-3x8', label: 'A4 · 3 colunas × 8 linhas (24 por folha)', cols: 3, rows: 8, mt: 13, ml: 7, gx: 2.5, gy: 0 },
  { id: 'a4-2x7', label: 'A4 · 2 colunas × 7 linhas (14 por folha)', cols: 2, rows: 7, mt: 15, ml: 5, gx: 2.5, gy: 0 },
  { id: 'custom', label: 'Personalizado', cols: 3, rows: 10, mt: 10, ml: 7, gx: 2.5, gy: 0 },
];
function lblCandidates() {
  const L = UI.lbl, T = TODAY();
  return S.exemplares.filter(e => e.status !== 'Baixado' && (
    L.filtro === 'pendentes' ? !e.etiqueta : L.filtro === 'hoje' ? e.dataCadastro === T : L.filtro === 'obra' ? e.obraId === L.obraId : true))
    .sort((a, b) => obra(a.obraId).titulo.localeCompare(obra(b.obraId).titulo, 'pt-BR'));
}
const shortTitle = t => t.length > 30 ? t.slice(0, 29).trimEnd() + '…' : t;
const carregaQRApp = () => window.qrcode ? Promise.resolve() : new Promise((ok, err) => { const sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js'; sc.onload = ok; sc.onerror = () => err(new Error('Não foi possível carregar o gerador de QR. Confira a internet.')); document.head.appendChild(sc); });
const qrEtq = txt => { const q = qrcode(0, 'M'); q.addData(txt); q.make(); return q.createSvgTag({ cellSize: 2, margin: 0, scalable: true }); };
function sheetHTML() {
  const L = UI.lbl, per = L.cols * L.rows, start = Math.min(Math.max(1, +L.start || 1), per);
  const sel = S.exemplares.filter(e => L.sel.has(e.id));
  const skip = start - 1, total = skip + sel.length, sheets = Math.max(1, Math.ceil(total / per));
  let cells = '';
  for (let i = 0; i < per; i++) {
    if (i < skip) { cells += '<div class="lbl used" title="Etiqueta já usada"></div>'; continue; }
    const e = sel[i - skip];
    cells += e ? `<div class="lbl${L.qr !== false ? ' com-qr' : ''}">${L.qr !== false ? `<div class="lbl-qr">${window.qrcode ? qrEtq(e.codigo) : ''}</div>` : ''}<div class="lbl-tx"><div class="l1">Biblioteca Luzes de Aruanda</div><div class="l3">${e.codigo}</div><div class="l2">${esc(shortTitle(obra(e.obraId).titulo))}</div></div></div>` : '<div class="lbl"></div>';
  }
  return `<div class="sheet-wrap"><div class="sheet" style="grid-template-columns:repeat(${L.cols},1fr);grid-template-rows:repeat(${L.rows},1fr)">${cells}</div></div>
    <p class="small muted" style="text-align:center">${plural(sel.length, 'etiqueta selecionada', 'etiquetas selecionadas')} · ${plural(sheets, 'folha', 'folhas')}${sheets > 1 ? ' (prévia da primeira)' : ''}</p>`;
}
function lblPrintHTML() {
  const L = UI.lbl, per = L.cols * L.rows, start = Math.min(Math.max(1, +L.start || 1), per);
  const sel = S.exemplares.filter(e => L.sel.has(e.id));
  const cells = Array(start - 1).fill(null).concat(sel), pages = [];
  for (let i = 0; i < cells.length; i += per) pages.push(cells.slice(i, i + per));
  const w = (210 - 2 * L.ml - (L.cols - 1) * L.gx) / L.cols, h = (297 - 2 * L.mt - (L.rows - 1) * L.gy) / L.rows;
  // versão 2.6: QR com o código do exemplar (lido pela câmera na alocação em lote e na auditoria)
  const qr = L.qr !== false && !!window.qrcode, qmm = Math.max(10, Math.min(18, h - 3, w * 0.38)).toFixed(1);
  return pages.map(pg => `<div class="lbl-page" style="padding:${L.mt}mm ${L.ml}mm;grid-template-columns:repeat(${L.cols},${w.toFixed(2)}mm);grid-template-rows:repeat(${L.rows},${h.toFixed(2)}mm);column-gap:${L.gx}mm;row-gap:${L.gy}mm">${pg.map(e => e ? `<div class="lbl-p${qr ? ' com-qr' : ''}">${qr ? `<div class="lbl-qr" style="width:${qmm}mm;height:${qmm}mm">${qrEtq(e.codigo)}</div>` : ''}<div class="lbl-tx"><div class="l1">Biblioteca Luzes de Aruanda</div><div class="l3">${e.codigo}</div><div class="l2">${esc(shortTitle(obra(e.obraId).titulo))}</div></div></div>` : '<div></div>').join('')}</div>`).join('');
}
VIEWS.etiquetas = {
  render() {
    const L = UI.lbl, cand = lblCandidates();
    const allSel = cand.length && cand.every(e => L.sel.has(e.id));
    return `<div class="page-head"><div><h1>Etiquetas</h1><p class="sub">Imprima uma folha de etiquetas com o código de cada exemplar para colar na contracapa ou na lombada. Na janela de impressão, escolha tamanho A4 e escala 100%.</p></div></div>
      <div class="labels-layout">
        <section class="panel"><div class="panel-head"><h2>1. Escolha os exemplares</h2><span class="small muted" id="pick-count">${L.sel.size} selecionados</span></div>
          <div class="seg">${[['pendentes', 'Sem etiqueta'], ['hoje', 'Cadastrados hoje'], ['obra', 'Por obra'], ['todas', 'Todos']].map(([k, l]) => `<button data-act="lblF" data-f="${k}" aria-pressed="${L.filtro === k}">${l}</button>`).join('')}</div>
          ${L.filtro === 'obra' ? `<div class="field"><label for="lbl-obra">Obra</label><select id="lbl-obra" data-ch="lblObra"><option value="">Escolha…</option>${[...S.obras].sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR')).map(o => `<option value="${o.id}" ${L.obraId === o.id ? 'selected' : ''}>${esc(o.titulo)}</option>`).join('')}</select></div>` : ''}
          ${cand.length ? `<label class="check"><input type="checkbox" data-ch="lblAll" ${allSel ? 'checked' : ''}> Selecionar todos (${cand.length})</label>
          <div class="pick-list">${cand.map(e => `<label class="pick"><input type="checkbox" data-ch="pick" data-id="${e.id}" ${L.sel.has(e.id) ? 'checked' : ''}><span class="pi"><b>${esc(obra(e.obraId).titulo)}</b><span class="mono small">${e.codigo}</span></span>${e.etiqueta ? '<span class="chip">Impressa</span>' : ''}</label>`).join('')}</div>`
          : '<div class="empty">Nenhum exemplar neste filtro.</div>'}
        </section>
        <section class="panel"><h2>2. Layout da folha</h2>
          <div class="fields">
            <div class="field full"><label for="lbl-preset">Modelo de folha</label><select id="lbl-preset" data-ch="lblPreset">${PRESETS.map(p => `<option value="${p.id}" ${L.preset === p.id ? 'selected' : ''}>${p.label}</option>`).join('')}</select></div>
            ${L.preset === 'custom' ? `<div class="field"><label for="lbl-cols">Colunas</label><input id="lbl-cols" type="number" min="1" max="5" value="${L.cols}" data-ch="lblCols"></div><div class="field"><label for="lbl-rows">Linhas</label><input id="lbl-rows" type="number" min="1" max="15" value="${L.rows}" data-ch="lblRows"></div>` : ''}
            <div class="field"><label for="lbl-mt">Margem superior (mm)</label><input id="lbl-mt" inputmode="decimal" value="${L.mt}" data-ch="lblMm" data-k="mt"></div>
            <div class="field"><label for="lbl-ml">Margem lateral (mm)</label><input id="lbl-ml" inputmode="decimal" value="${L.ml}" data-ch="lblMm" data-k="ml"></div>
            <div class="field"><label for="lbl-gx">Espaço entre colunas (mm)</label><input id="lbl-gx" inputmode="decimal" value="${L.gx}" data-ch="lblMm" data-k="gx"></div>
            <div class="field"><label for="lbl-gy">Espaço entre linhas (mm)</label><input id="lbl-gy" inputmode="decimal" value="${L.gy}" data-ch="lblMm" data-k="gy"></div>
            <label class="check field full"><input type="checkbox" data-ch="lblQr" ${L.qr !== false ? 'checked' : ''}> Com QR do código (para ler com a câmera)</label>
            <div class="field full"><label for="lbl-start">Começar na etiqueta nº</label><input id="lbl-start" type="number" min="1" max="${L.cols * L.rows}" value="${L.start}" data-ch="lblStart" style="max-width:120px"><span class="hint">Para aproveitar uma folha já usada em parte.</span></div>
          </div>
          <div id="sheet-area">${sheetHTML()}</div>
          <div class="form-actions"><button class="btn primary" data-act="lblPdf" ${L.sel.size ? '' : 'disabled'} id="btn-pdf">${ic('print')} Imprimir etiquetas</button></div>
        </section>
      </div>`;
  }
  , after() { if (UI.lbl && UI.lbl.qr !== false && !window.qrcode) carregaQRApp().then(() => { if ($('#sheet-area')) lblRefresh(); }).catch(() => { }); }
};

/* ---- Alertas ---- */
function mailHTML(m) {
  return `<div class="mail"><div class="mail-head"><span><b>De:</b> ${esc(S.config.assoc && S.config.assoc.nome ? 'Biblioteca Luzes de Aruanda' : 'Biblioteca')} (conta da biblioteca)</span><span><b>Para:</b> ${esc(m.to)}</span><span><b>Assunto:</b> ${esc(m.subject)}</span></div><div class="mail-body">${m.html}</div></div>`;
}
VIEWS.alertas = {
  render() {
    const cfg = S.config, r = UI.prev;
    const log = [...S.alertLog].sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 30);
    return `<div class="page-head"><div><h1>Alertas por e-mail</h1><p class="sub">A rotina roda sozinha todo dia às ${cfg.horario}. Os e-mails nunca mostram o CPF.</p></div></div>
      <section class="panel"><dl class="facts">
        <div><dt>Lembrete</dt><dd>${plural(cfg.antecedencia, 'dia', 'dias')} antes do vencimento</dd></div>
        <div><dt>Atraso</dt><dd>${cfg.repeticaoAtraso === 1 ? 'Todo dia' : `A cada ${cfg.repeticaoAtraso} dias`} enquanto não devolver</dd></div>
        <div><dt>Destinatários</dt><dd>O próprio usuário${cfg.resumoResp ? ' + resumo para o responsável' : ''}</dd></div>
        <div><dt>Responsável</dt><dd>${esc(cfg.emailResp)}</dd></div>
      </dl>${isAdmin() ? '<button class="btn sm ghost" data-act="go" data-v="configuracoes" style="justify-self:start">Alterar regras</button>' : ''}</section>
      <section class="panel"><div class="panel-head"><h2>E-mails de hoje</h2><div class="toolbar"><button class="btn" data-act="alertPrev">${ic('mail')} Ver prévia</button>${isAdmin() ? `<button class="btn primary" data-act="alertRun">Enviar agora</button>` : ''}</div></div>
        <p class="small muted">A prévia mostra o que a rotina enviaria agora, sem enviar nada. O mesmo e-mail não é reenviado no mesmo dia.</p>
        ${r ? `<div class="note ${r.emails.length ? 'info' : 'ok'}"><b>${r.enviados ? `${plural(r.enviados, 'e-mail enviado', 'e-mails enviados')} às ${r.ts.slice(11)}` : r.emails.length ? `${plural(r.emails.length, 'e-mail seria enviado', 'e-mails seriam enviados')}` : 'Nada novo para enviar hoje'}</b><span>${plural(r.ignorados, 'alerta já tinha sido enviado', 'alertas já tinham sido enviados')}.</span></div>
          ${r.emails.length ? `<div class="tabs">${r.emails.map((m, i) => `<button class="btn sm ${UI.mailTab === i ? 'primary' : ''}" data-act="mailTab" data-i="${i}">${m.kind === 'resumo' ? 'Resumo do responsável' : esc(m.nome.split(' ')[0])}</button>`).join('')}</div>${mailHTML(r.emails[UI.mailTab] || r.emails[0])}` : ''}` : ''}
      </section>
      <section class="panel"><h2>Log de envios</h2>
        ${log.length ? `<div class="table-wrap cards"><table><thead><tr><th>Data/hora</th><th>Empréstimo</th><th>Destinatário</th><th>Tipo</th><th>Resultado</th></tr></thead><tbody>
        ${log.map(a => { const l = a.loanId && S.emprestimos.find(x => x.id === a.loanId); const ex = l && exem(l.exId); return `<tr><td data-label="Data/hora" class="num">${fmtStamp(a.ts)}</td>
          <td data-label="Empréstimo">${l && ex ? `<div><div class="t">${esc(obra(ex.obraId).titulo)}</div><div class="s">${esc(user(l.userId).nome)}</div></div>` : '<span class="muted">—</span>'}</td>
          <td data-label="Destinatário" class="small">${esc(a.dest)}</td><td data-label="Tipo">${esc(a.tipo)}</td>
          <td data-label="Resultado"><div>${a.resultado === 'Enviado' ? pill('Enviado', 'ok') : pill('Falha', 'bad')}${a.erro ? `<div class="s">${esc(a.erro)}</div>` : ''}</div></td></tr>`; }).join('')}
        </tbody></table></div>` : '<div class="table-wrap"><div class="empty">Nenhum envio registrado ainda.</div></div>'}</section>`;
  }
};

/* ---- Ocorrências (avaria e extravio) ---- */
function ocRows(list, opt = {}) {
  if (!list.length) return `<div class="table-wrap"><div class="empty">${opt.empty || 'Nenhuma ocorrência.'}</div></div>`;
  return `<div class="table-wrap cards"><table><thead><tr><th>Usuário</th><th>Livro</th><th>Ocorrência</th><th>Reposição</th><th>Situação</th><th><span class="sr">Ações</span></th></tr></thead><tbody>
    ${list.map(o => { const u = user(o.userId) || {}, ex = exem(o.exId) || {}, ob = obra(ex.obraId) || {}, rp = S.operadores.find(x => x.email === o.registradaPor), qp = S.operadores.find(x => x.email === o.quitadaPor); return `<tr>
      <td class="lead" data-label="Usuário"><div class="t">${esc(u.nome || '')}</div><div class="s mono">${u.cpf ? showCPF(u.cpf) : ''}</div></td>
      <td class="lead" data-label="Livro"><div class="t">${esc(ob.titulo || '')}</div><div class="s mono">${ex.codigo || ''}</div></td>
      <td data-label="Ocorrência"><div>${pill(o.tipo === 'extravio' ? 'Extravio' : 'Avaria', o.tipo === 'extravio' ? 'bad' : 'warn')}<div class="s">${esc(o.descricao)}</div><div class="s">${fmtStamp(o.registradaEm)} · ${esc(rp ? rp.nome : o.registradaPor)}</div></div></td>
      <td data-label="Reposição"><div><b>${o.reposicao === 'livro' ? 'Livro novo' : fmtBRL(o.valor)}</b>${o.reposicao === 'livro' ? `<div class="s">ou taxa de ${fmtBRL(o.valor)}</div>` : ''}</div></td>
      <td data-label="Situação"><div>${pill(OC_LBL[o.status], OC_CLS[o.status])}${o.status !== 'pendente' ? `<div class="s">${fmtStamp(o.quitadaEm)} · ${esc(qp ? qp.nome : o.quitadaPor)}</div><div class="s">${esc(o.obsQuitacao)}</div>` : ''}</div></td>
      <td class="actions">${o.status === 'pendente' ? `<button class="btn sm primary" data-act="ocQuitar" data-id="${o.id}">Registrar quitação</button>${isAdmin() ? `<button class="btn sm ghost" data-act="ocCancelar" data-id="${o.id}">Cancelar</button>` : ''}` : ''}</td></tr>`; }).join('')}
  </tbody></table></div>`;
}
VIEWS.ocorrencias = {
  render() {
    const f = P.f || 'pendente';
    const c = s => s === 'todas' ? S.ocorrencias.length : S.ocorrencias.filter(o => o.status === s).length;
    const list = S.ocorrencias.filter(o => f === 'todas' || o.status === f).sort((a, b) => b.registradaEm.localeCompare(a.registradaEm));
    return `<div class="page-head"><div><h1>Ocorrências</h1><p class="sub">Avarias e extravios conforme o termo de responsabilidade. Quem tem ocorrência pendente fica sem novos empréstimos até regularizar.</p></div></div>
      <div class="seg" role="group" aria-label="Situação">${[['pendente', 'Pendentes'], ['quitada', 'Quitadas'], ['cancelada', 'Canceladas'], ['todas', 'Todas']].map(([k, l]) => `<button data-act="ocF" data-f="${k}" aria-pressed="${f === k}">${l}<span class="n">${c(k)}</span></button>`).join('')}</div>
      ${ocRows(list, { empty: f === 'pendente' ? 'Nenhuma ocorrência pendente.' : 'Nenhuma ocorrência com esse filtro.' })}
      <p class="small muted">Avarias são registradas na devolução. Extravios, nos detalhes do empréstimo.</p>`;
  }
};
/* ---- Administração ---- */
VIEWS.configuracoes = {
  admin: true,
  render() {
    const c = S.config;
    const num = (id, label, val, hint, min, max) => `<div class="field"><label for="${id}">${label}</label><input id="${id}" type="number" min="${min}" max="${max}" value="${val}"><span class="hint">${hint}</span></div>`;
    const assocs = S.usuarios.filter(u => u.assocId);
    return `<div class="page-head"><div><h1>Configurações</h1><p class="sub">Regras usadas no empréstimo e na rotina de alertas. Só administradores alteram.</p></div></div>
      <section class="panel"><div class="panel-head"><h2>Associados (Secretaria)</h2><button class="btn sm" data-act="usSincronizar">${ic('refresh')} Sincronizar agora</button></div>
        <p class="small muted">Todo associado tem cadastro de usuário, criado e atualizado a partir da Secretaria sempre que o sistema abre, a cada empréstimo e uma vez por dia. Desligados e falecidos ficam inativos; mensalidades acima da tolerância impedem novos empréstimos e renovações.</p>
        <p class="small"><b>${plural(assocs.length, 'associado', 'associados')}</b> · ${plural(assocs.filter(u => u.bloqueioAssoc).length, 'com mensalidades em atraso', 'com mensalidades em atraso')} · ${plural(assocs.filter(u => !u.email).length, 'sem e-mail', 'sem e-mail')}</p></section>
      <form class="panel form" data-form="config" novalidate>
        <fieldset><legend>Empréstimo</legend><div class="fields">
          ${num('c-prazo', 'Prazo padrão (dias)', c.prazo, 'Sugere a data de devolução.', 1, 120)}
          ${num('c-max', 'Máximo de exemplares por usuário', c.maxExemplares, 'Empréstimos simultâneos.', 1, 20)}
          ${num('c-renov', 'Renovações permitidas', c.renovacoes, '0 desativa a renovação.', 0, 5)}
          ${num('c-drenov', 'Dias por renovação', c.diasRenov, 'Somados ao vencimento atual (com atraso, contados a partir do dia da renovação).', 1, 120)}
          <div class="field"><label for="c-renatr">Renovar empréstimo atrasado</label><select id="c-renatr">${[['admin', 'Só o administrador'], ['operador', 'Qualquer operador'], ['nao', 'Não permitir']].map(([v, t]) => `<option value="${v}" ${(c.renovaAtraso || 'admin') === v ? 'selected' : ''}>${t}</option>`).join('')}</select><span class="hint">Pede o motivo e pode passar do limite de renovações.</span></div>
          ${num('c-dsol', 'Dias de separação (portal)', c.diasSolicitacao || 2, 'Quanto tempo o livro pedido pelo portal fica separado esperando confirmação.', 1, 15)}
          <div class="field full"><label class="check"><input type="checkbox" id="c-bloq" ${c.bloqueiaAtraso ? 'checked' : ''}> Bloquear novo empréstimo para quem está com livro atrasado</label></div>
          <div class="field full"><label class="check"><input type="checkbox" id="c-mesma" ${c.impedeMesmaObra ? 'checked' : ''}> Impedir duas cópias da mesma obra com o mesmo usuário</label></div>
        </div></fieldset>
        <fieldset><legend>Alertas</legend><div class="fields">
          ${num('c-ant', 'Antecedência do lembrete (dias)', c.antecedencia, 'Também define "vence em breve".', 0, 15)}
          ${num('c-rep', 'Repetir aviso de atraso a cada (dias)', c.repeticaoAtraso, '1 = todo dia.', 1, 30)}
          <div class="field"><label for="c-hora">Horário da rotina</label><input id="c-hora" type="time" value="${c.horario}"></div>
          <div class="field"><label for="c-resp">E-mail do responsável</label><input id="c-resp" type="email" value="${esc(c.emailResp)}"></div>
          <div class="field full"><label class="check"><input type="checkbox" id="c-resumo" ${c.resumoResp ? 'checked' : ''}> Enviar resumo diário para o responsável</label></div>
        </div></fieldset>
        <fieldset><legend>Dados da associação</legend><p class="small muted" style="margin-top:-6px">Aparecem no cabeçalho do protocolo impresso, junto com a logo. Campos vazios não são impressos.</p><div class="fields">
          <div class="field full"><label for="a-nome">Nome da associação</label><input id="a-nome" value="${esc((c.assoc || {}).nome || '')}"></div>
          <div class="field"><label for="a-cnpj">CNPJ</label><input id="a-cnpj" class="mono" inputmode="numeric" value="${esc(fmtCNPJ((c.assoc || {}).cnpj || ''))}" placeholder="00.000.000/0000-00"><span class="msg" id="m-acnpj"></span></div>
          <div class="field"><label for="a-tel">Telefone / WhatsApp</label><input id="a-tel" inputmode="tel" value="${esc((c.assoc || {}).telefone || '')}" placeholder="(54) 9 0000-0000"></div>
          <div class="field full"><label for="a-end">Endereço</label><input id="a-end" value="${esc((c.assoc || {}).endereco || '')}" placeholder="Rua, número, bairro, cidade/UF, CEP"></div>
          <div class="field"><label for="a-email">E-mail</label><input id="a-email" type="email" value="${esc((c.assoc || {}).email || '')}"><span class="msg" id="m-aemail"></span></div>
          <div class="field"><label for="a-site">Site ou rede social</label><input id="a-site" value="${esc((c.assoc || {}).site || '')}" placeholder="Ex.: @luzesdearuanda"></div>
        </div></fieldset>
        <fieldset><legend>Termo de responsabilidade</legend><div class="fields">
          <div class="field"><label for="c-taxa">Taxa de reposição ou manutenção (R$)</label><input id="c-taxa" type="number" min="0" step="0.01" value="${c.valorTaxa}"><span class="hint">Aparece no termo no lugar de {valor}.</span></div>
          <div class="field full"><label for="c-termo">Texto do termo</label><textarea id="c-termo" style="min-height:110px">${esc(c.termo)}</textarea><span class="hint">Mostrado no empréstimo. Cada empréstimo guarda o texto e o valor vigentes na data, então mudanças aqui não alteram empréstimos já feitos.</span></div>
        </div></fieldset>
        <div class="form-actions"><button class="btn primary">Salvar configurações</button></div>
      </form>
      ${modulosPortalHTML()}
      <section class="panel"><div class="panel-head"><h2>Transcrição de cantigas (Gemini)</h2>${pill(S.geminiOk ? 'ativada' : 'desativada', S.geminiOk ? 'ok' : 'mute')}</div>
        <p class="small muted">Para transcrever áudios e vídeos das cantigas, crie uma chave gratuita em <b>aistudio.google.com</b> (menu "Get API key"), entrando com a conta da biblioteca, e cole aqui. A chave fica guardada só no servidor. No plano gratuito o Google pode usar o conteúdo enviado para melhorar os serviços dele.</p>
        <div class="toolbar"><input id="c-gem" type="password" autocomplete="off" placeholder="${S.geminiOk ? 'Chave cadastrada (cole outra para trocar)' : 'Cole a chave (AQ.… ou AIza…)'}" style="flex:1 1 260px"><button class="btn primary" data-act="gemSalvar">Salvar chave</button>${S.geminiOk ? '<button class="btn ghost" data-act="gemRemover">Remover</button>' : ''}</div></section>
      <section class="panel"><div class="panel-head"><h2>Gêneros e siglas</h2><button class="btn sm primary" data-act="genNew">${ic('plus')} Novo gênero</button></div>
        <p class="small muted">A sigla entra no código da etiqueta (LIV-0042-<b>ESP</b>). Depois de usada, não muda; o nome pode ser corrigido.</p>
        <div class="table-wrap cards"><table><thead><tr><th>Sigla</th><th>Gênero</th><th>Obras</th><th>Exemplares</th><th><span class="sr">Ações</span></th></tr></thead><tbody>
        ${[...S.generos].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(g => { const no = S.obras.filter(o => o.genero === g.sigla).length, ne = S.exemplares.filter(e => e.codigo.endsWith('-' + g.sigla)).length; return `<tr>
          <td data-label="Sigla"><span class="chip mono">${g.sigla}</span></td><td data-label="Gênero"><b>${esc(g.nome)}</b></td><td data-label="Obras" class="num">${no}</td><td data-label="Exemplares" class="num">${ne}</td>
          <td class="actions"><button class="btn sm" data-act="genRename" data-s="${g.sigla}">Renomear</button>${no || ne ? '' : `<button class="btn sm danger" data-act="genDel" data-s="${g.sigla}">Excluir</button>`}</td></tr>`; }).join('')}
        </tbody></table></div></section>`;
  }
};
VIEWS.operadores = {
  admin: true,
  render() {
    return `<div class="page-head"><div><h1>Operadores</h1><p class="sub">Contas Google que podem entrar no app. Quem não está nesta lista vê a tela de acesso negado.</p></div></div>
      <div class="table-wrap cards"><table><thead><tr><th>Conta Google</th><th>Perfil</th><th>Situação</th><th>Último acesso</th><th><span class="sr">Ações</span></th></tr></thead><tbody>
      ${S.operadores.map((o, i) => { const self = o.email === S.session.email; return `<tr><td class="lead"><div class="t">${esc(o.nome)}${self ? ' <span class="chip">você</span>' : ''}</div><div class="s">${esc(o.email)}</div></td>
        <td data-label="Perfil">${o.perfil === 'Admin' ? '<span class="role">Admin</span>' : 'Operador'}</td><td data-label="Situação">${pill(o.status, o.status === 'Ativo' ? 'ok' : 'mute')}</td>
        <td data-label="Último acesso" class="num">${fmtStamp(o.ultimoAcesso)}</td>
        <td class="actions"><button class="btn sm" data-act="assAbrir" data-email="${esc(o.email)}">${o.assinatura ? 'Assinatura ✓' : 'Assinatura'}</button><button class="btn sm ${o.curimba ? 'primary' : ''}" data-act="opCurimba" data-email="${esc(o.email)}" title="Pode cadastrar cantigas">${o.curimba ? 'Curimba ✓' : 'Curimba'}</button>${self ? '' : `<button class="btn sm" data-act="opPerfil" data-i="${i}">${o.perfil === 'Admin' ? 'Tornar operador' : 'Tornar admin'}</button><button class="btn sm ${o.status === 'Ativo' ? 'danger' : ''}" data-act="opStatus" data-i="${i}">${o.status === 'Ativo' ? 'Inativar' : 'Reativar'}</button>`}</td></tr>`; }).join('')}
      </tbody></table></div>
      <form class="panel form" data-form="operador" novalidate><h2>Adicionar operador</h2><div class="fields">
        <div class="field"><label for="o-email">E-mail da conta Google <span class="req">*</span></label><input id="o-email" type="email" placeholder="nome@gmail.com"><span class="msg" id="m-oemail"></span></div>
        <div class="field"><label for="o-nome">Nome <span class="req">*</span></label><input id="o-nome"><span class="msg" id="m-onome"></span></div>
        <div class="field"><label for="o-perfil">Perfil</label><select id="o-perfil"><option>Operador</option><option>Admin</option></select><span class="hint">Admin gerencia operadores e configurações e vê o CPF completo.</span></div>
      </div><div class="form-actions"><button class="btn primary">${ic('plus')} Adicionar</button></div></form>`;
  }
};
VIEWS.atividades = {
  admin: true,
  render() {
    const q = norm(P.q || '');
    const list = S.atividades.filter(a => !q || norm(`${a.op} ${a.acao} ${a.det}`).includes(q)).slice(0, 60);
    return `<div class="page-head"><div><h1>Registro de atividades</h1><p class="sub">Quem fez o quê e quando: cadastros, empréstimos, devoluções, alterações e rotinas.</p></div></div>
      <div class="toolbar"><label class="search"><span class="sr">Buscar</span>${ic('search')}<input id="at-q" data-in="atQ" value="${esc(P.q || '')}" placeholder="Operador, ação ou detalhe"></label></div>
      <div class="table-wrap cards"><table><thead><tr><th>Data/hora</th><th>Operador</th><th>Ação</th><th>Detalhe</th></tr></thead><tbody>
      ${list.map(a => `<tr><td data-label="Data/hora" class="num">${fmtStamp(a.ts)}</td><td data-label="Operador" class="small">${esc(a.op)}</td><td data-label="Ação"><b>${esc(a.acao)}</b></td><td data-label="Detalhe">${esc(a.det)}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Nada encontrado.</td></tr>'}
      </tbody></table></div>`;
  }
};

/* ============ Modal, toast, impressão e arquivos ============ */
function openModal(html) { $('#modal-root').innerHTML = `<div class="overlay" data-act="overlay"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`; setTimeout(() => $('#modal-root .modal [autofocus], #modal-root .modal input, #modal-root .modal button')?.focus(), 30); }
function closeModal() { pararCamera(); const m = $('#modal-root'); if (m) m.innerHTML = ''; }
function toast(msg, kind = 'ok') { const d = document.createElement('div'); d.className = 'toast ' + kind; d.textContent = msg; $('#toasts').appendChild(d); setTimeout(() => d.remove(), kind === 'bad' ? 7000 : 4000); }
function copyText(t) {
  try { navigator.clipboard.writeText(t).then(() => toast(`Copiado: ${t}`), () => toast(`Não deu para copiar automaticamente. Selecione: ${t}`, 'bad')); }
  catch (e) { toast(`Não deu para copiar automaticamente. Selecione: ${t}`, 'bad'); }
}
// Imprime só o conteúdo informado (o navegador também oferece "Salvar como PDF")
function printHTML(html, cls, after) {
  const r = $('#print-root'); r.className = cls || ''; r.innerHTML = html;
  document.body.classList.add('printing');
  let done = false;
  const fim = () => { if (done) return; done = true; document.body.classList.remove('printing'); r.innerHTML = ''; window.removeEventListener('afterprint', fim); if (after) setTimeout(after, 100); };
  window.addEventListener('afterprint', fim);
  const imgs = [...r.querySelectorAll('img')];
  Promise.all(imgs.map(i => i.complete ? 1 : new Promise(res => { i.onload = i.onerror = res; }))).then(() => setTimeout(() => { window.print(); setTimeout(fim, 1000); }, 60));
}
function readAsBase64(blob) { return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = () => rej(new Error('Não foi possível ler o arquivo.')); fr.readAsDataURL(blob); }); }
// Reduz fotos grandes para facilitar o envio, mantendo o texto legível
function prepararImagem(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, 2200 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(b => {
        if (!b) { rej(new Error('Não foi possível processar a imagem.')); return; }
        const t = document.createElement('canvas'), kt = Math.min(1, 300 / Math.max(c.width, c.height)); t.width = Math.round(c.width * kt); t.height = Math.round(c.height * kt); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
        const usarOriginal = file.size <= b.size && /^image\/(jpeg|png)$/.test(file.type);
        res({ blob: usarOriginal ? file : b, tipo: usarOriginal ? file.type : 'image/jpeg', thumb: t.toDataURL('image/jpeg', 0.7), comprimida: !usarOriginal });
      }, 'image/jpeg', 0.82);
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Não foi possível abrir a imagem. Tente outro arquivo ou envie em PDF.')); };
    img.src = url;
  });
}
function termoBox(l, compact) {
  const est = l.estadoRetirada ? `<div><dt>Estado na retirada</dt><dd>${esc(l.estadoRetirada)}</dd></div>` : '<div><dt>Estado na retirada</dt><dd class="muted">Não informado</dd></div>';
  const pr = protRet(l);
  if (l.pendente) return `<dl class="facts">${est}</dl><div class="note warn"><b>Aguardando o protocolo assinado</b><span>Gerado em ${pr ? fmtStamp(pr.geradoEm) : '—'}. <button class="btn sm" data-act="go" data-v="protocolo" data-id="${pr ? pr.id : ''}">Abrir protocolo</button></span></div>`;
  const op = pr && S.operadores.find(o => o.email === pr.anexadoPor);
  return `<dl class="facts">${est}<div><dt>Protocolo assinado</dt><dd>${pr && pr.anexadoEm ? `anexado em ${fmtStamp(pr.anexadoEm)} · ${esc(op ? op.nome : pr.anexadoPor)}` : '—'}</dd></div><div><dt>Taxa prevista</dt><dd>${fmtBRL((l.termo && l.termo.valor) || 0)}</dd></div></dl>
    ${pr && pr.arquivoId ? `<div class="toolbar"><button class="btn sm" data-act="protView" data-id="${pr.id}">${ic('copy')} Ver protocolo assinado</button><button class="btn sm ghost" data-act="go" data-v="protocolo" data-id="${pr.id}">Ver documento gerado</button></div>` : ''}
    ${compact ? '' : `<div class="termo"><b>Termo assinado</b><p>${esc((l.termo && l.termo.texto) || '')}</p></div>`}`;
}
function loanSummaryFacts(l) {
  const u = user(l.userId), ex = exem(l.exId), o = obra(ex.obraId), st = loanSt(l);
  return `<dl class="facts"><div><dt>Usuário</dt><dd>${esc(u.nome)}</dd></div><div><dt>Livro</dt><dd>${esc(o.titulo)}</dd></div><div><dt>Código</dt><dd class="mono">${ex.codigo}</dd></div>
    <div><dt>Retirada</dt><dd>${fmtD(l.dataEmp)}</dd></div><div><dt>Vencimento</dt><dd>${fmtD(l.dataPrev)}</dd></div><div><dt>Situação</dt><dd>${pill(st.label, st.cls)} <span class="small muted">${st.note}</span></dd></div></dl>`;
}

/* ============ Leitor de código de barras (ISBN) ============ */
// Usa o leitor nativo do navegador (Chrome no Android). Onde não existe (iPhone, computador), carrega um leitor alternativo.
const BD_URL = 'https://cdn.jsdelivr.net/npm/barcode-detector@3.2.2/dist/es/ponyfill.js';
const SCAN = { stream: null, timer: 0, det: null, onRead: null, torch: false, aviso: 0 };
function podeEscanear() { return !!(window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia); }
function isbn13Valido(c) {
  if (!/^97[89]\d{10}$/.test(c)) return false;
  let s = 0; for (let i = 0; i < 12; i++) s += +c[i] * (i % 2 ? 3 : 1);
  return (10 - s % 10) % 10 === +c[12];
}
// Normaliza ISBN-10 ou ISBN-13 para ISBN-13 (só para comparar)
function isbnComoIsbn13(v) {
  const t = String(v || '').toUpperCase().replace(/[^0-9X]/g, '');
  if (t.length === 13) return t;
  if (t.length !== 10) return '';
  const b = '978' + t.slice(0, 9); let s = 0; for (let i = 0; i < 12; i++) s += +b[i] * (i % 2 ? 3 : 1);
  return b + ((10 - s % 10) % 10);
}
function obraPorIsbn(isbn) { const k = isbnComoIsbn13(isbn); return k ? S.obras.find(o => o.isbn && isbnComoIsbn13(o.isbn) === k) : null; }
async function detectorISBN() {
  if (SCAN.det) return SCAN.det;
  if ('BarcodeDetector' in window) {
    try { const f = await window.BarcodeDetector.getSupportedFormats(); if (f.includes('ean_13')) return (SCAN.det = new window.BarcodeDetector({ formats: ['ean_13'] })); } catch (e) { }
  }
  const m = await import(BD_URL);
  return (SCAN.det = new m.BarcodeDetector({ formats: ['ean_13'] }));
}
function scanStatus(txt, erro) { const st = $('#scan-st'); if (st) { st.textContent = txt; st.classList.toggle('err', !!erro); } }
function abrirLeitor(onRead) {
  if (!podeEscanear()) { toast('Este navegador não permite usar a câmera. Digite o ISBN.', 'bad'); return; }
  pararCamera(); SCAN.onRead = onRead; SCAN.aviso = 0;
  openModal(`<h2>Ler código de barras</h2>
    <p class="small muted">Aponte a câmera para o código de barras do ISBN, normalmente na contracapa. Ele começa com 978 ou 979.</p>
    <div class="scan-box"><video id="scan-video" playsinline muted autoplay></video><div class="scan-frame"><span class="scan-line"></span></div><div class="scan-status" id="scan-st" role="status">Abrindo a câmera…</div></div>
    <div class="scan-tools"><button type="button" class="btn sm" data-act="scanTorch" id="scan-torch" aria-pressed="false" hidden>${ic('flash')} Lanterna</button></div>
    <form class="inline" data-form="scanManual" novalidate><label class="sr" for="scan-man">Digitar o ISBN</label><input id="scan-man" inputmode="numeric" placeholder="Ou digite o ISBN" autocomplete="off"><button class="btn">Usar</button></form>
    <div class="modal-actions"><button type="button" class="btn" data-act="close">Cancelar</button></div>`);
  setTimeout(() => { if (document.activeElement && document.activeElement.id === 'scan-man') document.activeElement.blur(); }, 60);
  iniciarCamera();
}
async function iniciarCamera() {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
  } catch (e) {
    const n = e && e.name;
    scanStatus(n === 'NotAllowedError' ? 'A câmera está bloqueada para este site. No Chrome, toque no ícone ao lado do endereço → Permissões → Câmera → Permitir. Depois tente de novo.'
      : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'Nenhuma câmera encontrada neste aparelho. Digite o ISBN abaixo.'
        : n === 'NotReadableError' ? 'A câmera está sendo usada por outro aplicativo. Feche-o e tente de novo.'
          : 'Não foi possível abrir a câmera. Digite o ISBN abaixo.', true);
    return;
  }
  const v = $('#scan-video');
  if (!v) { stream.getTracks().forEach(t => t.stop()); return; } // a janela foi fechada enquanto a câmera abria
  SCAN.stream = stream; v.srcObject = stream;
  try { await v.play(); } catch (e) { }
  const track = stream.getVideoTracks()[0], cap = track && track.getCapabilities ? track.getCapabilities() : {};
  if (cap.focusMode && cap.focusMode.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => { });
  if (cap.torch && $('#scan-torch')) $('#scan-torch').hidden = false;
  let det;
  try { if (!SCAN.det) scanStatus('Carregando o leitor…'); det = await detectorISBN(); }
  catch (e) { scanStatus('Não foi possível carregar o leitor de código de barras. Confira a internet ou digite o ISBN abaixo.', true); return; }
  if (SCAN.stream !== stream) return;
  scanStatus('Procurando o código…');
  lerQuadro(det, stream);
}
function lerQuadro(det, stream) {
  const v = $('#scan-video');
  if (SCAN.stream !== stream || !v) return;
  const prox = () => { if (SCAN.stream === stream) SCAN.timer = setTimeout(() => lerQuadro(det, stream), 120); };
  if (v.readyState < 2 || !v.videoWidth) { prox(); return; }
  det.detect(v).then(cods => {
    if (SCAN.stream !== stream) return;
    for (const c of cods) {
      const val = digits(c.rawValue);
      if (isbn13Valido(val)) { leituraOk(val); return; }
      if (val.length >= 8 && Date.now() - SCAN.aviso > 2500) { SCAN.aviso = Date.now(); scanStatus(`O código ${val} não é um ISBN. Procure o código que começa com 978 ou 979.`); }
    }
    prox();
  }, prox);
}
function bip() {
  try {
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    const ctx = new A(), o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 1200; g.gain.value = 0.08; o.connect(g); g.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + 0.09); o.onended = () => ctx.close();
  } catch (e) { }
}
function leituraOk(isbn) {
  const cb = SCAN.onRead;
  try { if (navigator.vibrate) navigator.vibrate(60); } catch (e) { }
  bip(); closeModal();
  if (cb) cb(isbn);
}
function pararCamera() {
  clearTimeout(SCAN.timer); SCAN.timer = 0;
  if (SCAN.stream) SCAN.stream.getTracks().forEach(t => t.stop());
  SCAN.stream = null; SCAN.torch = false;
}
// Livro já cadastrado: oferece abrir a obra para adicionar exemplar
function avisoIsbnCadastrado(o) {
  const s = exSummary(o.id);
  openModal(`<h2>Este ISBN já está cadastrado</h2>
    <div class="result"><span class="big">${esc(o.titulo)}</span><span class="small">${esc(o.autor)} · ${esc(o.editora)} · ${o.ano || 's.d.'} · ISBN ${esc(o.isbn)}</span><span class="small muted">${plural(s.total, 'exemplar', 'exemplares')} · ${s.txt}</span></div>
    <p>Se for mais uma cópia deste livro, abra a obra e use <b>Adicionar exemplar</b>.</p>
    <div class="modal-actions"><button class="btn" data-act="close">Fechar</button><button class="btn primary" data-act="scanAbrirObra" data-id="${o.id}">Abrir a obra</button></div>`);
}

/* ============ Ações ============ */
const ACT = {
  go(t) { const { v, act, ...rest } = t.dataset; go(v, rest); },
  menu() { UI.menu = true; render(); },
  menuClose() { UI.menu = false; render(); },
  overlay(t, e) { if (e.target === t) closeModal(); },
  close() { closeModal(); },
  refresh() { ACS.resumo = null; ACS.resumoPedido = 0; ACS.leitor = {}; if (VIEW === 'acessos') ACS.dados = null; boot(true).then(ok => { if (ok) toast('Dados atualizados'); }); },
  copy(t, e) { e.stopPropagation(); copyText(t.dataset.txt); },
  retryBoot() { boot(); },
  loginReset() { setToken(''); S = null; UI.login = 'start'; UI.loginMsg = ''; render(); },
  logout() { setToken(''); S = null; UI.login = 'start'; UI.loginMsg = ''; UI.menu = false; closeModal(); try { google.accounts.id.disableAutoSelect(); } catch (e) { } render(); },

  /* Catálogo */
  addEx(t) {
    const o = obra(t.dataset.id), last = S.exemplares.filter(e => e.obraId === o.id).pop();
    openModal(`<h2>Adicionar exemplar</h2><p class="muted">${esc(o.titulo)}: cada novo exemplar recebe o próximo número do acervo com a sigla ${esc(o.genero)}. Os dados da obra são reaproveitados.</p>
      <div class="fields"><div class="field"><label for="m-qtd">Quantidade</label><input id="m-qtd" type="number" min="1" max="50" value="1"></div>
      <div class="field"><label for="m-local">Localização</label><input id="m-local" value="${esc(last ? last.local : '')}"></div></div>
      <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn primary" data-act="addExConfirm" data-id="${o.id}">Adicionar e gerar códigos</button></div>`);
  },
  addExConfirm(t) {
    const q = Math.min(50, Math.max(1, parseInt($('#m-qtd').value) || 1)), loc = $('#m-local').value.trim();
    run(async () => { const r = await api('exemplar.adicionar', { obraId: t.dataset.id, qtd: q, local: loc }); closeModal(); go('obraSalva', { id: r.obraId, ids: r.exIds.join(','), added: '1' }); });
  },
  exStatus(t) {
    const ex = exem(t.dataset.id), to = t.dataset.to, o = obra(ex.obraId);
    const txt = to === 'Baixado' ? 'Dar baixa retira o exemplar do acervo (perda, dano sem reparo, doação). O histórico é mantido.' : to === 'Em manutenção' ? 'O exemplar fica indisponível para empréstimo até ser disponibilizado de novo.' : 'O exemplar volta a ficar disponível para empréstimo.';
    openModal(`<h2>${to === 'Baixado' ? 'Dar baixa no exemplar' : to === 'Em manutenção' ? 'Enviar para manutenção' : 'Disponibilizar exemplar'}</h2>
      <p>${esc(o.titulo)} · <span class="mono">${ex.codigo}</span></p><p class="muted small">${txt}</p>
      ${to !== 'Disponível' ? `<div class="field"><label for="m-exobs">Motivo</label><input id="m-exobs" placeholder="${to === 'Baixado' ? 'Ex.: extraviado' : 'Ex.: capa solta'}"></div>` : ''}
      <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn ${to === 'Baixado' ? 'danger' : 'primary'}" data-act="exStatusConfirm" data-id="${ex.id}" data-to="${to}">Confirmar</button></div>`);
  },
  exStatusConfirm(t) {
    const to = t.dataset.to;
    run(async () => { await api('exemplar.status', { exId: t.dataset.id, to, obs: $('#m-exobs') ? $('#m-exobs').value.trim() : '' }); closeModal(); render(); toast(`Exemplar ${to.toLowerCase()}`); });
  },
  async gbIsbn() {
    const isbn = $('#f-isbn').value.toUpperCase().replace(/[^0-9X]/g, ''); const m = $('#m-isbn');
    if (!/^\d{13}$/.test(isbn) && !/^\d{9}[\dX]$/.test(isbn)) { m.textContent = 'ISBN deve ter 10 ou 13 dígitos.'; return; }
    m.textContent = ''; $('#gb-note').innerHTML = '<p class="small muted">Buscando os dados do livro…</p>';
    const { res, falhas, total } = await buscarIsbn(isbn);
    if (!$('#gb-note')) return;
    if (res) fillFromGB(res);
    else if (falhas === total) $('#gb-note').innerHTML = '<div class="note warn"><b>Não foi possível consultar as bases de livros agora</b><span>Confira a internet e tente de novo, ou preencha os dados manualmente.</span></div>';
    else $('#gb-note').innerHTML = '<div class="note warn"><b>Nenhuma base de livros encontrou este ISBN</b><span>Confira os números ou preencha os dados manualmente.</span></div>';
  },
  async gbSearch() {
    const q = $('#f-gbq').value.trim(); const box = $('#gb-res');
    if (q.length < 3) { box.innerHTML = '<span class="small muted">Digite ao menos 3 letras.</span>'; return; }
    box.innerHTML = '<span class="small muted">Buscando…</span>';
    let lista = null;
    try { lista = await gbFetch(q); } catch (e) { }
    if (!lista || !lista.length) { try { const ol = await openLibBusca(q); if (ol.length || !lista) lista = ol; } catch (e) { } }
    if (!lista) { box.innerHTML = '<span class="small muted">Não foi possível consultar as bases de livros agora.</span>'; return; }
    UI.gb = lista;
    box.innerHTML = UI.gb.length ? UI.gb.map((b, i) => `<button type="button" class="account" data-act="gbPick" data-i="${i}"><span class="who"><b>${esc(b.titulo)}</b><span>${esc(b.autor || 'Autor não informado')}${b.editora ? ' · ' + esc(b.editora) : ''}${b.ano ? ' · ' + esc(b.ano) : b.anoOriginal ? ' · 1ª publicação ' + esc(b.anoOriginal) : ''}${b.isbn ? ` · ISBN ${esc(b.isbn)}` : ''}</span></span></button>`).join('') : '<span class="small muted">Nenhum resultado. Preencha os dados manualmente.</span>';
  },
  gbPick(t) { fillFromGB(UI.gb[+t.dataset.i]); $('#gb-res').innerHTML = ''; },
  scanCat() {
    abrirLeitor(isbn => {
      const o = obraPorIsbn(isbn);
      if (o) { go('obra', { id: o.id }); toast(`ISBN ${isbn} já cadastrado: ${o.titulo}`); }
      else { go('obraForm', { isbn }); toast(`ISBN ${isbn} lido. Ele ainda não está no catálogo.`); }
    });
  },
  scanIsbnForm() {
    const editId = P.id || '';
    abrirLeitor(isbn => {
      const i = $('#f-isbn'); if (!i) return;
      i.value = isbn; fieldErr('isbn', '');
      const o = obraPorIsbn(isbn);
      if (o && o.id !== editId) { avisoIsbnCadastrado(o); return; }
      ACT.gbIsbn();
    });
  },
  scanAbrirObra(t) { closeModal(); go('obra', { id: t.dataset.id }); },
  scanTorch(t) {
    const tr = SCAN.stream && SCAN.stream.getVideoTracks()[0]; if (!tr) return;
    const on = !SCAN.torch;
    tr.applyConstraints({ advanced: [{ torch: on }] }).then(() => { SCAN.torch = on; t.setAttribute('aria-pressed', String(on)); t.classList.toggle('primary', on); }, () => toast('Não foi possível ligar a lanterna.', 'bad'));
  },
  dupAdd(t) {
    const p = UI.pendingObra;
    run(async () => { const r = await api('exemplar.adicionar', { obraId: t.dataset.id, qtd: p.qtd, local: p.local }); closeModal(); go('obraSalva', { id: r.obraId, ids: r.exIds.join(','), added: '1' }); });
  },
  dupNew() { closeModal(); salvarObra({ ...UI.pendingObra, forcarNova: true }); },
  exFix(t) {
    const ex = exem(t.dataset.id), sig = ex.codigo.slice(-3);
    openModal(`<h2>Corrigir sigla do código</h2><p>${esc(obra(ex.obraId).titulo)} · <span class="mono">${ex.codigo}</span></p>
      <p class="muted small">Use só quando a etiqueta saiu com o gênero errado. O número ${fmtNum(ex.num)} e o histórico de empréstimos são mantidos. A etiqueta volta para "pendente" para ser reimpressa.</p>
      <div class="field"><label for="m-fixgen">Nova sigla</label><select id="m-fixgen">${[...S.generos].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(g => `<option value="${g.sigla}" ${g.sigla === sig ? 'selected' : ''}>${esc(g.nome)} (${g.sigla})</option>`).join('')}</select></div>
      <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn primary" data-act="exFixConfirm" data-id="${ex.id}">Corrigir código</button></div>`);
  },
  exFixConfirm(t) {
    run(async () => { await api('exemplar.corrigirSigla', { exId: t.dataset.id, sigla: $('#m-fixgen').value }); closeModal(); render(); toast(`Código corrigido para ${exem(t.dataset.id).codigo}. Reimprima a etiqueta.`); });
  },
  genNew() {
    openModal(`<h2>Novo gênero</h2><p class="muted small">A sigla tem 3 letras e entra no código da etiqueta. Depois de usada, ela não muda.</p>
      <div class="fields"><div class="field"><label for="m-gnome">Nome</label><input id="m-gnome" placeholder="Ex.: Mitologia"></div>
      <div class="field"><label for="m-gsig">Sigla (3 letras)</label><input id="m-gsig" class="mono" maxlength="3" placeholder="MIT" style="text-transform:uppercase"></div></div>
      <span class="msg" id="m-gerr" style="color:var(--bad);font-weight:600"></span>
      <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn primary" data-act="genSave">Criar gênero</button></div>`);
  },
  genSave() {
    const nome = $('#m-gnome').value.trim(), sig = norm($('#m-gsig').value).replace(/[^a-z]/g, '').toUpperCase();
    const err = !nome ? 'Informe o nome.' : sig.length !== 3 ? 'A sigla precisa ter exatamente 3 letras.' : genero(sig) ? `A sigla ${sig} já é de "${generoNome(sig)}".` : S.generos.some(g => norm(g.nome) === norm(nome)) ? 'Já existe um gênero com esse nome.' : '';
    if (err) { $('#m-gerr').textContent = err; return; }
    run(async () => {
      await api('genero.salvar', { novo: true, sigla: sig, nome }); closeModal();
      const sel = $('#f-genero');
      if (sel && VIEWS[VIEW] === VIEWS.obraForm) { const op = document.createElement('option'); op.value = sig; op.textContent = `${nome} (${sig})`; sel.appendChild(op); sel.value = sig; CHG.obraGen(sel); }
      else render();
      toast(`Gênero ${nome} (${sig}) criado`);
    });
  },
  genRename(t) {
    const g = genero(t.dataset.s);
    openModal(`<h2>Renomear gênero</h2><p class="muted small">A sigla <b class="mono">${g.sigla}</b> continua a mesma, porque já pode estar impressa em etiquetas.</p>
      <div class="field"><label for="m-gren">Nome</label><input id="m-gren" value="${esc(g.nome)}"></div>
      <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn primary" data-act="genRenameOk" data-s="${g.sigla}">Salvar</button></div>`);
  },
  genRenameOk(t) { const n = $('#m-gren').value.trim(); if (!n) return; run(async () => { await api('genero.salvar', { sigla: t.dataset.s, nome: n }); closeModal(); render(); }); },
  genDel(t) { run(async () => { const r = await api('genero.excluir', { sigla: t.dataset.s }); S.generos = S.generos.filter(g => g.sigla !== r.removido); render(); toast('Gênero excluído'); }); },

  /* Usuários */
  usSt(t) { P.st = t.dataset.st; render(); },
  loanPick(t) { const d = UI.draft; d.userId = t.dataset.id; d.choices = null; d.userMsg = ''; d.foco = '#l-hash'; render(); },
  loanTroca() { const d = UI.draft; d.userId = null; d.userChecked = false; d.cpf = ''; d.foco = '#l-cpf'; render(); },
  loanDel(t) { UI.draft.itens.splice(+t.dataset.k, 1); UI.draft.foco = '#l-hash'; render(); },
  loanEst(t) { const it = UI.draft.itens[+t.dataset.k]; if (it) { it.estado = t.dataset.e; if (it.estado === 'Bom') it.obs = ''; } render(); },
  loanPrazo(t) { const d = UI.draft; d.dataPrev = addDays(d.dataEmp, +t.dataset.n); render(); },
  loanAddSep(t) { const ex = exem(t.dataset.id); if (!ex) return; const r = loanAdd(ex.codigo); UI.draft.exMsg = r.ok ? '' : r.msg; render(); },
  loanCam() {
    const d = UI.draft;
    WMS.leitorLivre({ titulo: 'Ler os livros', placeholder: 'Nº da etiqueta ou ISBN', dica: 'Leia a etiqueta (ou o código de barras do ISBN) de cada livro. Toque em Concluir no fim.', pronto: 'Leia a etiqueta do livro.',
      painel: () => `<p class="small"><b>${plural(d.itens.length, 'livro', 'livros')}</b> na lista${d.itens.length ? ': ' + d.itens.map(i => `<span class="hash">${(exem(i.exId) || {}).codigo}</span>`).join(' ') : ''}</p>`,
      onRead(txt) { const r = loanAdd(txt); return { tipo: r.ok ? 'ok' : 'bad', msg: r.msg }; },
      fim() { closeModal(); d.exMsg = ''; render(); } });
  },
  usSincronizar() {
    run(async () => { const r = await api('usuarios.sincronizar', {}, { msg: 'Buscando o cadastro da Secretaria…' }); await boot(true); toast(`Secretaria: ${plural(r.novos, 'novo cadastro', 'novos cadastros')}, ${plural(r.atualizados, 'atualizado', 'atualizados')}`); });
  },
  usStatus(t) {
    const u = user(t.dataset.id), to = t.dataset.to;
    openModal(`<h2>${to === 'Bloqueado' ? 'Bloquear usuário' : to === 'Inativo' ? 'Inativar usuário' : 'Reativar usuário'}</h2><p><b>${esc(u.nome)}</b></p>
      <p class="muted small">${to === 'Ativo' ? 'A pessoa volta a poder retirar livros.' : 'A pessoa deixa de poder retirar livros. O cadastro e o histórico são mantidos.'}</p>
      ${to !== 'Ativo' ? `<div class="field"><label for="m-usobs">Motivo</label><input id="m-usobs"></div>` : ''}
      <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn ${to === 'Bloqueado' ? 'danger' : 'primary'}" data-act="usStatusConfirm" data-id="${u.id}" data-to="${to}">Confirmar</button></div>`);
  },
  cadAprovar(t) { run(async () => { await api('usuario.aprovar', { id: t.dataset.id }, { msg: 'Aprovando…' }); render(); toast('Cadastro aprovado. A pessoa recebeu um e-mail.'); }); },
  cadRecusar(t) {
    const u = user(t.dataset.id);
    openModal(`<h2>Recusar cadastro</h2><p><b>${esc(u.nome)}</b></p><p class="muted small">O cadastro fica inativo e a pessoa recebe o motivo por e-mail.</p>
      <div class="field"><label for="m-cadmot">Motivo <span class="req">*</span></label><textarea id="m-cadmot" maxlength="300" placeholder="Ex.: os dados informados não conferem."></textarea></div>
      <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn danger" data-act="cadRecusarOk" data-id="${u.id}">Recusar cadastro</button></div>`);
  },
  cadRecusarOk(t) { const m = $('#m-cadmot').value.trim(); if (!m) { toast('Informe o motivo.', 'bad'); $('#m-cadmot').focus(); return; } run(async () => { await api('usuario.recusar', { id: t.dataset.id, motivo: m }, { msg: 'Recusando…' }); closeModal(); render(); toast('Cadastro recusado'); }); },
  cadPendVer() { go('usuarios', { st: 'Aguardando' }); },
  usStatusConfirm(t) {
    const to = t.dataset.to;
    run(async () => { await api('usuario.status', { id: t.dataset.id, to, obs: $('#m-usobs') ? $('#m-usobs').value.trim() : '' }); closeModal(); render(); toast(`Usuário ${to.toLowerCase()}`); });
  },

  /* Empréstimo */
  fillHash(t) { const r = loanAdd(t.dataset.h); UI.draft.exMsg = r.ok ? '' : r.msg; render(); },
  confirmLoan() {
    const d = UI.draft; const s = loanState();
    if (!s.ok) { d.err = 'Os dados mudaram. Confira a pessoa e os livros.'; render(); return; }
    const estados = {}; d.itens.forEach(i => { estados[i.exId] = { estado: i.estado, obs: (i.obs || '').trim() }; });
    run(async () => {
      try { const r = await api('emprestimo.criar', { userId: d.userId, exIds: d.itens.map(i => i.exId), estados, dataEmp: d.dataEmp, dataPrev: d.dataPrev }, { msg: 'Gerando protocolo…' }); go('protocolo', { id: r.protocoloId }); envioAuto(r.protocoloId); }
      catch (e) { if (e.code === 'VALIDATION') { d.err = e.message; render(); } else throw e; }
    });
  },

  /* Protocolos */
  protPrint() { const pr = protocolo(UI.prot.id); printHTML(protocoloDoc(pr), 'doc-print', () => { UI.prot.printed = true; render(); }); },
  protClear() { UI.prot.file = null; const i = $('#prot-file'); if (i) i.value = ''; protRefresh(); },
  protAttach(t) {
    const pr = protocolo(t.dataset.id); if (!pr || pr.status !== 'pendente') return;
    if (!UI.prot.file || !UI.prot.ok) { toast('Anexe o protocolo assinado e confirme a conferência.', 'bad'); return; }
    const f = UI.prot.file;
    run(async () => {
      const base64 = await readAsBase64(f.blob);
      const r = await api('protocolo.anexar', { protocoloId: pr.id, arquivo: { nome: f.nome, tipo: f.tipo, base64 } }, { msg: 'Enviando protocolo assinado…' });
      UI.prot = null;
      if (pr.tipo === 'retirada') go('emprestimoOk', { id: r.loanId });
      else { const l = S.emprestimos.find(x => x.id === r.loanId); toast(`Renovado até ${fmtD(l.dataPrev)}`); go('emprestados', { f: 'ativos' }); }
    });
  },
  protCancel(t) {
    const pr = protocolo(t.dataset.id), ren = pr.tipo === 'renovacao';
    openModal(`<h2>${ren ? 'Cancelar renovação?' : 'Cancelar empréstimo?'}</h2><p class="muted">O protocolo ${pr.id} é descartado${ren ? ' e o vencimento continua o mesmo.' : ' e o exemplar volta a ficar disponível. Use quando a pessoa desistir ou não assinar.'}</p>
      <div class="modal-actions"><button class="btn" data-act="close">Voltar</button><button class="btn danger" data-act="protCancelOk" data-id="${pr.id}">${ren ? 'Cancelar renovação' : 'Cancelar empréstimo'}</button></div>`);
  },
  protCancelOk(t) {
    run(async () => { const r = await api('protocolo.cancelar', { protocoloId: t.dataset.id }); UI.prot = null; closeModal(); go('emprestados', { f: 'ativos' }); toast(r.cancelado ? 'Empréstimo cancelado. Exemplar disponível.' : 'Renovação cancelada.'); });
  },
  protView(t) {
    run(async () => {
      const a = await api('protocolo.arquivo', { protocoloId: t.dataset.id }, { msg: 'Abrindo documento…' });
      const bin = atob(a.base64), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([bytes], { type: a.tipo }));
      openModal(`<h2>Protocolo assinado</h2><p class="small muted">${esc(a.nome)}</p>
        ${/^image\//.test(a.tipo) ? `<img src="${url}" alt="Protocolo assinado" style="width:100%;border:1px solid var(--line);border-radius:8px">` : `<div class="note"><span>Documento em PDF.</span></div>`}
        <div class="modal-actions"><a class="btn" href="${url}" target="_blank" rel="noopener">Abrir em nova aba</a><button class="btn primary" data-act="close">Fechar</button></div>`);
    });
  },

  /* Consulta e devolução */
  empF(t) { P.f = t.dataset.f; P.p = 1; render(); },
  page(t) { P.p = +t.dataset.p; $('#emp-res').innerHTML = empResults(); },
  devolver(t) {
    const l = S.emprestimos.find(x => x.id === t.dataset.id);
    const valor = (l.termo && l.termo.valor) || S.config.valorTaxa;
    const ex = exem(l.exId), est0 = ['Bom', 'Desgastado', 'Danificado'].find(e => String(l.estadoRetirada || '').startsWith(e)) || ex.estado || 'Bom';
    UI.devEst = est0 === 'Danificado' ? 'Danificado' : est0;
    openModal(`<h2>Registrar devolução</h2>${loanSummaryFacts(l)}${termoBox(l, true)}
      <div class="field"><label for="m-dev">Data da devolução</label><input id="m-dev" type="date" value="${TODAY()}" min="${l.dataEmp}" max="${TODAY()}"></div>
      <div class="field"><span class="lbl">Estado físico do livro</span><div class="seg" role="group" aria-label="Estado físico" id="m-devest">${['Bom', 'Desgastado', 'Danificado'].map(e => `<button type="button" data-act="devEst" data-e="${e}" aria-pressed="${UI.devEst === e}">${e}</button>`).join('')}</div>
        <span class="hint">Na retirada: ${esc(l.estadoRetirada || 'não informado')}.</span><input id="m-devestobs" class="ln-obs" placeholder="O que mudou? (opcional)" style="margin-top:6px"></div>
      <fieldset><legend style="font-size:.95rem">Estado do livro</legend>
        <label class="check"><input type="radio" name="m-cond" value="ok" data-ch="devCond" checked> Em bom estado</label>
        <label class="check"><input type="radio" name="m-cond" value="manutencao" data-ch="devCond"> Precisa de manutenção (sem cobrança)</label>
        <label class="check"><input type="radio" name="m-cond" value="avaria" data-ch="devCond"> Avariado: gera cobrança conforme o termo</label></fieldset>
      <div id="m-avaria" hidden class="termo">
        <div class="field"><label for="m-avdesc">Descreva a avaria <span class="req">*</span></label><input id="m-avdesc" placeholder="Ex.: páginas molhadas, capa rasgada"></div>
        <label class="check"><input type="radio" name="m-rep" value="taxa" checked> Taxa de ${fmtBRL(valor)}</label>
        <label class="check"><input type="radio" name="m-rep" value="livro"> Repor com um livro novo</label>
        <label class="check"><input type="checkbox" id="m-semrep"> Sem conserto: dar baixa no exemplar</label>
        <span class="small muted">A pessoa fica sem novos empréstimos até a ocorrência ser quitada.</span></div>
      <div class="field"><label for="m-devobs">Observações</label><input id="m-devobs" placeholder="Opcional"></div>
      <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn primary" data-act="devConfirm" data-id="${l.id}">${ic('check')} Confirmar devolução</button></div>`);
  },
  devConfirm(t) {
    const cond = (document.querySelector('input[name="m-cond"]:checked') || {}).value || 'ok';
    const p = { loanId: t.dataset.id, dataDev: $('#m-dev').value, condicao: cond, obs: $('#m-devobs').value.trim(), estado: UI.devEst || '', estadoObs: ($('#m-devestobs') || {}).value || '' };
    if (cond === 'avaria') { p.descricao = $('#m-avdesc').value.trim(); p.reposicao = (document.querySelector('input[name="m-rep"]:checked') || {}).value; p.semReparo = $('#m-semrep').checked; if (!p.descricao) { toast('Descreva a avaria.', 'bad'); $('#m-avdesc').focus(); return; } }
    const exId = (S.emprestimos.find(x => x.id === p.loanId) || {}).exId;
    run(async () => { const rr = await api('emprestimo.devolver', p); closeModal(); render(); if (rr && rr.separadoPara) { avisoSeparado(exId, rr.separadoPara); return; } toast(cond === 'avaria' ? 'Devolução registrada com ocorrência de avaria.' : cond === 'manutencao' ? 'Devolução registrada. Exemplar enviado para manutenção.' : 'Devolução registrada. Exemplar disponível.');
      if (cond === 'ok' && exId && window.WMS) WMS.guardar(exId); }); // versão 2.6: mostra onde guardar o livro
  },
  devEst(t) { UI.devEst = t.dataset.e; document.querySelectorAll('#m-devest button').forEach(b => b.setAttribute('aria-pressed', b.dataset.e === UI.devEst)); if (UI.devEst === 'Danificado') { const r = document.querySelector('input[name="m-cond"][value="manutencao"]'); if (r && document.querySelector('input[name="m-cond"]:checked').value === 'ok') { r.checked = true; CHG.devCond && CHG.devCond(r); } } },
  renovar(t) {
    const l = S.emprestimos.find(x => x.id === t.dataset.id), r = renewBlocks(l);
    const atraso = loanSt(l).code === 'atrasado', nova = addDays(atraso ? TODAY() : l.dataPrev, S.config.diasRenov);
    openModal(`<h2>Renovar empréstimo</h2>${loanSummaryFacts(l)}
      ${r.length ? `<div class="note bad"><b>Não é possível renovar</b><ul>${r.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div><div class="modal-actions"><button class="btn" data-act="close">Fechar</button></div>`
        : `<div class="note info"><b>Novo vencimento: ${fmtD(nova)}</b><span>${atraso ? `${S.config.diasRenov} dias a partir de hoje (o empréstimo está ${loanSt(l).note}).` : `Mais ${S.config.diasRenov} dias.`} Renovações usadas: ${l.renovacoes} de ${S.config.renovacoes}${atraso && l.renovacoes >= S.config.renovacoes ? ' (com atraso, pode passar do limite)' : ''}.</span></div>
           ${atraso ? `<div class="field"><label for="m-renmot">Motivo da renovação com atraso <span class="req">*</span></label><input id="m-renmot" maxlength="300" placeholder="Ex.: leitora adoeceu e não pôde vir"><span class="hint">Fica registrado no protocolo e no histórico.</span></div>` : ''}
           <p class="small muted">Será gerado um protocolo de renovação para a pessoa assinar. A nova data só vale depois que o documento assinado for anexado.</p>
           <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn primary" data-act="renConfirm" data-id="${l.id}">Gerar protocolo de renovação</button></div>`}`);
  },
  renConfirm(t) { const m = $('#m-renmot'); if (m && !m.value.trim()) { toast('Informe o motivo da renovação com atraso.', 'bad'); m.focus(); return; } run(async () => { const r = await api('emprestimo.renovar', { loanId: t.dataset.id, motivo: m ? m.value.trim() : '' }, { msg: 'Gerando protocolo…' }); closeModal(); go('protocolo', { id: r.protocoloId }); envioAuto(r.protocoloId); }); },
  detalhe(t) {
    const l = S.emprestimos.find(x => x.id === t.dataset.id);
    const al = S.alertLog.filter(a => a.loanId === l.id).sort((a, b) => b.ts.localeCompare(a.ts));
    const op = S.operadores.find(o => o.email === l.operador);
    const prs = protsOf(l), ocs = S.ocorrencias.filter(o => o.loanId === l.id);
    openModal(`<h2>Detalhes do empréstimo</h2>${loanSummaryFacts(l)}
      <dl class="facts"><div><dt>Registro</dt><dd class="mono small">${l.id}</dd></div><div><dt>Operador</dt><dd>${esc(op ? op.nome : l.operador)}</dd></div><div><dt>Renovações</dt><dd>${l.renovacoes} de ${S.config.renovacoes}</dd></div>${l.obs ? `<div><dt>Observações</dt><dd>${esc(l.obs)}</dd></div>` : ''}</dl>
      <h3>Retirada e termo</h3>${termoBox(l)}
      <h3>Protocolos (${prs.length})</h3>${prs.length ? `<ul class="small" style="margin:0;padding-left:18px">${prs.map(p => `<li>${p.tipo === 'renovacao' ? `Renovação até ${fmtD(p.novaDataPrev)}` : 'Retirada'} · ${p.status === 'anexado' ? `assinado em ${fmtStamp(p.anexadoEm)}` : 'aguardando assinatura'} · <button class="btn sm ghost" data-act="go" data-v="protocolo" data-id="${p.id}">Abrir</button></li>`).join('')}</ul>` : '<p class="small muted">Nenhum.</p>'}
      ${ocs.length ? `<h3>Ocorrências</h3>${ocs.map(o => `<p class="small">${pill(o.tipo === 'extravio' ? 'Extravio' : 'Avaria', 'warn')} ${esc(o.descricao)} · ${pill(OC_LBL[o.status], OC_CLS[o.status])}</p>`).join('')}` : ''}
      <h3>Alertas enviados (${al.length})</h3>${al.length ? `<ul class="small" style="margin:0;padding-left:18px">${al.map(a => `<li>${fmtStamp(a.ts)} · ${esc(a.tipo)} · ${esc(a.resultado)}</li>`).join('')}</ul>` : '<p class="small muted">Nenhum alerta enviado.</p>'}
      <div class="modal-actions">${!l.dataDev && !l.pendente ? `<button class="btn danger" data-act="extravio" data-id="${l.id}">Registrar extravio</button>` : ''}<button class="btn" data-act="close">Fechar</button></div>`);
  },
  extravio(t) {
    const l = S.emprestimos.find(x => x.id === t.dataset.id), valor = (l.termo && l.termo.valor) || S.config.valorTaxa;
    openModal(`<h2>Registrar extravio</h2>${loanSummaryFacts(l)}
      <p class="small muted">O empréstimo é encerrado, o exemplar recebe baixa e é aberta uma ocorrência conforme o termo assinado. A pessoa fica sem novos empréstimos até quitar.</p>
      <div class="field"><label for="m-exdesc">O que aconteceu? <span class="req">*</span></label><input id="m-exdesc" placeholder="Ex.: perdeu o livro na mudança"></div>
      <label class="check"><input type="radio" name="m-exrep" value="taxa" checked> Taxa de ${fmtBRL(valor)}</label>
      <label class="check"><input type="radio" name="m-exrep" value="livro"> Repor com um livro novo</label>
      <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn danger" data-act="extravioOk" data-id="${l.id}">Registrar extravio</button></div>`);
  },
  extravioOk(t) {
    const desc = $('#m-exdesc').value.trim(); if (!desc) { toast('Descreva o que aconteceu.', 'bad'); return; }
    run(async () => { await api('emprestimo.extravio', { loanId: t.dataset.id, descricao: desc, reposicao: (document.querySelector('input[name="m-exrep"]:checked') || {}).value }); closeModal(); render(); toast('Extravio registrado. Ocorrência aberta.'); });
  },

  /* Ocorrências */
  ocF(t) { P.f = t.dataset.f; render(); },
  ocQuitar(t) {
    const o = S.ocorrencias.find(x => x.id === t.dataset.id), u = user(o.userId);
    openModal(`<h2>Registrar quitação</h2><p><b>${esc(u.nome)}</b> · ${o.tipo === 'extravio' ? 'Extravio' : 'Avaria'} · ${o.reposicao === 'livro' ? 'repor com livro novo' : fmtBRL(o.valor)}</p>
      <div class="field"><label for="m-qobs">Como foi quitada? <span class="req">*</span></label><input id="m-qobs" placeholder="Ex.: pagou ${fmtBRL(o.valor)} em dinheiro; entregou livro novo"></div>
      ${o.reposicao === 'livro' || o.tipo === 'extravio' ? '<p class="small muted">Se entregou um livro novo, cadastre-o no catálogo (Adicionar exemplar) para gerar a etiqueta.</p>' : ''}
      <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn primary" data-act="ocQuitarOk" data-id="${o.id}">Registrar quitação</button></div>`);
  },
  ocQuitarOk(t) { const obs = $('#m-qobs').value.trim(); if (!obs) { toast('Informe como foi quitada.', 'bad'); return; } run(async () => { await api('ocorrencia.quitar', { id: t.dataset.id, obs }); closeModal(); render(); toast('Ocorrência quitada'); }); },
  ocCancelar(t) {
    openModal(`<h2>Cancelar ocorrência</h2><p class="small muted">Use quando a ocorrência foi registrada por engano.</p>
      <div class="field"><label for="m-cobs">Motivo <span class="req">*</span></label><input id="m-cobs"></div>
      <div class="modal-actions"><button class="btn" data-act="close">Voltar</button><button class="btn danger" data-act="ocCancelarOk" data-id="${t.dataset.id}">Cancelar ocorrência</button></div>`);
  },
  ocCancelarOk(t) { const obs = $('#m-cobs').value.trim(); if (!obs) { toast('Informe o motivo.', 'bad'); return; } run(async () => { await api('ocorrencia.cancelar', { id: t.dataset.id, obs }); closeModal(); render(); toast('Ocorrência cancelada'); }); },

  /* Etiquetas */
  lblF(t) { UI.lbl.filtro = t.dataset.f; render(); },
  lblPdf() { if (UI.lbl.qr !== false && !window.qrcode) { run(async () => { await carregaQRApp(); ACT.lblPdf(); }); return; }
    printHTML(lblPrintHTML(), 'labels-print', () => openModal(`<h2>As etiquetas saíram certas?</h2><p class="muted">Se a impressão ficou desalinhada, ajuste as margens e imprima de novo. Dica: teste antes numa folha comum, colocando-a sobre a folha de etiquetas contra a luz.</p>
      <div class="modal-actions"><button class="btn" data-act="close">Ainda não</button><button class="btn primary" data-act="lblDone">Sim, marcar como impressas</button></div>`));
  },
  lblDone() {
    const ids = [...UI.lbl.sel], n = ids.length;
    run(async () => { await api('exemplar.etiquetas', { ids }); UI.lbl.sel = new Set(); closeModal(); render(); toast(`${plural(n, 'exemplar marcado', 'exemplares marcados')} com etiqueta impressa`); });
  },

  /* Alertas */
  alertPrev() { run(async () => { UI.prev = await api('alertas.previa', {}, { msg: 'Calculando…' }); UI.mailTab = 0; render(); }); },
  alertRun() {
    openModal(`<h2>Enviar os alertas agora?</h2><p class="muted">Os e-mails de hoje serão enviados de verdade. Quem já recebeu hoje não recebe de novo.</p>
      <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn primary" data-act="alertRunOk">Enviar</button></div>`);
  },
  alertRunOk() { run(async () => { UI.prev = await api('alertas.executar', {}, { msg: 'Enviando e-mails…' }); UI.mailTab = 0; closeModal(); render(); toast(`${plural(UI.prev.enviados, 'e-mail enviado', 'e-mails enviados')}`); }); },
  mailTab(t) { UI.mailTab = +t.dataset.i; render(); },

  /* Administração */
  opPerfil(t) { const o = S.operadores[+t.dataset.i]; run(async () => { await api('operador.atualizar', { email: o.email, perfil: o.perfil === 'Admin' ? 'Operador' : 'Admin' }); render(); }); },
  opStatus(t) { const o = S.operadores[+t.dataset.i]; run(async () => { await api('operador.atualizar', { email: o.email, status: o.status === 'Ativo' ? 'Inativo' : 'Ativo' }); render(); }); },
};

/* ============ Dados do livro pela internet ============ */
// Ordem: BrasilAPI (catálogo da CBL e outras bases, bom para livros brasileiros) → Google Books → Open Library.
// Uma fonte completa os campos que a anterior deixou em branco.
const IDIOMAS = { pt: 'Português', 'pt-BR': 'Português', 'pt-PT': 'Português', por: 'Português', en: 'Inglês', eng: 'Inglês', es: 'Espanhol', spa: 'Espanhol', fr: 'Francês', fre: 'Francês', fra: 'Francês', it: 'Italiano', ita: 'Italiano', de: 'Alemão', ger: 'Alemão', deu: 'Alemão' };
const PEQUENAS = new Set(['a', 'o', 'as', 'os', 'e', 'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas', 'um', 'uma', 'para', 'por', 'com', 'à', 'ao', 'aos', 'às', 'ou']);
// "O PEQUENO PRÍNCIPE" → "O Pequeno Príncipe" (só mexe em textos todos em maiúsculas)
function tituloBonito(s) {
  s = String(s || '').trim();
  if (!s || s !== s.toUpperCase() || !/\p{Lu}/u.test(s)) return s;
  let inicio = true; // primeira palavra e a que vem depois de ":" ou " - " sempre maiúscula
  return s.toLowerCase().split(/(\s+)/).map(w => {
    if (/^\s*$/.test(w)) return w;
    const out = !inicio && PEQUENAS.has(w) ? w : w.replace(/(^|[-'’(])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
    inicio = /^[-–—]$/.test(w) || /[:.?!]$/.test(w);
    return out;
  }).join('');
}
async function gbFetch(q) {
  const key = CFG.GOOGLE_BOOKS_KEY ? '&key=' + encodeURIComponent(CFG.GOOGLE_BOOKS_KEY) : '';
  const r = await fetch('https://www.googleapis.com/books/v1/volumes?maxResults=8&q=' + encodeURIComponent(q) + key);
  if (!r.ok) throw new Error('Google Books indisponível');
  const j = await r.json();
  return (j.items || []).map(it => {
    const v = it.volumeInfo || {}, ids = v.industryIdentifiers || [];
    const isbn = (ids.find(i => i.type === 'ISBN_13') || ids.find(i => i.type === 'ISBN_10') || {}).identifier || '';
    return { isbn, titulo: [v.title, v.subtitle].filter(Boolean).join(': '), autor: (v.authors || []).join(', '), editora: v.publisher || '', ano: (v.publishedDate || '').slice(0, 4), idioma: IDIOMAS[v.language] || v.language || '', fonte: 'Google Books' };
  });
}
async function brasilApiIsbn(isbn) {
  const r = await fetch('https://brasilapi.com.br/api/isbn/v1/' + isbn);
  if (r.status === 404 || r.status === 400) return null;
  if (!r.ok) throw new Error('BrasilAPI indisponível');
  const v = await r.json();
  return { isbn, titulo: tituloBonito([v.title, v.subtitle].filter(Boolean).join(': ')), autor: (v.authors || []).filter(Boolean).join(', '), editora: tituloBonito(v.publisher), ano: v.year ? String(v.year) : '', idioma: '', fonte: 'BrasilAPI' };
}
async function googleIsbn(isbn) { const l = await gbFetch('isbn:' + isbn); return l[0] ? { ...l[0], isbn } : null; }
async function openLibIsbn(isbn) {
  const r = await fetch('https://openlibrary.org/api/books?bibkeys=ISBN:' + isbn + '&format=json&jscmd=data');
  if (!r.ok) throw new Error('Open Library indisponível');
  const v = (await r.json())['ISBN:' + isbn]; if (!v) return null;
  return { isbn, titulo: [v.title, v.subtitle].filter(Boolean).join(': '), autor: (v.authors || []).map(a => a.name).join(', '), editora: ((v.publishers || [])[0] || {}).name || '', ano: ((v.publish_date || '').match(/\d{4}/) || [''])[0], idioma: '', fonte: 'Open Library' };
}
// versão 2.6: as três fontes são consultadas ao mesmo tempo (até 8 s cada) e os dados são juntados campo a campo,
// na ordem BrasilAPI → Google Books → Open Library. Título: o mais completo (com subtítulo) quando começa igual ao da fonte preferida.
const comPrazo = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('demorou')), ms))]);
async function buscarIsbn(isbn) {
  const fontes = [brasilApiIsbn, googleIsbn, openLibIsbn], rs = new Array(fontes.length);
  const junta = l => {
    let res = null;
    l.filter(r => r && r.status === 'fulfilled' && r.value && r.value.titulo).map(r => r.value).forEach(r => {
      if (!res) { res = { ...r, fontes: [r.fonte] }; return; }
      let usou = false;
      for (const k of ['autor', 'editora', 'ano', 'idioma']) if (!res[k] && r[k]) { res[k] = r[k]; usou = true; }
      const a = norm(res.titulo), b = norm(r.titulo);
      if (b.length > a.length + 3 && b.startsWith(a)) { res.titulo = r.titulo; usou = true; }
      if (usou) res.fontes.push(r.fonte);
    });
    return res;
  };
  // termina quando todas responderem ou quando as primeiras (na ordem de preferência) já trouxeram autor, editora e ano
  await new Promise(fim => {
    let n = 0;
    fontes.forEach((f, k) => comPrazo(f(isbn), 8000).then(v => { rs[k] = { status: 'fulfilled', value: v }; }, () => { rs[k] = { status: 'rejected' }; }).finally(() => {
      n++; let pref = 0; while (pref < rs.length && rs[pref]) pref++;
      const m = junta(rs.slice(0, pref));
      if (n === fontes.length || (m && m.autor && m.editora && m.ano)) fim();
    }));
  });
  const falhas = rs.filter(r => r && r.status === 'rejected').length;
  let res = junta(rs.filter(Boolean));
  // ISBN brasileiro (978-85 / 978-65): sugere Português quando nenhuma fonte informou o idioma
  if (res && !res.idioma && /^97(885|865)/.test(isbnComoIsbn13(isbn))) res.idioma = 'Português';
  return { res, falhas, total: fontes.length };
}
// Busca por título/autor no Open Library (quando o Google Books não responde). Dados da obra, não da edição: sem ISBN, editora e ano.
async function openLibBusca(q) {
  const r = await fetch('https://openlibrary.org/search.json?limit=8&fields=title,subtitle,author_name,first_publish_year,language&q=' + encodeURIComponent(q));
  if (!r.ok) throw new Error('Open Library indisponível');
  return ((await r.json()).docs || []).map(d => ({ isbn: '', titulo: [d.title, d.subtitle].filter(Boolean).join(': '), autor: (d.author_name || []).join(', '), editora: '', ano: '', anoOriginal: d.first_publish_year ? String(d.first_publish_year) : '', idioma: (d.language || []).length === 1 ? (IDIOMAS[d.language[0]] || '') : '', fonte: 'Open Library' }));
}
function fillFromGB(r) {
  const set = (id, v) => { const el = $(id); if (el && v) el.value = v; };
  set('#f-isbn', r.isbn); set('#f-titulo', r.titulo); set('#f-autor', r.autor); set('#f-editora', r.editora); set('#f-ano', r.ano); set('#f-idioma', r.idioma);
  const sd = $('#f-semdata'); if (sd && r.ano && sd.checked) { sd.checked = false; CHG.semData(sd); $('#f-ano').value = r.ano; }
  const cb = $('#f-semisbn'); if (cb && r.isbn) { cb.checked = false; CHG.semIsbn(cb); }
  const fontes = (r.fontes || [r.fonte || 'Google Books']).join(' + ');
  if (!UI.obCapa && $('#ob-capas')) ACT.obCapaBuscar(); // versão 1.10: já mostra as capas encontradas para escolher
  $('#gb-note').innerHTML = `<div class="note info"><b>Dados sugeridos por ${esc(fontes)}</b><span>Revise antes de salvar${r.fonte === 'Open Library' && !r.isbn ? ' (editora, ano e ISBN variam conforme a edição)' : ''} e escolha o gênero, que define a sigla da etiqueta.</span></div>`;
}
function salvarObra(p) {
  run(async () => {
    try {
      const r = await api('obra.salvar', p);
      if (p.id) { toast('Obra atualizada. Os códigos dos exemplares não mudaram.'); go('obra', { id: r.obraId }); }
      else go('obraSalva', { id: r.obraId, ids: r.exIds.join(',') });
    } catch (e) {
      if (e.code !== 'DUP') throw e;
      const dup = obra(e.extra.obraId); UI.pendingObra = p; const s = exSummary(dup.id);
      openModal(`<h2>${e.extra.isbn ? 'Este ISBN já está cadastrado' : 'Já existe uma obra semelhante'}</h2>
        <div class="result"><span class="big">${esc(dup.titulo)}</span><span class="small">${esc(dup.autor)} · ${esc(dup.editora)} · ${dup.ano || 's.d.'}${dup.isbn ? ` · ISBN ${esc(dup.isbn)}` : ''}</span><span class="small muted">${plural(s.total, 'exemplar', 'exemplares')} · ${s.txt}</span></div>
        <p>Você quer adicionar ${plural(p.qtd, 'novo exemplar', 'novos exemplares')} a esta obra?</p>
        <div class="modal-actions" style="justify-content:stretch;flex-direction:column">
          <button class="btn primary" data-act="dupAdd" data-id="${dup.id}">Sim, adicionar ${plural(p.qtd, 'exemplar', 'exemplares')} a esta obra</button>
          ${e.extra.isbn ? '' : '<button class="btn" data-act="dupNew">Não, é outra obra (outra edição ou editora)</button>'}
          <button class="btn ghost" data-act="close">Cancelar e revisar</button></div>`);
    }
  });
}

/* ============ Formulários ============ */
function fieldErr(id, msg) { const m = $('#m-' + id); if (m) m.textContent = msg || ''; const f = m && m.closest('.field'); if (f) f.classList.toggle('err', !!msg); return !msg; }
const FORM = {
  scanManual(f) {
    const raw = $('#scan-man').value.trim().toUpperCase(), d = raw.replace(/[^0-9X]/g, '');
    if (!(d.length === 13 && /^\d+$/.test(d)) && !/^\d{9}[\dX]$/.test(d)) { toast('O ISBN deve ter 10 ou 13 dígitos.', 'bad'); return; }
    if (d.length === 13 && !isbn13Valido(d)) { toast('Esse ISBN de 13 dígitos não é válido. Confira os números.', 'bad'); return; }
    const cb = SCAN.onRead; closeModal(); if (cb) cb(d);
  },
  obra() {
    const ed = !!P.id; const val = id => ($('#f-' + id)?.value || '').trim();
    const semIsbn = $('#f-semisbn').checked, isbnRaw = semIsbn ? '' : val('isbn'), isbnD = digits(isbnRaw.replace(/x$/i, '')) + (/x$/i.test(isbnRaw) ? 'X' : '');
    let ok = true; const Y = new Date().getFullYear();
    ok = fieldErr('isbn', !semIsbn && !isbnRaw ? 'Informe o ISBN ou marque "Livro sem ISBN".' : !semIsbn && ![10, 13].includes(isbnD.length) ? 'ISBN deve ter 10 ou 13 dígitos.' : '') && ok;
    ['titulo', 'autor', 'editora'].forEach(k => { ok = fieldErr(k, val(k) ? '' : 'Campo obrigatório.') && ok; });
    ok = fieldErr('genero', $('#f-genero').value ? '' : 'Escolha o gênero.') && ok;
    const semData = !!($('#f-semdata') && $('#f-semdata').checked), ano = semData ? 0 : parseInt(val('ano'));
    ok = fieldErr('ano', semData ? '' : !val('ano') ? 'Campo obrigatório.' : (!/^\d{4}$/.test(val('ano')) || ano < 1450 || ano > Y) ? `Informe um ano entre 1450 e ${Y}.` : '') && ok;
    let qtd = 0, local = '';
    if (!ed) { qtd = parseInt(val('qtd')); local = val('local'); ok = fieldErr('qtd', !(qtd >= 1 && qtd <= 50) ? 'Entre 1 e 50.' : '') && ok; ok = fieldErr('local', local ? '' : 'Campo obrigatório.') && ok; }
    if (!ok) { $('.field.err input, .field.err select')?.focus(); return; }
    const p = { id: P.id || '', isbn: semIsbn ? '' : isbnRaw, semIsbn, titulo: val('titulo'), autor: val('autor'), genero: $('#f-genero').value, editora: val('editora'), ano, semData, edicao: val('edicao'), idioma: val('idioma'), obs: val('obs'), capa: UI.obCapa || '', qtd, local };
    salvarObra(p);
  },
  usuario() {
    const ed = !!P.id, u = ed ? user(P.id) : null, val = id => ($('#f-' + id)?.value || '').trim();
    const vinc = ed && !!u.assocId, cpfLock = ed && (!isAdmin() || vinc); const cpf = cpfLock ? u.cpf : digits(val('cpf'));
    let ok = true;
    const nasc = val('nasc'), idade = idadeDe(nasc), menor = !vinc && idade !== null && idade < 18, semCpf = menor && !!$('#f-semcpf')?.checked, emOk = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
    if (!cpfLock && !semCpf) {
      const ex = userByCPF(cpf);
      if (!cpfValido(cpf) || (ex && ex.id !== (u && u.id))) { $('#cpf-check').innerHTML = cpfCheckHTML(val('cpf'), u && u.id) || '<div class="note bad"><b>Informe um CPF válido.</b></div>'; $('#f-cpf').focus(); ok = false; }
    }
    ok = fieldErr('nome', val('nome').length < 3 ? 'Informe o nome completo.' : '') && ok;
    if (!vinc) {
      ok = fieldErr('nasc', !nasc && !(ed && !u.nascimento) ? 'Informe a data de nascimento.' : nasc && (idade < 0 || idade > 120) ? 'Data inválida.' : '') && ok;
      ok = fieldErr('email', menor && !val('email') ? '' : !emOk(val('email')) ? 'Informe um e-mail válido.' : '') && ok;
      ok = fieldErr('tel', !ed && !menor && digits(val('tel')).length < 10 ? 'Informe o telefone com DDD.' : '') && ok;
    }
    if (menor) {
      ok = fieldErr('rnome', val('rnome').split(/\s+/).filter(Boolean).length < 2 ? 'Informe o nome completo.' : '') && ok;
      ok = fieldErr('rcpf', !cpfValido(digits(val('rcpf'))) ? 'CPF inválido.' : '') && ok;
      ok = fieldErr('rpar', !$('#f-rpar').value ? 'Escolha o parentesco.' : '') && ok;
      ok = fieldErr('rtel', digits(val('rtel')).length < 10 ? 'Informe o telefone com DDD.' : '') && ok;
      ok = fieldErr('remail', !emOk(val('remail')) ? 'Informe um e-mail válido.' : '') && ok;
    }
    if (!ok) { $('.field.err input, .field.err select')?.focus(); return; }
    const data = { id: ed ? u.id : '', nome: val('nome'), cpf: semCpf ? '' : cpf, semCpf, email: val('email').toLowerCase(), telefone: val('tel'), dataAut: val('aut') || TODAY(), status: $('#f-status').value, obs: val('uobs'), nascimento: nasc, endereco: val('end'),
      resp: menor ? { nome: val('rnome'), cpf: digits(val('rcpf')), parentesco: $('#f-rpar').value, telefone: val('rtel'), email: val('remail').toLowerCase() } : null };
    run(async () => {
      try { const r = await api('usuario.salvar', data); toast(ed ? 'Cadastro atualizado' : 'Usuário cadastrado'); go('usuario', { id: r.userId }); }
      catch (e) { if (e.code === 'DUP') { $('#cpf-check').innerHTML = `<div class="note warn"><b>${esc(e.message)}</b><span><button type="button" class="btn sm" data-act="go" data-v="usuario" data-id="${e.extra.userId}">Abrir cadastro existente</button></span></div>`; } else throw e; }
    });
  },
  loanUser() { UI.draft.cpf = $('#l-cpf').value; findLoanUser(); if (UI.draft.userId) UI.draft.foco = '#l-hash'; render(); },
  loanEx() { const d = UI.draft, r = loanAdd($('#l-hash').value); d.exMsg = r.ok ? '' : r.msg; if (r.ok) d.cod = ''; d.foco = '#l-hash'; render(); if (!r.ok) { const i = $('#l-hash'); if (i) i.select(); } },
  config() {
    const n = id => $(id).value;
    const cnpjD = digits($('#a-cnpj').value), aEmail = $('#a-email').value.trim();
    let okA = fieldErr('acnpj', cnpjD && !cnpjValido(cnpjD) ? 'CNPJ inválido. Confira os dígitos.' : '');
    okA = fieldErr('aemail', aEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(aEmail) ? 'Informe um e-mail válido.' : '') && okA;
    if (!okA) { $('.field.err input')?.focus(); return; }
    const config = {
      prazo: n('#c-prazo'), maxExemplares: n('#c-max'), renovacoes: n('#c-renov'), diasRenov: n('#c-drenov'), renovaAtraso: $('#c-renatr').value, diasSolicitacao: n('#c-dsol'),
      bloqueiaAtraso: $('#c-bloq').checked, impedeMesmaObra: $('#c-mesma').checked, antecedencia: n('#c-ant'), repeticaoAtraso: n('#c-rep'),
      horario: $('#c-hora').value, emailResp: $('#c-resp').value.trim(), resumoResp: $('#c-resumo').checked,
      valorTaxa: String($('#c-taxa').value).replace(',', '.'), termo: $('#c-termo').value.trim(),
      assoc: { nome: $('#a-nome').value.trim(), cnpj: cnpjD, endereco: $('#a-end').value.trim(), telefone: $('#a-tel').value.trim(), email: aEmail, site: $('#a-site').value.trim() },
    };
    run(async () => { await api('config.salvar', { config }); render(); toast('Configurações salvas'); });
  },
  operador() {
    const email = $('#o-email').value.trim().toLowerCase(), nome = $('#o-nome').value.trim();
    let ok = fieldErr('oemail', !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? 'Informe um e-mail válido.' : S.operadores.some(o => o.email === email) ? 'Este e-mail já está na lista.' : '');
    ok = fieldErr('onome', nome ? '' : 'Campo obrigatório.') && ok;
    if (!ok) return;
    run(async () => { await api('operador.salvar', { email, nome, perfil: $('#o-perfil').value }); render(); toast('Operador adicionado. A pessoa já pode entrar com essa conta Google.'); });
  },
};

/* Entradas que filtram sem redesenhar a tela inteira */
const INP = {
  catQ(el) { P.q = el.value; UI.catMax = 60; $('#cat-res').innerHTML = catalogResults(); },
  obraQtd() { const pv = $('#cod-preview'); if (pv) pv.innerHTML = codPreview(); },
  usQ(el) { P.q = el.value; $('#us-res').innerHTML = userResults(); },
  empQ(el) { P.q = el.value; P.p = 1; $('#emp-res').innerHTML = empResults(); },
  atQ(el) { P.q = el.value; const pos = el.selectionStart; render(); const n = $('#at-q'); n.focus(); n.setSelectionRange(pos, pos); },
  loanCpf(el) { if (!/[a-zà-ú]/i.test(el.value)) el.value = typeCPF(el.value); UI.draft.cpf = el.value; },
  loanObs(el) { const it = UI.draft.itens[+el.dataset.k]; if (it) it.obs = el.value; },
  loanHash(el) { UI.draft.cod = el.value.toUpperCase(); },
  cpfForm(el) { el.value = typeCPF(el.value); $('#cpf-check').innerHTML = cpfCheckHTML(el.value, P.id); },
  cpfMask(el) { el.value = typeCPF(el.value); },
};
const CHG = {
  usNasc(el) { const i = idadeDe(el.value), b = $('#resp-box'); if (b) b.hidden = !(i !== null && i < 18); const em = $('label[for="f-email"] .req'); if (em) em.hidden = i !== null && i < 18; },
  usSemCpf(el) { const c = $('#f-cpf'); if (!c) return; c.disabled = el.checked; $('#cpf-check').innerHTML = el.checked ? '<span class="hint">O cadastro vai usar o CPF do responsável.</span>' : cpfCheckHTML(c.value, P.id); },
  catCat(el) { P.cat = el.value; UI.catMax = 60; $('#cat-res').innerHTML = catalogResults(); },
  obraGen(el) { const pv = $('#cod-preview'); if (pv) pv.innerHTML = codPreview(); fieldErr('genero', ''); },
  semData(el) { const i = $('#f-ano'); i.disabled = el.checked; if (el.checked) { i.value = ''; fieldErr('ano', ''); } else i.focus(); },
  semIsbn(el) { const i = $('#f-isbn'); i.disabled = el.checked; i.nextElementSibling.disabled = el.checked; const sc = $('[data-act="scanIsbnForm"]'); if (sc) sc.disabled = el.checked; if (el.checked) { i.value = ''; fieldErr('isbn', ''); } },
  loanEmp(el) { UI.draft.dataEmp = el.value; UI.draft.dataPrev = el.value ? addDays(el.value, S.config.prazo) : ''; render(); },
  loanPrev(el) { UI.draft.dataPrev = el.value; render(); },
  devCond() { const v = (document.querySelector('input[name="m-cond"]:checked') || {}).value; $('#m-avaria').hidden = v !== 'avaria'; },
  protOk(el) { UI.prot.ok = el.checked; protRefresh(); },
  async protFile(el) {
    const f = el.files && el.files[0]; if (!f) return;
    const isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
    if (!isPdf && !/^image\//.test(f.type)) { toast('Envie uma imagem (JPG, PNG) ou um PDF.', 'bad'); el.value = ''; return; }
    try {
      if (isPdf) {
        if (f.size > 10 * 1024 * 1024) throw new Error('PDF maior que 10 MB. Gere o PDF com resolução menor.');
        UI.prot.file = { nome: f.name, tipo: 'application/pdf', tamanho: f.size, blob: f, thumb: null };
      } else {
        const r = await prepararImagem(f);
        if (r.blob.size > 10 * 1024 * 1024) throw new Error('Imagem maior que 10 MB mesmo depois de otimizada.');
        UI.prot.file = { nome: f.name.replace(/\.(heic|heif|png|webp)$/i, '.jpg'), tipo: r.tipo, tamanho: r.blob.size, blob: r.blob, thumb: r.thumb, comprimida: r.comprimida };
      }
      protRefresh();
    } catch (e) { toast(e.message, 'bad'); el.value = ''; }
  },
  empDe(el) { P.de = el.value; P.p = 1; $('#emp-res').innerHTML = empResults(); },
  empAte(el) { P.ate = el.value; P.p = 1; $('#emp-res').innerHTML = empResults(); },
  pick(el) { el.checked ? UI.lbl.sel.add(el.dataset.id) : UI.lbl.sel.delete(el.dataset.id); lblRefresh(); },
  lblAll(el) { lblCandidates().forEach(e => el.checked ? UI.lbl.sel.add(e.id) : UI.lbl.sel.delete(e.id)); render(); },
  lblObra(el) { UI.lbl.obraId = el.value; render(); },
  lblPreset(el) { const p = PRESETS.find(x => x.id === el.value); UI.lbl.preset = p.id; if (p.id !== 'custom') Object.assign(UI.lbl, { cols: p.cols, rows: p.rows, mt: p.mt, ml: p.ml, gx: p.gx, gy: p.gy }); UI.lbl.start = 1; render(); },
  lblCols(el) { UI.lbl.cols = Math.min(5, Math.max(1, +el.value || 1)); lblRefresh(); },
  lblRows(el) { UI.lbl.rows = Math.min(15, Math.max(1, +el.value || 1)); lblRefresh(); },
  lblQr(el) { UI.lbl.qr = el.checked; if (el.checked && !window.qrcode) carregaQRApp().then(lblRefresh); else lblRefresh(); },
  lblStart(el) { UI.lbl.start = Math.min(UI.lbl.cols * UI.lbl.rows, Math.max(1, +el.value || 1)); lblRefresh(); },
  lblMm(el) { const v = parseFloat(String(el.value).replace(',', '.')); UI.lbl[el.dataset.k] = isNaN(v) ? 0 : Math.min(40, Math.max(0, v)); },
};
function lblRefresh() { $('#sheet-area').innerHTML = sheetHTML(); $('#pick-count').textContent = `${UI.lbl.sel.size} selecionados`; const b = $('#btn-pdf'); if (b) b.disabled = !UI.lbl.sel.size; }

document.addEventListener('click', e => { const t = e.target.closest('[data-act]'); if (!t || t.disabled) return; const f = ACT[t.dataset.act]; if (f) f(t, e); });
document.addEventListener('input', e => { const n = e.target.dataset && e.target.dataset.in; if (n && INP[n]) INP[n](e.target); });
document.addEventListener('change', e => { const n = e.target.dataset && e.target.dataset.ch; if (n && CHG[n]) CHG[n](e.target); });
document.addEventListener('submit', e => { e.preventDefault(); const n = e.target.dataset.form; if (FORM[n]) FORM[n](e.target); });
document.addEventListener('visibilitychange', () => { if (document.hidden && SCAN.stream) closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if ($('#modal-root').innerHTML) closeModal(); else if (UI.menu) { UI.menu = false; render(); } } });
// Ao voltar para o app depois de um tempo, recarrega os dados (outros operadores podem ter feito alterações)
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S && Date.now() - UI.lastSync > 5 * 60 * 1000 && !$('#modal-root').innerHTML) boot(true); });

/* ============ Auditoria do acervo ============ */
// Item da auditoria: foto do exemplar no início (código, título, local, situação no sistema) + resultado da conferência.
const AUD_FORA = ['Emprestado', 'Reservado', 'Separado'];
const audOrd = (a, b) => a.local.localeCompare(b.local, 'pt-BR') || a.num - b.num;
function audAtual() { return (S.auditorias || []).find(a => a.status === 'andamento'); }
function audStats(a) {
  const it = a.itens, s = { total: it.length, ok: 0, falta: 0, pend: 0, fora: 0, naoConf: 0, divFora: 0 };
  it.forEach(i => {
    if (i.res === 'ok') { s.ok++; if (i.fora) s.divFora++; }
    else if (i.res === 'falta') s.falta++;
    else if (i.res === 'nao_conferido') s.naoConf++;
    else if (i.fora) s.fora++;
    else s.pend++;
  });
  s.conferidos = s.ok + s.falta;
  s.aConferir = s.total - s.fora;
  s.pct = s.aConferir ? Math.round(100 * (s.total - s.fora - s.pend - s.naoConf) / s.aConferir) : 100;
  return s;
}
function audEscopo(a) { return a.tipo === 'completa' ? 'Completa' : a.tipo === 'endereco' ? `Por endereço: ${(a.enderecos || []).map(id => (window.EST && EST.ender(id) || {}).codigo || id).join(', ')}` : `Por gênero: ${a.generos.map(g => `${generoNome(g)} (${g})`).join(', ')}`; }
function audResPill(i) {
  if (i.res === 'ok') return pill(i.fora ? 'Encontrado (consta emprestado)' : 'Está aqui', i.fora ? 'warn' : 'ok');
  if (i.res === 'falta') return pill('Não está', 'bad');
  if (i.res === 'nao_conferido') return pill('Não conferido', 'mute');
  if (i.fora) return pill('Fora: emprestado', 'info');
  return pill('Pendente', 'mute');
}
/* Folha para impressão (em branco ou com resultado) */
function audSheet(a, comRes) {
  const al = assocLinhas(), s = audStats(a);
  const rows = [...a.itens].sort(audOrd).map(i => `<tr><td class="mono">${i.codigo}</td><td>${esc(i.titulo)}<br><span style="color:#666">${esc(i.autor)}</span></td><td>${esc(i.local)}</td>
    <td>${esc(i.sistema)}${i.fora && i.comQuem ? `<br><span style="color:#666">${esc(i.comQuem)}</span>` : ''}</td>
    <td class="ck">${comRes ? (i.res === 'ok' ? 'Está aqui' : i.res === 'falta' ? '<b>Não está</b>' : i.res === 'nao_conferido' ? 'Não conferido' : i.fora ? 'Fora (emprestado)' : 'Pendente') : (i.fora ? '☐ Sim &nbsp;☐ Não<br><span style="color:#666">esperado fora</span>' : '☐ Sim &nbsp;☐ Não')}</td>
    <td>${comRes ? esc(i.obs || '') : ''}</td></tr>`).join('');
  return `<article class="doc" aria-label="Folha de auditoria">
    <header class="doc-h"><img src="${LOGO}" alt=""><div><b>Biblioteca da ${esc(al.nome)}</b>${al.l1 ? `<em class="doc-info">${esc(al.l1)}</em>` : ''}${al.l2 ? `<em class="doc-info">${esc(al.l2)}</em>` : ''}<span>${comRes ? 'Relatório de auditoria do acervo' : 'Folha de conferência do acervo'}</span></div><div class="doc-n">${a.id}<br>${fmtD(a.iniciadaEm.slice(0, 10))}</div></header>
    <table class="doc-t"><tr><th>Escopo</th><td>${esc(audEscopo(a))}</td></tr><tr><th>Exemplares</th><td>${s.total}${s.fora || a.itens.some(i => i.fora) ? ` (${a.itens.filter(i => i.fora).length} constavam emprestados no início)` : ''}</td></tr>
      ${comRes ? `<tr><th>Resultado</th><td>${s.ok} encontrados · <b>${s.falta} não encontrados</b>${s.naoConf ? ` · ${s.naoConf} não conferidos` : ''}${s.divFora ? ` · ${s.divFora} encontrados que constavam emprestados` : ''}</td></tr>` : ''}</table>
    <table class="doc-t doc-list"><thead><tr><th>Código</th><th>Título / autor</th><th>Localização</th><th>No sistema</th><th>Está na estante?</th><th>Observação</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="doc-sign"><div><span class="line"></span>Conferido por</div><div><span class="line"></span>Responsável pela biblioteca</div></div>
    <footer>Gerado em ${fmtStamp(nowStamp())}. ${comRes ? `Auditoria concluída em ${fmtStamp(a.concluidaEm)}.` : 'Marque cada exemplar e depois registre o resultado na tela de auditoria.'}</footer>
  </article>`;
}

function audListHTML(a) {
  const f = UI.audF || 'todos', q = UI.audQ || '', nq = norm(q), pc = parseCodigo(q);
  const list = [...a.itens].sort(audOrd).filter(i => {
    const st = i.res === 'ok' ? 'ok' : i.res === 'falta' ? 'falta' : i.fora ? 'fora' : 'pend';
    if (f !== 'todos' && f !== st) return false;
    if (!q) return true;
    return norm(`${i.titulo} ${i.autor} ${i.local}`).includes(nq) || (pc && pc.num === i.num) || codeCompact(i.codigo).includes(q.toUpperCase().replace(/[^0-9A-Z]/g, ''));
  });
  if (!list.length) return `<div class="table-wrap"><div class="empty">Nenhum exemplar com esse filtro.</div></div>`;
  const ro = a.status !== 'andamento';
  return `<div class="table-wrap cards"><table><thead><tr><th>Código</th><th>Livro</th><th>Localização</th><th>No sistema</th><th>Conferência</th>${ro ? '' : '<th><span class="sr">Ações</span></th>'}</tr></thead><tbody>
    ${list.map(i => `<tr class="${i.res === 'falta' ? 'row-bad' : ''}">
      <td data-label="Código"><span class="hash">${i.codigo}</span></td>
      <td class="lead" data-label="Livro"><div class="t">${esc(i.titulo)}</div><div class="s">${esc(i.autor)}</div>${!ro && i.res === 'ok' && window.WMS ? WMS.pendLinha(i.exId) : ''}</td>
      <td data-label="Localização">${esc(i.local)}</td>
      <td data-label="No sistema"><div>${pill(i.sistema, EX_CLS[i.sistema] || 'mute')}${i.fora && i.comQuem ? `<div class="s">com ${esc(i.comQuem)}</div>` : ''}</div></td>
      <td data-label="Conferência"><div>${audResPill(i)}${i.res === 'ok' && /^Encontrado em /.test(i.obs || '') ? `<div class="s"><b>${esc(i.obs)}</b></div>` : ''}${i.res && i.res !== 'nao_conferido' ? `<div class="s">${esc((S.operadores.find(o => o.email === i.por) || {}).nome || i.por)} · ${fmtStamp(i.ts).slice(11)}</div>` : ''}</div></td>
      ${ro ? '' : `<td class="actions"><button class="btn sm ${i.res === 'ok' ? 'primary' : ''}" data-act="audMark" data-id="${i.exId}" data-r="ok" aria-pressed="${i.res === 'ok'}">${ic('check')} Está aqui</button>${window.WMS && (S.enderecos || []).length ? `<button class="btn sm ${/^Encontrado em /.test(i.obs || '') ? 'primary' : ''}" data-act="wmsAudOutro" data-id="${i.exId}">${ic('pin')} Em outro endereço</button>` : ''}<button class="btn sm ${i.res === 'falta' ? 'danger' : ''}" data-act="audMark" data-id="${i.exId}" data-r="falta" aria-pressed="${i.res === 'falta'}">Não está</button>${i.res ? `<button class="btn sm ghost" data-act="audMark" data-id="${i.exId}" data-r="">Desfazer</button>` : ''}</td>`}
    </tr>`).join('')}
  </tbody></table></div><p class="small muted">${plural(list.length, 'exemplar', 'exemplares')} · ordenados por localização para facilitar a conferência na estante</p>`;
}

function audStartPanel() {
  const T = UI.audNovo || (UI.audNovo = { tipo: 'completa', gens: new Set(), ends: new Set() }); T.ends = T.ends || new Set();
  const ativos = S.exemplares.filter(e => e.status !== 'Baixado');
  const cnt = g => ativos.filter(e => obra(e.obraId).genero === g).length;
  const scope = T.tipo === 'completa' ? ativos : T.tipo === 'endereco' ? ativos.filter(e => T.ends.has(e.enderecoId)) : ativos.filter(e => T.gens.has(obra(e.obraId).genero));
  const fora = scope.filter(e => AUD_FORA.includes(e.status)).length;
  const gens = [...S.generos].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return `<section class="panel"><h2>Iniciar auditoria</h2>
    <p class="small muted">A auditoria tira uma foto do acervo agora e gera a lista de exemplares para conferir na estante. Exemplares baixados ficam de fora.</p>
    <div class="seg" role="radiogroup" aria-label="Tipo de auditoria">
      <button data-act="audTipo" data-t="completa" aria-pressed="${T.tipo === 'completa'}">Completa<span class="n">${ativos.length}</span></button>
      <button data-act="audTipo" data-t="genero" aria-pressed="${T.tipo === 'genero'}">Por gênero</button>${window.WMS && (S.enderecos || []).length ? `<button data-act="audTipo" data-t="endereco" aria-pressed="${T.tipo === 'endereco'}">Por endereço</button>` : ''}</div>
    ${T.tipo === 'endereco' && window.WMS ? WMS.audPick(T) : ''}
    ${T.tipo === 'genero' ? `<div class="gen-pick">${gens.map(g => `<label class="check ${cnt(g.sigla) ? '' : 'muted'}"><input type="checkbox" data-ch="audGen" data-s="${g.sigla}" ${T.gens.has(g.sigla) ? 'checked' : ''} ${cnt(g.sigla) ? '' : 'disabled'}> ${esc(g.nome)} <span class="chip mono">${g.sigla}</span> <span class="small muted">${cnt(g.sigla)}</span></label>`).join('')}</div>` : ''}
    <div class="note ${scope.length ? 'info' : 'warn'}"><span>${scope.length ? `<b>${plural(scope.length, 'exemplar', 'exemplares')}</b> para conferir${fora ? `, dos quais ${fora} ${fora > 1 ? 'estão emprestados' : 'está emprestado'} e não ${fora > 1 ? 'precisam' : 'precisa'} estar na estante` : ''}.` : 'Escolha ao menos um gênero.'}</span></div>
    <button class="btn primary lg" data-act="audStart" ${scope.length ? '' : 'disabled'} style="justify-self:start">${ic('clip')} Iniciar auditoria</button>
  </section>`;
}

function audHistHTML() {
  const h = (S.auditorias || []).filter(a => a.status !== 'andamento').sort((a, b) => b.iniciadaEm.localeCompare(a.iniciadaEm));
  if (!h.length) return '<div class="table-wrap"><div class="empty">Nenhuma auditoria concluída ainda.</div></div>';
  return `<div class="table-wrap cards"><table><thead><tr><th>Auditoria</th><th>Escopo</th><th>Resultado</th><th>Situação</th><th><span class="sr">Ações</span></th></tr></thead><tbody>
    ${h.map(a => { const s = audStats(a); return `<tr><td class="lead"><div class="t mono">${a.id}</div><div class="s">${fmtStamp(a.iniciadaEm)}</div></td><td data-label="Escopo">${esc(audEscopo(a))}</td>
      <td data-label="Resultado"><div>${s.ok} encontrados · ${s.falta ? `<b style="color:var(--bad)">${s.falta} não encontrados</b>` : '0 não encontrados'}</div></td>
      <td data-label="Situação">${a.status === 'concluida' ? pill('Concluída', 'ok') : pill('Cancelada', 'mute')}</td>
      <td class="actions">${a.status === 'concluida' ? `<button class="btn sm" data-act="go" data-v="auditoriaRel" data-id="${a.id}">Ver relatório</button>` : ''}</td></tr>`; }).join('')}
  </tbody></table></div>`;
}

VIEWS.auditoria = {
  render() {
    const a = audAtual();
    if (!a) return `<div class="page-head"><div><h1>Auditoria do acervo</h1><p class="sub">Confira se cada exemplar está na estante. O administrador inicia a auditoria; qualquer operador pode ajudar na conferência.</p></div></div>
      ${isAdmin() ? audStartPanel() : '<div class="note info"><b>Nenhuma auditoria em andamento</b><span>Somente o administrador pode iniciar uma auditoria. Quando houver uma em andamento, você poderá conferir os livros por aqui.</span></div>'}
      <section class="panel"><h2>Auditorias anteriores</h2>${audHistHTML()}</section>`;
    const s = audStats(a), F = UI.audF || 'todos';
    const ini = S.operadores.find(o => o.email === a.iniciadaPor);
    return `<div class="page-head"><div><h1>Auditoria do acervo</h1><p class="sub"><span class="mono">${a.id}</span> · ${esc(audEscopo(a))} · iniciada em ${fmtStamp(a.iniciadaEm)} por ${esc(ini ? ini.nome : a.iniciadaPor)}</p></div>
      <div class="toolbar"><button class="btn" data-act="audSheet">${ic('tag')} ${UI.audSheet ? 'Ocultar folha' : 'Folha para impressão'}</button>${isAdmin() ? `<button class="btn primary" data-act="audFinish">${ic('check')} Concluir auditoria</button>` : ''}</div></div>
      <section class="panel">
        <div class="aud-prog"><div class="bar" role="progressbar" aria-valuenow="${s.pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Progresso da conferência"><span style="width:${s.pct}%"></span></div><b class="num">${s.pct}%</b></div>
        <div class="kpis">
          <div class="kpi"><span class="k-label">Para conferir</span><span class="k-val">${s.total - s.fora}</span><span class="k-note">${s.fora ? `+ ${s.fora} emprestados` : 'na estante'}</span></div>
          <div class="kpi"><span class="k-label">Está aqui</span><span class="k-val" style="color:var(--ok)">${s.ok}</span><span class="k-note">${s.divFora ? `${s.divFora} constavam emprestados` : 'encontrados'}</span></div>
          <div class="kpi ${s.falta ? 'bad' : ''}"><span class="k-label">Não está</span><span class="k-val">${s.falta}</span><span class="k-note">não encontrados</span></div>
          <div class="kpi ${s.pend ? 'warn' : ''}"><span class="k-label">Pendentes</span><span class="k-val">${s.pend}</span><span class="k-note">falta conferir</span></div>
        </div>
        ${window.WMS ? WMS.audBotao(a) : ''}
        <form data-form="audCheck" class="field"><label for="aud-q">Conferência rápida</label><div class="inline"><input id="aud-q" class="mono" placeholder="${window.WMS ? 'Etiqueta (ex.: 23), ISBN ou vão (ex.: M1-3-E) e Enter' : 'Digite o número da etiqueta e Enter (ex.: 23)'}" autocomplete="off" autocapitalize="characters"><button class="btn primary">${ic('check')} Está aqui</button></div>
          <span class="hint">${window.WMS ? 'Leia ou digite os livros: cada um já conta como encontrado. Depois leia o vão onde estavam para registrar o local (opcional). Também dá para ler o vão primeiro.' : 'Pegue o livro na estante, digite o número e confirme.'} Para marcar que um livro não está, use o botão na linha dele.</span></form>
        ${window.WMS ? WMS.audPagina(a) : ''}
      </section>
      ${UI.audSheet ? `<section class="panel"><div class="panel-head"><h2>Folha para impressão</h2><button class="btn sm" data-act="audPrint">${ic('print')} Imprimir</button></div><div class="doc-wrap">${audSheet(a, false)}</div></section>` : ''}
      <div class="toolbar"><label class="search"><span class="sr">Buscar</span>${ic('search')}<input id="aud-busca" data-in="audQ" value="${esc(UI.audQ || '')}" placeholder="Título, autor, localização ou código" autocomplete="off"></label></div>
      <div class="seg" role="group" aria-label="Filtro">${[['todos', 'Todos', s.total], ['pend', 'Pendentes', s.pend], ['ok', 'Está aqui', s.ok], ['falta', 'Não está', s.falta], ['fora', 'Emprestados', s.fora]].map(([k, l, n]) => `<button data-act="audF" data-f="${k}" aria-pressed="${F === k}">${l}<span class="n">${n}</span></button>`).join('')}</div>
      <div id="aud-res">${audListHTML(a)}</div>
      ${isAdmin() ? `<button class="btn danger sm" data-act="audCancel" style="justify-self:start">Cancelar auditoria</button>` : ''}`;
  },
  after() { if (UI.audFocus) { UI.audFocus = false; const i = $('#aud-q'); if (i) i.focus(); } }
};

VIEWS.auditoriaRel = {
  render() {
    const a = (S.auditorias || []).find(x => x.id === P.id);
    if (!a) return '<p>Auditoria não encontrada.</p>';
    const s = audStats(a), fin = S.operadores.find(o => o.email === a.concluidaPor);
    const falta = a.itens.filter(i => i.res === 'falta').sort(audOrd), divFora = a.itens.filter(i => i.res === 'ok' && i.fora).sort(audOrd), nc = a.itens.filter(i => i.res === 'nao_conferido').sort(audOrd);
    const tbl = (list, acts) => `<div class="table-wrap cards"><table><thead><tr><th>Código</th><th>Livro</th><th>Localização</th><th>Situação atual</th>${acts ? '<th><span class="sr">Ações</span></th>' : ''}</tr></thead><tbody>
      ${list.map(i => { const ex = exem(i.exId); return `<tr><td data-label="Código"><span class="hash">${i.codigo}</span></td><td class="lead" data-label="Livro"><div class="t">${esc(i.titulo)}</div>${i.obs ? `<div class="s">${esc(i.obs)}</div>` : ''}</td><td data-label="Localização">${esc(i.local)}</td>
        <td data-label="Situação atual">${ex ? pill(ex.status, EX_CLS[ex.status]) : '—'}</td>${acts ? `<td class="actions">${acts(i, ex)}</td>` : ''}</tr>`; }).join('')}</tbody></table></div>`;
    return `<div><button class="back" data-act="go" data-v="auditoria">${ic('back')} Auditoria do acervo</button>
      <div class="page-head"><div><h1>Relatório de auditoria</h1><p class="sub"><span class="mono">${a.id}</span> · ${esc(audEscopo(a))}</p></div><button class="btn" data-act="audSheetRel">${ic('tag')} ${UI.audSheet ? 'Ocultar folha' : 'Relatório para impressão'}</button></div></div>
      <section class="panel"><dl class="facts"><div><dt>Início</dt><dd>${fmtStamp(a.iniciadaEm)}</dd></div><div><dt>Conclusão</dt><dd>${fmtStamp(a.concluidaEm)} · ${esc(fin ? fin.nome : a.concluidaPor)}</dd></div>
        <div><dt>Exemplares</dt><dd>${s.total}</dd></div><div><dt>Encontrados</dt><dd style="color:var(--ok)">${s.ok}</dd></div><div><dt>Não encontrados</dt><dd style="color:${s.falta ? 'var(--bad)' : 'inherit'}">${s.falta}</dd></div>${s.naoConf ? `<div><dt>Não conferidos</dt><dd>${s.naoConf}</dd></div>` : ''}</dl></section>
      ${UI.audSheet ? `<section class="panel"><div class="panel-head"><h2>Relatório para impressão</h2><button class="btn sm" data-act="audPrint" data-id="${a.id}">${ic('print')} Imprimir</button></div><div class="doc-wrap">${audSheet(a, true)}</div></section>` : ''}
      <section class="panel"><h2>Não encontrados (${falta.length})</h2>${falta.length ? `<p class="small muted">Procure de novo antes de dar baixa. Se o livro estava emprestado sem registro, regularize pelo empréstimo.</p>${tbl(falta, (i, ex) => ex && ex.status !== 'Baixado' && isAdmin() ? `<button class="btn sm danger" data-act="audBaixa" data-a="${a.id}" data-id="${i.exId}">Dar baixa como extraviado</button>` : ex && ex.status === 'Baixado' ? '<span class="small muted">Baixa registrada</span>' : '')}` : '<div class="note ok"><b>Nenhum exemplar faltando.</b></div>'}</section>
      ${divFora.length ? `<section class="panel"><h2>Encontrados na estante, mas constavam emprestados (${divFora.length})</h2><p class="small muted">Provável devolução não registrada. Confira e registre a devolução.</p>${tbl(divFora, i => `<button class="btn sm" data-act="go" data-v="emprestados" data-f="ativos" data-q="${i.codigo}">Ver empréstimo</button>`)}</section>` : ''}
      ${nc.length ? `<section class="panel"><h2>Não conferidos (${nc.length})</h2>${tbl(nc)}</section>` : ''}
      ${window.WMS ? WMS.relOutroEnd(a) + WMS.relEstado(a) + WMS.relPend(a) : ''}`;
  }
};

Object.assign(ACT, {
  audTipo(t) { UI.audNovo.tipo = t.dataset.t; render(); },
  audStart() {
    const T = UI.audNovo;
    run(async () => { await api('auditoria.iniciar', { tipo: T.tipo, generos: [...T.gens], enderecos: [...(T.ends || [])] }, { msg: 'Preparando a lista de conferência…' }); UI.audNovo = null; UI.audF = 'todos'; UI.audQ = ''; UI.audSheet = false; render(); toast('Auditoria iniciada'); });
  },
  audMark(t) {
    const a = audAtual(); if (!a) return; const i = a.itens.find(x => x.exId === t.dataset.id); if (!i) return;
    const r = t.dataset.r || '';
    if (r === 'falta' && !i.fora) {
      openModal(`<h2>Marcar como não encontrado</h2><p><span class="mono">${i.codigo}</span> · ${esc(i.titulo)}</p><p class="small muted">Local esperado: ${esc(i.local)}</p>
        <div class="field"><label for="m-audobs">Observação</label><input id="m-audobs" placeholder="Ex.: procurado nas estantes A e B"></div>
        <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn danger" data-act="audFaltaOk" data-id="${i.exId}">Não está</button></div>`);
      return;
    }
    run(async () => {
      await api('auditoria.marcar', { audId: a.id, exId: i.exId, res: r });
      const pd = r === 'ok' && window.WMS ? WMS.marcaLido(i.exId) : [];
      render(); if (pd.length) toast(`${i.codigo}: falta ${pd.join(', ')}. Use "Ajustar" na linha do livro.`, 'bad');
    });
  },
  audFaltaOk(t) {
    const a = audAtual(); if (!a) return;
    run(async () => { await api('auditoria.marcar', { audId: a.id, exId: t.dataset.id, res: 'falta', obs: $('#m-audobs').value.trim() }); closeModal(); render(); });
  },
  audF(t) { UI.audF = t.dataset.f; render(); },
  audSheet() { UI.audSheet = !UI.audSheet; render(); },
  audSheetRel() { UI.audSheet = !UI.audSheet; render(); },
  audPrint(t) { const a = t.dataset.id ? S.auditorias.find(x => x.id === t.dataset.id) : audAtual(); if (a) printHTML(audSheet(a, a.status !== 'andamento'), 'doc-print'); },
  audFinish() {
    const a = audAtual(); if (!a) return; const s = audStats(a);
    openModal(`<h2>Concluir auditoria</h2><dl class="facts"><div><dt>Está aqui</dt><dd>${s.ok}</dd></div><div><dt>Não está</dt><dd>${s.falta}</dd></div><div><dt>Pendentes</dt><dd>${s.pend}</dd></div><div><dt>Emprestados</dt><dd>${s.fora}</dd></div></dl>
      ${s.pend ? `<div class="note warn"><span>${plural(s.pend, 'exemplar ainda não foi conferido e será registrado', 'exemplares ainda não foram conferidos e serão registrados')} como <b>Não conferido</b>.</span></div>` : '<div class="note ok"><b>Todos os exemplares foram conferidos.</b></div>'}
      ${window.WMS ? WMS.avisosConcluir() : ''}
      <p class="small muted">Depois de concluída, a auditoria não pode mais ser alterada. O relatório fica no histórico.</p>
      <div class="modal-actions"><button class="btn" data-act="close">Voltar</button><button class="btn primary" data-act="audFinishOk" ${window.WMS && WMS.filaAud() ? 'disabled' : ''}>Concluir e ver relatório</button></div>`);
  },
  audFinishOk() { const a = audAtual(); if (!a) return; if (window.WMS && WMS.filaAud()) { toast('Ainda há leituras aguardando conexão. Espere o envio.', 'bad'); return; } run(async () => { await api('auditoria.concluir', { audId: a.id }); UI.audSheet = false; closeModal(); go('auditoriaRel', { id: a.id }); }); },
  audCancel() {
    openModal(`<h2>Cancelar auditoria?</h2><p class="muted">As conferências feitas até agora ficam no histórico como auditoria cancelada, sem relatório.</p>
      <div class="modal-actions"><button class="btn" data-act="close">Voltar</button><button class="btn danger" data-act="audCancelOk">Cancelar auditoria</button></div>`);
  },
  audCancelOk() { const a = audAtual(); if (!a) return; run(async () => { await api('auditoria.cancelar', { audId: a.id }); closeModal(); render(); toast('Auditoria cancelada'); }); },
  audBaixa(t) {
    const ex = exem(t.dataset.id);
    openModal(`<h2>Dar baixa como extraviado</h2><p><span class="mono">${ex.codigo}</span> · ${esc(obra(ex.obraId).titulo)}</p><p class="small muted">O exemplar sai do acervo ativo. O número ${fmtNum(ex.num)} não será reaproveitado e o histórico é mantido.</p>
      <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn danger" data-act="audBaixaOk" data-id="${ex.id}" data-a="${t.dataset.a}">Dar baixa</button></div>`);
  },
  audBaixaOk(t) { run(async () => { await api('auditoria.baixa', { audId: t.dataset.a, exId: t.dataset.id }); closeModal(); render(); toast('Baixa registrada'); }); },
});
Object.assign(FORM, {
  audCheck() {
    const a = audAtual(), inp = $('#aud-q'), v = inp.value; if (!a || !v.trim()) return;
    if (window.WMS) { // livros e vãos, em qualquer ordem
      run(async () => { const r = await WMS.audEntrada(v); UI.audFocus = true; render(); toast(r.msg, r.tipo === 'ok' ? 'ok' : 'bad'); });
      return;
    }
    const pc = parseCodigo(v);
    if (!pc) { toast('Digite o número da etiqueta (ex.: 23) ou o código completo.', 'bad'); return; }
    const i = a.itens.find(x => x.num === pc.num);
    if (!i) {
      const ex = exByNum(pc.num);
      toast(ex ? `${ex.codigo} não faz parte desta auditoria${a.tipo === 'genero' ? ` (gênero ${generoNome(obra(ex.obraId).genero)})` : ex.status === 'Baixado' ? ' (exemplar baixado)' : ' (cadastrado depois do início)'}.` : `Nenhum exemplar com o número ${fmtNum(pc.num)}. Se o livro está na estante, ele pode não ter sido cadastrado.`, 'bad');
      inp.select(); return;
    }
    if (pc.sigla && !i.codigo.endsWith('-' + pc.sigla)) { toast(`O número ${fmtNum(pc.num)} é ${i.codigo}, não ${pc.sigla}. Confira a etiqueta.`, 'bad'); inp.select(); return; }
    if (i.res === 'ok') { toast(`${i.codigo} já estava conferido.`); inp.value = ''; inp.focus(); return; }
    run(async () => {
      await api('auditoria.marcar', { audId: a.id, exId: i.exId, res: 'ok' }, { msg: 'Registrando…' });
      UI.audFocus = true; render();
      toast(i.fora ? `${i.codigo} encontrado, mas consta emprestado (${i.comQuem}). Fica como divergência.` : `${i.codigo} · ${i.titulo}: está aqui`, i.fora ? 'bad' : 'ok');
    });
  },
});
Object.assign(INP, { audQ(el) { UI.audQ = el.value; $('#aud-res').innerHTML = audListHTML(audAtual()); } });
Object.assign(CHG, { audGen(el) { el.checked ? UI.audNovo.gens.add(el.dataset.s) : UI.audNovo.gens.delete(el.dataset.s); render(); } });

/* ---- versão 2.6: WhatsApp (abre a conversa com a mensagem pronta; o operador confere e envia) ---- */
function waNumero(u) {
  const t = digits(menorResp(u) ? (u.respTelefone || u.telefone) : (u.telefone || u.respTelefone)); if (t.length < 10) return '';
  return t.length <= 11 ? '55' + t : t;
}
function waMsg(tipo, u, titulo, data, dias) {
  const nome = String((menorResp(u) ? u.respNome : u.nome) || '').split(' ')[0], de = menorResp(u) ? ` (${String(u.nome).split(' ')[0]})` : '';
  const ini = `Olá, ${nome}! Aqui é da Biblioteca Luzes de Aruanda.`;
  if (tipo === 'atraso') return `${ini} O livro "${titulo}"${de} venceu em ${fmtD(data)}${dias ? ` (${plural(dias, 'dia', 'dias')} de atraso)` : ''}. Pode devolver assim que possível? Se precisar de mais tempo, fale com a gente.`;
  if (tipo === 'lembrete') return `${ini} Lembrete: o livro "${titulo}"${de} vence em ${fmtD(data)}. Se precisar, dá para renovar.`;
  if (tipo === 'separado') return `${ini} O livro "${titulo}"${de} está separado para você até ${fmtD(data)}. É só passar na biblioteca para retirar.`;
  return ini;
}
function waBtn(u, msg, rot) {
  const n = u && waNumero(u); if (!n) return '';
  return `<a class="btn sm wa-btn" href="https://wa.me/${n}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener" title="Abrir o WhatsApp com a mensagem pronta">${ic('wa')} ${rot}</a>`;
}
function avisoSeparado(exId, nome) {
  const ex = exem(exId) || {}, o = obra(ex.obraId) || {}, sol = (S.solicitacoes || []).find(x => x.exId === exId && x.status === 'pendente'), u = sol && user(sol.userId);
  openModal(`<h2>Separe este livro</h2><div class="note warn"><b>${esc(o.titulo)} (${ex.codigo})</b><span>${esc(nome)} estava na lista de espera. O livro fica separado para essa pessoa${sol ? ` até ${fmtD(sol.expiraEm.slice(0, 10))}` : ''}: não volte para a estante.</span></div>
    <p class="small muted">${u && u.email ? 'A pessoa já recebeu um e-mail. ' : ''}Se quiser, avise também pelo WhatsApp.</p>
    <div class="modal-actions">${u && sol ? waBtn(u, waMsg('separado', u, o.titulo, sol.expiraEm.slice(0, 10)), 'Avisar pelo WhatsApp') : ''}<button class="btn primary" data-act="close">Entendi</button></div>`);
}

/* ---- versão 2.6: receber livros (devolução rápida pelo código) ---- */
function rcAdd(txt) {
  const R = UI.rc; txt = String(txt || '').trim(); if (!txt) return { ok: false, msg: 'Digite ou leia a etiqueta.' };
  let ex = null; const isbn = digits(txt);
  if (/^97[89]\d{10}$/.test(isbn)) { const o = obraPorIsbn(isbn); const cs = o ? S.exemplares.filter(e => e.obraId === o.id && activeLoans().some(l => l.exId === e.id && !l.pendente) && !R.itens.some(i => i.exId === e.id)) : []; if (cs.length > 1) return { ok: false, msg: `${o.titulo}: ${cs.length} exemplares emprestados. Leia a etiqueta.` }; ex = cs[0]; if (!ex) return { ok: false, msg: o ? `${o.titulo}: nenhum exemplar emprestado.` : `O ISBN ${isbn} não está no catálogo.` }; }
  else { const pc = parseCodigo(txt); if (!pc) return { ok: false, msg: 'Digite o número da etiqueta (ex.: 42).' }; ex = exByNum(pc.num); if (!ex) return { ok: false, msg: `Nenhum exemplar com o número ${fmtNum(pc.num)}.` }; }
  if (R.itens.some(i => i.exId === ex.id)) return { ok: false, msg: `${ex.codigo} já está na lista.` };
  const l = activeLoans().find(x => x.exId === ex.id);
  if (!l) return { ok: false, msg: `${ex.codigo} não está emprestado (${ex.status.toLowerCase()}).` };
  if (l.pendente) return { ok: false, msg: `${ex.codigo}: o empréstimo ainda aguarda o protocolo assinado. Anexe ou cancele o protocolo.` };
  R.itens.push({ exId: ex.id, loanId: l.id, estado: ex.estado && ex.estado !== 'Danificado' ? ex.estado : 'Bom', cond: 'ok', st: '' });
  const st = loanSt(l);
  return { ok: true, msg: `${ex.codigo} · ${obra(ex.obraId).titulo} · ${user(l.userId).nome}${st.code === 'atrasado' ? ` · ${st.note}` : ''}` };
}
VIEWS.receber = {
  render() {
    const R = UI.rc = UI.rc || { itens: [], msg: '' }, pend = R.itens.filter(i => !i.st);
    const linha = (i, k) => {
      const ex = exem(i.exId), o = obra(ex.obraId), l = S.emprestimos.find(x => x.id === i.loanId), u = user(l.userId), st = loanSt(l);
      if (i.st === 'ok') { const sol = (S.solicitacoes || []).find(x => x.exId === ex.id && x.status === 'pendente');
        return `<li class="rc-item feito"><div class="rc-top"><span class="td-t"><b>${esc(o.titulo)}</b><span class="small muted"><span class="mono">${ex.codigo}</span> · ${esc(u.nome)}</span></span>${pill('Devolvido', 'ok')}</div>
          <span class="rc-dest">${i.sep ? `${ic('hourglass')} Separe para ${esc(i.sep)} (lista de espera) ${sol ? waBtn(user(sol.userId), waMsg('separado', user(sol.userId), o.titulo, sol.expiraEm.slice(0, 10)), 'Avisar') : ''}` : ex.status === 'Disponível' ? `${ic('pin')} Guardar em <b class="mono">${esc(ex.local || 'sem endereço')}</b>` : `Vai para: ${esc(ex.status.toLowerCase())}`}</span></li>`; }
      return `<li class="rc-item ${st.code === 'atrasado' ? 'late' : ''}"><div class="rc-top"><span class="td-t"><b>${esc(o.titulo)}</b><span class="small muted"><span class="mono">${ex.codigo}</span> · ${esc(u.nome)} · ${pill(st.label, st.cls)} ${st.note}</span>${l.estadoRetirada ? `<span class="small muted">Na retirada: ${esc(l.estadoRetirada)}</span>` : ''}${i.st === 'erro' ? `<span class="small" style="color:var(--bad)">${esc(i.erro)}</span>` : ''}</span>
        <button class="icon-btn" data-act="rcDel" data-k="${k}" aria-label="Tirar da lista">${ic('x')}</button></div>
        <div class="inline wrap"><span class="seg sm" role="group" aria-label="Estado físico">${['Bom', 'Desgastado', 'Danificado'].map(e => `<button type="button" data-act="rcEst" data-k="${k}" data-e="${e}" aria-pressed="${i.estado === e}">${e}</button>`).join('')}</span>
          <label class="check small"><input type="checkbox" data-ch="rcManut" data-k="${k}" ${i.cond === 'manutencao' ? 'checked' : ''}> Mandar para manutenção</label>
          <button type="button" class="btn sm ghost" data-act="devolver" data-id="${l.id}">Avaria ou outra data…</button></div></li>`;
    };
    return `<div class="page-head"><div><h1>Receber livros</h1><p class="sub">Leia ou digite a etiqueta de cada livro devolvido. O sistema acha o empréstimo; confira o estado e registre todos de uma vez.</p></div>
      <button class="btn" data-act="go" data-v="emprestados" data-f="ativos">${ic('list')} Livros emprestados</button></div>
      <section class="panel"><form data-form="rcAdd" class="field"><label for="rc-q">Etiqueta ou ISBN</label><div class="inline"><input id="rc-q" class="mono" placeholder="Ex.: 42 · Enter para incluir" autocomplete="off" autocapitalize="characters"><button class="btn" aria-label="Incluir">${ic('plus')}</button>${window.WMS ? `<button type="button" class="btn" data-act="rcCam" aria-label="Ler com a câmera">${ic('scan')}</button>` : ''}</div></form>
        ${R.msg ? `<div class="note bad"><span>${esc(R.msg)}</span></div>` : ''}
        ${R.itens.length ? `<ul class="rc-lista">${R.itens.map(linha).join('')}</ul>` : '<p class="small muted">Nenhum livro lido ainda.</p>'}
        ${pend.length ? `<button class="btn primary lg" data-act="rcOk" style="margin-top:12px">${ic('check')} Registrar ${plural(pend.length, 'devolução', 'devoluções')}</button>` : R.itens.length ? `<button class="btn" data-act="rcNovo" style="margin-top:12px">Receber outros livros</button>` : ''}</section>`;
  },
  after() { const i = $('#rc-q'); if (i && window.innerWidth > 900) i.focus(); }
};

/* ---- versão 2.6: lista de espera (na tela da obra) ---- */
function esperaPainel(o) {
  const l = (S.esperas || []).filter(w => w.obraId === o.id && ['aguardando', 'separado'].includes(w.status)).sort((a, b) => (a.status === 'separado' ? 0 : 1) - (b.status === 'separado' ? 0 : 1) || String(a.criadaEm).localeCompare(String(b.criadaEm)));
  const exs = S.exemplares.filter(e => e.obraId === o.id && e.status !== 'Baixado'), disp = exs.some(e => e.status === 'Disponível');
  if (!l.length && (disp || !exs.length)) return '';
  let pos = 0;
  return `<section class="panel"><div class="panel-head"><h2>Lista de espera${l.length ? ` (${l.length})` : ''}</h2>${disp ? '' : `<button class="btn sm" data-act="espAdd" data-obra="${o.id}">${ic('plus')} Incluir pessoa</button>`}</div>
    ${l.length ? `<ul class="esp-lista">${l.map(w => { const u = user(w.userId) || {}, sol = w.solId && (S.solicitacoes || []).find(x => x.id === w.solId); if (w.status === 'aguardando') pos++;
      return `<li class="td-i ${w.status === 'separado' ? 'warn' : ''}"><span class="td-ic">${w.status === 'separado' ? ic('hourglass') : `<b>${pos}º</b>`}</span><span class="td-t"><b>${esc(u.nome || '')}</b><span class="small muted">${w.status === 'separado' && sol ? `separado até ${fmtD(sol.expiraEm.slice(0, 10))}` : `desde ${fmtD(String(w.criadaEm).slice(0, 10))}`} · ${w.origem === 'portal' ? 'pelo portal' : 'no balcão'}</span></span>
        <span class="td-a">${w.status === 'separado' && sol ? waBtn(u, waMsg('separado', u, o.titulo, sol.expiraEm.slice(0, 10)), 'Avisar') : ''}<button class="btn sm ghost" data-act="espSair" data-id="${w.id}">Tirar</button></span></li>`; }).join('')}</ul>`
      : '<p class="small muted">Todos os exemplares estão emprestados ou separados. Inclua quem quer o livro: quando um voltar, ele fica separado para o primeiro da fila e a pessoa recebe um e-mail.</p>'}</section>`;
}

// versão 2.6: busca e atalhos do Início
Object.assign(INP, { inBusca(el) { UI.inQ = el.value; const r = $('#in-res'); if (r) r.innerHTML = inicioBuscaRes(el.value); } });
Object.assign(FORM, { inBusca() { const b = $('#in-res .bs-i'); if (b) b.click(); } });
Object.assign(ACT, {
  inTodas() { UI.inTodas = !UI.inTodas; render(); },
  inLer() {
    WMS.lerUm(r => {
      if (r.tipo === 'ex') go('obra', { id: r.ex.obraId });
      else if (r.tipo === 'end') { UI.est = UI.est || { q: '', sel: new Set() }; UI.est.hi = new Set([r.en.id]); go('estantes'); }
    });
  },
  inIncompletos() {
    const l = S.obras.filter(o => WMS.pendencias(o).length).sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR')), exDe = o => S.exemplares.find(e => e.obraId === o.id && e.status !== 'Baixado');
    openModal(`<h2>Cadastro incompleto</h2><p class="small muted">${plural(l.length, 'obra', 'obras')} sem capa ou sem algum dado.</p>
      <ul class="td-lista" style="max-height:60vh;overflow:auto">${l.slice(0, 200).map(o => { const ex = exDe(o); return `<li class="td-i"><span class="td-t"><b>${esc(o.titulo)}</b><span class="small muted">Falta: ${WMS.pendencias(o).join(', ')}${ex ? ` · ${esc(ex.local || '')}` : ''}</span></span><span class="td-a">${ex ? `<button class="btn sm primary" data-act="wmsAjustar" data-id="${ex.id}">Ajustar</button>` : ''}</span></li>`; }).join('')}</ul>
      <div class="modal-actions"><button class="btn" data-act="close">Fechar</button></div>`);
  },
});

Object.assign(ACT, {
  rcDel(t) { UI.rc.itens.splice(+t.dataset.k, 1); render(); },
  rcEst(t) { const i = UI.rc.itens[+t.dataset.k]; if (!i) return; i.estado = t.dataset.e; if (i.estado === 'Danificado') i.cond = 'manutencao'; render(); },
  rcNovo() { UI.rc = { itens: [], msg: '' }; render(); },
  rcCam() { WMS.leitorLivre({ titulo: 'Receber livros', placeholder: 'Nº da etiqueta ou ISBN', dica: 'Leia a etiqueta de cada livro devolvido. Toque em Concluir no fim para conferir e registrar.', pronto: 'Leia a etiqueta do livro.',
    painel: () => `<p class="small"><b>${plural(UI.rc.itens.filter(i => !i.st).length, 'livro', 'livros')}</b> para registrar.</p>`,
    onRead(txt) { const r = rcAdd(txt); return { tipo: r.ok ? 'ok' : 'bad', msg: r.msg }; }, fim() { closeModal(); UI.rc.msg = ''; render(); } }); },
  rcOk() {
    const R = UI.rc, l = R.itens.filter(i => !i.st); if (!l.length) return;
    run(async () => {
      for (const i of l) {
        try { const r = await api('emprestimo.devolver', { loanId: i.loanId, dataDev: TODAY(), condicao: i.cond, obs: '', estado: i.estado, estadoObs: '' }, { msg: `Registrando ${(exem(i.exId) || {}).codigo}…` }); i.st = 'ok'; i.sep = r && r.separadoPara || ''; }
        catch (e) { i.st = 'erro'; i.erro = e.message; }
      }
      R.itens.forEach(i => { if (i.st === 'erro') i.st = ''; });
      render(); const ok = l.filter(i => i.st === 'ok').length, sep = l.filter(i => i.sep).length;
      toast(`${plural(ok, 'devolução registrada', 'devoluções registradas')}${sep ? ` · ${plural(sep, 'livro vai', 'livros vão')} para a lista de espera` : ''}`, ok === l.length ? 'ok' : 'bad');
    });
  },
  espAdd(t) {
    UI.espNovo = { obraId: t.dataset.obra, q: '', res: [] };
    openModal(`<h2>Incluir na lista de espera</h2><p class="small muted">${esc((obra(t.dataset.obra) || {}).titulo || '')}</p>
      <form data-form="espBusca" class="field"><label for="esp-q">CPF, matrícula ou nome</label><div class="inline"><input id="esp-q" autocomplete="off" placeholder="CPF, matrícula ou nome"><button class="btn">${ic('search')}</button></div></form><div id="esp-res"></div>
      <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button></div>`);
  },
  espEscolhe(t) { const N = UI.espNovo; run(async () => { const r = await api('espera.entrar', { userId: t.dataset.id, obraId: N.obraId }, { msg: 'Incluindo…' }); closeModal(); render(); toast(`${(user(t.dataset.id) || {}).nome} entrou na lista (${r.posicao}º)`); }); },
  espSair(t) { run(async () => { await api('espera.sair', { id: t.dataset.id }); render(); toast('Retirado da lista de espera'); }); },
});
Object.assign(FORM, {
  rcAdd() { const R = UI.rc, i = $('#rc-q'), r = rcAdd(i.value); R.msg = r.ok ? '' : r.msg; render(); if (!r.ok) { const j = $('#rc-q'); if (j) { j.value = i.value; j.select(); } } },
  espBusca() {
    const v = $('#esp-q').value.trim(), d = digits(v), nq = norm(v);
    const l = /[a-zà-ú]/i.test(v) ? S.usuarios.filter(u => nq.length >= 3 && norm(u.nome).includes(nq)) : d.length === 11 ? usersByCPF(d) : d.length ? S.usuarios.filter(u => u.assocId && u.matricula === +d) : [];
    $('#esp-res').innerHTML = l.length ? `<ul class="esp-lista">${l.slice(0, 8).map(u => `<li class="td-i"><span class="td-t"><b>${esc(u.nome)}</b><span class="small muted">${esc(u.status)}</span></span><span class="td-a"><button class="btn sm primary" data-act="espEscolhe" data-id="${u.id}" ${u.status !== 'Ativo' ? 'disabled' : ''}>Incluir</button></span></li>`).join('')}</ul>` : '<p class="small muted">Ninguém encontrado.</p>';
  },
});
Object.assign(CHG, { rcManut(el) { const i = UI.rc.itens[+el.dataset.k]; if (i) i.cond = el.checked ? 'manutencao' : 'ok'; } });

/* ============ Início ============ */
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
if (configurado() && getToken()) boot(); else render();

/* ---- versão 1.4: assinatura do operador e protocolo em PDF para assinar pelo gov.br ---- */
function processarAssinatura(file) { // fundo transparente, recorte e redução (o mesmo da carteirinha da secretaria)
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const k = Math.min(1, 1400 / Math.max(img.width, img.height)), w = Math.round(img.width * k), h = Math.round(img.height * k);
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h);
      const d = g.getImageData(0, 0, w, h), p = d.data; let x0 = w, y0 = h, x1 = 0, y1 = 0;
      for (let i = 0; i < p.length; i += 4) {
        const lum = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
        if (p[i + 3] < 128 || lum > 185) p[i + 3] = 0;
        else { p[i + 3] = Math.min(255, Math.round((185 - lum) / 120 * 255)); p[i] = Math.min(p[i], 40); p[i + 1] = Math.min(p[i + 1], 40); p[i + 2] = Math.min(p[i + 2], 90); const q = i / 4, x = q % w, y = (q / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (x1 <= x0 || y1 <= y0) { rej(new Error('Não encontrei a assinatura na imagem. Use caneta escura em papel branco.')); return; }
      g.putImageData(d, 0, 0);
      const m = 8; x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(w - 1, x1 + m); y1 = Math.min(h - 1, y1 + m);
      let largura = 640, b64 = '';
      do {
        const sc = Math.min(largura / (x1 - x0 + 1), (largura * 0.3) / (y1 - y0 + 1), 1);
        const o = document.createElement('canvas'); o.width = Math.max(1, Math.round((x1 - x0 + 1) * sc)); o.height = Math.max(1, Math.round((y1 - y0 + 1) * sc));
        o.getContext('2d').drawImage(c, x0, y0, x1 - x0 + 1, y1 - y0 + 1, 0, 0, o.width, o.height);
        b64 = o.toDataURL('image/png').split(',')[1]; largura -= 80;
      } while (b64.length > 40000 && largura > 160);
      if (b64.length > 40000) { rej(new Error('Imagem da assinatura muito detalhada. Tente uma foto mais limpa.')); return; }
      res(b64);
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Não foi possível abrir a imagem.')); };
    img.src = url;
  });
}
const assModal = o => `<h2>Assinatura de ${esc(o.nome)}</h2><p class="small muted">Assine com caneta escura em papel branco e tire uma foto bem iluminada (ou envie uma imagem PNG com fundo transparente). O fundo é removido sozinho. A assinatura sai no campo "Operador responsável" dos protocolos gerados por ${o.email === S.session.email ? 'você' : 'este operador'}.</p>
  <div class="sig-prev">${o.assinatura ? `<img src="data:image/png;base64,${o.assinatura}" alt="Assinatura cadastrada">` : '<span class="muted small">Nenhuma assinatura cadastrada</span>'}</div>
  <div class="modal-actions">${o.assinatura ? `<button class="btn danger" data-act="assRemover" data-email="${esc(o.email)}">Remover</button>` : ''}<button class="btn" data-act="close">Fechar</button>
    <label class="btn primary" for="ass-arq">${o.assinatura ? 'Trocar imagem' : 'Enviar imagem'}</label><input id="ass-arq" type="file" accept="image/*" data-ch="assArquivo" data-email="${esc(o.email)}" class="sr"></div>`;
const opDe = email => S.operadores.find(o => o.email === email);
Object.assign(ACT, {
  assAbrir(t) { openModal(assModal(opDe(t.dataset.email || S.session.email))); },
  assRemover(t) { const e = t.dataset.email; run(async () => { await api('operador.assinatura', { email: e, imagem: '' }); openModal(assModal(opDe(e))); render(); toast('Assinatura removida'); }); },
  protPdf() { const pr = protocolo(UI.prot.id); run(async () => { busy(true, 'Gerando PDF…'); try { baixarBlob(await protocoloPdf(pr), `Protocolo ${pr.id}.pdf`); } finally { busy(false); } }); },
  protEnviar() { run(() => enviarProtocolo(UI.prot.id)); },
});
CHG.assArquivo = el => {
  const f = el.files[0], e = el.dataset.email; if (!f) return;
  run(async () => { const b64 = await processarAssinatura(f); await api('operador.assinatura', { email: e, imagem: b64 }, { msg: 'Salvando assinatura…' }); openModal(assModal(opDe(e))); render(); toast('Assinatura salva'); });
};
function baixarBlob(blob, nome) { const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
let H2P = null; // html2pdf carregado só quando precisa
const carregaH2P = () => H2P || (H2P = new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js'; sc.onload = () => res(window.html2pdf); sc.onerror = () => { H2P = null; rej(new Error('Não foi possível carregar o gerador de PDF. Verifique a internet.')); }; document.head.appendChild(sc); }));
async function protocoloPdf(pr) {
  const h2p = await carregaH2P();
  const box = document.createElement('div'); box.className = 'pdf-render'; box.innerHTML = protocoloDoc(pr); document.body.appendChild(box);
  try { return await h2p().set({ margin: [8, 8, 8, 8], image: { type: 'jpeg', quality: 0.95 }, html2canvas: { scale: 2, backgroundColor: '#ffffff' }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' } }).from(box.firstElementChild).outputPdf('blob'); }
  finally { box.remove(); }
}
const blob64 = b => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = () => rej(new Error('Falha ao ler o PDF.')); fr.readAsDataURL(b); });
async function enviarProtocolo(id, auto) {
  const pr = protocolo(id); if (!pr || pr.status !== 'pendente') return;
  if (!auto) busy(true, 'Gerando PDF…');
  try { const pdf = await blob64(await protocoloPdf(pr)); const r = await api('protocolo.enviar', { protocoloId: id, pdf }, auto ? { silent: true } : { msg: 'Enviando por e-mail…' }); if (VIEW === 'protocolo') render(); toast(`Protocolo enviado para ${r.para} assinar pelo gov.br`); }
  finally { if (!auto) busy(false); }
}
function envioAuto(id) {
  const pr = protocolo(id), l = pr && S.emprestimos.find(x => x.id === pr.loanId), u = l && user(l.userId);
  if (u && (menorResp(u) ? u.respEmail : u.email)) enviarProtocolo(id, true).catch(e => toast('O e-mail com o PDF não foi enviado: ' + e.message + ' Use "Baixar PDF".', 'bad'));
}
function protEnvioHTML(pr, u) {
  const me = opDe(S.session.email), meu = pr.geradoPor === S.session.email;
  if (menorResp(u)) u = Object.assign({}, u, { email: u.respEmail }); // versão 2.5: menor — o PDF vai para o responsável
  return `<div class="prot-envio">${menorResp(user(u.id)) ? `<div class="note info"><span>Menor de idade: quem assina é o responsável legal, <b>${esc(u.respNome)}</b> (${esc(u.respParentesco)}).</span></div>` : ''}${meu && me && !me.assinatura ? `<div class="note warn"><span>Você ainda não cadastrou a sua assinatura; o campo do operador sai em branco. <button class="btn sm" data-act="assAbrir" data-email="${esc(me.email)}">Cadastrar assinatura</button></span></div>` : ''}
    <div class="note info"><b>Assinatura pelo gov.br</b><span>${pr.enviadoEm ? `PDF enviado para ${esc(pr.enviadoPara)} em ${fmtStamp(pr.enviadoEm)}.` : u.email ? 'O PDF ainda não foi enviado por e-mail.' : 'O leitor não tem e-mail cadastrado: baixe o PDF e envie por WhatsApp.'} O leitor assina em assinador.iti.br e devolve o PDF assinado; depois é só anexar aqui.</span>
    <span class="toolbar"><button class="btn sm" data-act="protPdf">${ic('copy')} Baixar PDF</button>${u.email ? `<button class="btn sm" data-act="protEnviar">${pr.enviadoEm ? 'Enviar de novo' : 'Enviar por e-mail'}</button>` : ''}</span></div></div>`;
}

/* ---- versão 1.5: pedidos de retirada feitos pelo portal do leitor ---- */
const solPend = () => (S.solicitacoes || []).filter(x => x.status === 'pendente');
const SOL_CLS = { pendente: 'warn', confirmada: 'ok', recusada: 'bad', expirada: 'mute', cancelada: 'mute' };
function portalInfo(u) {
  const a = (S.acessos || []).find(x => x.userId === u.id);
  return `<div class="note ${a && a.temSenha ? 'ok' : 'info'}"><b>Portal do leitor</b><span>${a && a.temSenha ? `Tem senha. Último acesso: ${a.ultimoLogin ? fmtStamp(a.ultimoLogin) : '—'}.` : 'Ainda não criou a senha.'} ${u.email ? 'Esqueceu ou não recebe o e-mail?' : 'Sem e-mail no cadastro:'} gere um código de acesso e passe para a pessoa.</span>
    <span><button class="btn sm" data-act="leitorCodigo" data-id="${u.id}">Gerar código de acesso</button> <a class="btn sm ghost" href="leitor.html" target="_blank" rel="noopener">Abrir o portal</a></span></div>`;
}
VIEWS.pedidos = {
  render() {
    const pend = solPend().sort((a, b) => a.criadaEm.localeCompare(b.criadaEm)), hist = (S.solicitacoes || []).filter(x => x.status !== 'pendente').sort((a, b) => b.criadaEm.localeCompare(a.criadaEm)).slice(0, 30);
    const linha = x => { const u = user(x.userId) || {}, ex = exem(x.exId) || {}, o = obra(x.obraId) || {};
      return `<tr><td class="lead"><div class="t">${esc(o.titulo || '')}</div><div class="s">${esc(ex.codigo || '')} · ${esc(ex.local || '')}</div></td><td data-label="Leitor">${esc(u.nome || '')}${x.esperaId ? '<div class="s">da lista de espera</div>' : ''}</td>
        <td data-label="Pedido" class="num">${fmtStamp(x.criadaEm)}${x.status === 'pendente' ? `<div class="s">separado até ${fmtD(x.expiraEm.slice(0, 10))}</div>` : ''}</td>
        <td data-label="Situação">${pill(x.status, SOL_CLS[x.status])}${x.motivo ? `<div class="s">${esc(x.motivo)}</div>` : ''}</td>
        <td class="actions">${x.status === 'pendente' ? `${waBtn(u, waMsg('separado', u, o.titulo, x.expiraEm.slice(0, 10)), 'Avisar')}<button class="btn sm primary" data-act="solConfirmar" data-id="${x.id}">Confirmar</button><button class="btn sm" data-act="solRecusar" data-id="${x.id}">Recusar</button>` : x.loanId ? `<button class="btn sm ghost" data-act="go" data-v="emprestados" data-f="todos">Ver empréstimo</button>` : ''}</td></tr>`; };
    const tab = (l, vazio) => l.length ? `<div class="table-wrap cards"><table><thead><tr><th>Livro</th><th>Leitor</th><th>Pedido</th><th>Situação</th><th><span class="sr">Ações</span></th></tr></thead><tbody>${l.map(linha).join('')}</tbody></table></div>` : `<div class="table-wrap"><div class="empty">${vazio}</div></div>`;
    return `<div class="page-head"><div><h1>Pedidos do portal</h1><p class="sub">Livros pedidos pelos leitores no portal. Confirmar gera o empréstimo com o protocolo para assinar; recusar devolve o livro à estante e avisa o leitor por e-mail.</p></div></div>
      ${pend.length && window.WMS ? WMS.separacaoPainel(pend) : ''}${tab(pend, 'Nenhum pedido aguardando.')}<h2 class="small muted" style="margin:18px 0 6px">Últimos respondidos</h2>${tab(hist, 'Nenhum pedido respondido ainda.')}`;
  }
};
Object.assign(ACT, {
  solConfirmar(t) {
    const x = (S.solicitacoes || []).find(y => y.id === t.dataset.id), o = obra(x.obraId) || {}, u = user(x.userId) || {};
    openModal(`<h2>Confirmar pedido</h2><p class="muted">${esc(o.titulo || '')} para ${esc(u.nome || '')}</p>
      <div class="fields"><div class="field"><label for="sc-prev">Devolver até</label><input id="sc-prev" type="date" value="${addDays(TODAY(), S.config.prazo)}" min="${TODAY()}"></div>
      <div class="field"><label for="sc-est">Estado na retirada</label><input id="sc-est" maxlength="300" placeholder="Opcional"></div></div>
      <div class="modal-actions"><button class="btn" data-act="close">Voltar</button><button class="btn primary" data-act="solConfirmarOk" data-id="${x.id}">Confirmar e gerar protocolo</button></div>`);
  },
  solConfirmarOk(t) { run(async () => { const r = await api('solicitacao.confirmar', { id: t.dataset.id, dataPrev: $('#sc-prev').value, estado: $('#sc-est').value }, { msg: 'Gerando protocolo…' }); closeModal(); go('protocolo', { id: r.protocoloId }); envioAuto(r.protocoloId); }); },
  solRecusar(t) { openModal(`<h2>Recusar pedido</h2><p class="small muted">O leitor recebe o motivo por e-mail e o livro volta a ficar disponível.</p><div class="field"><label for="sr-mot">Motivo</label><input id="sr-mot" maxlength="300" placeholder="Ex.: livro em restauração"></div>
    <div class="modal-actions"><button class="btn" data-act="close">Voltar</button><button class="btn danger" data-act="solRecusarOk" data-id="${t.dataset.id}">Recusar</button></div>`); },
  solRecusarOk(t) { run(async () => { await api('solicitacao.recusar', { id: t.dataset.id, motivo: $('#sr-mot').value }); closeModal(); render(); toast('Pedido recusado'); }); },
  leitorCodigo(t) { run(async () => { const r = await api('leitor.gerarCodigo', { userId: t.dataset.id }); openModal(`<h2>Código de acesso</h2><p class="muted">Passe este código para a pessoa. No portal, ela escolhe "Primeiro acesso / esqueci a senha", informa o CPF, o código e cria a senha. Vale por ${r.validade}.</p><p style="font-size:30px;font-weight:700;letter-spacing:6px;text-align:center" class="mono">${r.codigo}</p><div class="modal-actions"><button class="btn primary" data-act="close">Fechar</button></div>`); }); },
});
function pedidosAviso() { // versão 1.5.1: destaque no Início quando há pedidos do portal aguardando
  const p = solPend().sort((a, b) => a.expiraEm.localeCompare(b.expiraEm)); if (!p.length) return '';
  const v = p[0].expiraEm.slice(0, 10), quando = v === TODAY() ? 'hoje' : v === addDays(TODAY(), 1) ? 'amanhã' : `em ${fmtD(v)}`;
  return `<div class="note warn"><b>${plural(p.length, 'pedido de retirada aguardando', 'pedidos de retirada aguardando')} confirmação</b><span>O mais antigo vence ${quando}; depois disso o livro volta para a estante. <button class="btn sm primary" data-act="go" data-v="pedidos">Ver pedidos</button></span></div>`;
}

/* ---- versão 1.6: cantigas (consulta para todos os operadores; cadastro pelo admin ou por quem tem a marca Curimba) ---- */
const podeCant = () => isAdmin() || !!(S.operadores.find(o => o.email === S.session.email) || {}).curimba;
const cSecs = () => (S.cantSecoes || []).filter(x => x.ativa !== false).sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR'));
const secNome = id => { const x = (S.cantSecoes || []).find(y => y.id === id); if (!x) return ''; const pai = x.paiId && (S.cantSecoes || []).find(y => y.id === x.paiId); return pai ? `${pai.nome} › ${x.nome}` : x.nome; };
const toqNome = id => ((S.cantToques || []).find(t => t.id === id) || {}).nome || '';
const ORIGEM = { tradicional: 'Tradicional', autor: 'Autoria conhecida', casa: 'Da casa' };
const ytEmbed = id => `<div class="yt"><iframe src="https://www.youtube-nocookie.com/embed/${id}" title="Vídeo da cantiga" loading="lazy" allow="encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div><p class="small"><a href="https://www.youtube.com/watch?v=${id}" target="_blank" rel="noopener">Abrir no YouTube</a> (se o vídeo não tocar aqui)</p>`;
const secOpts = (sel, vazio) => `<option value="">${vazio}</option>${cSecs().filter(x => !x.paiId).map(p => `<option value="${p.id}" ${sel === p.id ? 'selected' : ''}>${esc(p.nome)}</option>${cSecs().filter(f => f.paiId === p.id).map(f => `<option value="${f.id}" ${sel === f.id ? 'selected' : ''}>  › ${esc(f.nome)}</option>`).join('')}`).join('')}`;
function cantFiltradas() {
  const q = norm(P.q || ''), sec = P.sec || '', toq = P.toq || '';
  return (S.cantigas || []).filter(c => (P.inat || c.ativa) && (!sec || c.secoes.some(id => id === sec || ((S.cantSecoes || []).find(x => x.id === id) || {}).paiId === sec)) && (!toq || c.toqueId === toq) && (!P.casa || c.origem === 'casa') && (!q || norm(c.titulo + ' ' + c.letra).includes(q)))
    .sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'));
}
function cantLista() {
  const l = cantFiltradas(); if (!l.length) return '<div class="table-wrap"><div class="empty">Nenhuma cantiga encontrada.</div></div>';
  return `<div class="table-wrap cards"><table><thead><tr><th>Cantiga</th><th>Seções</th><th>Toque</th><th><span class="sr">Mídia</span></th></tr></thead><tbody>
    ${l.map(c => `<tr class="${c.ativa ? '' : 'dim'}"><td class="lead"><button class="linklike" data-act="cantVer" data-id="${c.id}"><div class="t">${esc(c.titulo)}${c.origem === 'casa' ? ' ' + pill('Da casa', 'ok') : ''}</div><div class="s">${esc((c.letra || '').split('\n')[0])}</div></button></td>
      <td data-label="Seções" class="small">${c.secoes.map(id => esc(secNome(id))).join(', ')}</td><td data-label="Toque">${esc(toqNome(c.toqueId) || '—')}</td>
      <td class="small muted">${[c.youtube ? 'vídeo' : '', c.audioId ? 'áudio' : ''].filter(Boolean).join(' · ')}</td></tr>`).join('')}</tbody></table></div>`;
}
VIEWS.cantigas = {
  render() {
    const f = P.f || 'lista', pode = podeCant();
    const tab = (id, label) => `<button type="button" data-act="cantTab" data-f="${id}" aria-pressed="${f === id}">${label}</button>`;
    return `<div class="page-head"><div><h1>Cantigas</h1><p class="sub">Letras, vídeos e áudios das cantigas da casa, por seção e toque. No portal do leitor, só os associados veem.</p></div>
        ${pode ? `<div class="toolbar"><button class="btn primary" data-act="cantNova">${ic('plus')} Nova cantiga</button></div>` : ''}</div>
      ${pode ? `<div class="seg" role="group" style="margin-bottom:12px">${tab('lista', `Cantigas (${(S.cantigas || []).filter(c => c.ativa).length})`)}${tab('secoes', 'Seções e toques')}</div>` : ''}
      ${f === 'secoes' && pode ? cantSecoesHTML() : `<div class="toolbar"><label class="search" style="flex:1 1 220px"><span class="sr">Buscar</span>${ic('search')}<input data-in="cantQ" value="${esc(P.q || '')}" placeholder="Título ou trecho da letra" autocomplete="off"></label>
        <select data-ch="cantSec" aria-label="Seção">${secOpts(P.sec || '', 'Todas as seções')}</select>
        <select data-ch="cantToq" aria-label="Toque"><option value="">Todos os toques</option>${(S.cantToques || []).filter(t => t.ativa !== false).map(t => `<option value="${t.id}" ${P.toq === t.id ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select>
        <label class="check small"><input type="checkbox" data-ch="cantCasa" ${P.casa ? 'checked' : ''}> Só da casa</label>${pode ? `<label class="check small"><input type="checkbox" data-ch="cantInat" ${P.inat ? 'checked' : ''}> Desativadas</label>` : ''}</div>
        <div id="cant-res">${cantLista()}</div>`}`;
  }
};
function cantSecoesHTML() {
  const all = (S.cantSecoes || []).slice().sort((a, b) => a.ordem - b.ordem), pais = all.filter(x => !x.paiId);
  const linha = (x, sub) => `<div class="row-item" style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;${sub ? 'padding-left:22px' : ''}"><span class="${x.ativa === false ? 'muted' : ''}">${sub ? '› ' : ''}<b>${esc(x.nome)}</b> <span class="small muted">${(S.cantigas || []).filter(c => c.secoes.includes(x.id)).length} cantigas${x.ativa === false ? ' · desativada' : ''}</span></span>
    <span class="toolbar">${sub ? '' : `<button class="btn sm ghost" data-act="secNova" data-pai="${x.id}">${ic('plus')} Subseção</button>`}<button class="btn sm ghost" data-act="secEditar" data-id="${x.id}">${ic('edit')}<span class="sr">Editar</span></button></span></div>`;
  return `<div class="cols2" style="display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(300px,1fr))">
    <section class="panel"><div class="panel-head"><h2>Seções</h2><button class="btn sm primary" data-act="secNova">${ic('plus')} Nova seção</button></div>${pais.map(p => linha(p) + all.filter(f => f.paiId === p.id).map(f => linha(f, true)).join('')).join('')}</section>
    <section class="panel"><div class="panel-head"><h2>Toques</h2><button class="btn sm primary" data-act="toqNovo">${ic('plus')} Novo toque</button></div>${(S.cantToques || []).map(t => `<div class="row-item" style="display:flex;justify-content:space-between;padding:6px 0"><span class="${t.ativa === false ? 'muted' : ''}"><b>${esc(t.nome)}</b> <span class="small muted">${(S.cantigas || []).filter(c => c.toqueId === t.id).length} cantigas</span></span><button class="btn sm ghost" data-act="toqEditar" data-id="${t.id}">${ic('edit')}<span class="sr">Editar</span></button></div>`).join('')}</section></div>`;
}
function cantForm(c) {
  c = c || { secoes: P.sec ? [P.sec] : [], origem: 'tradicional', ativa: true };
  UI.cant = { id: c.id || '', blob: null, url: '' };
  const pais = cSecs().filter(x => !x.paiId), chk = x => `<label class="check small"><input type="checkbox" name="cg-sec" value="${x.id}" ${c.secoes.includes(x.id) ? 'checked' : ''}> ${esc(x.nome)}</label>`;
  return `<h2>${c.id ? 'Editar cantiga' : 'Nova cantiga'}</h2><div class="fields">
    <div class="field full"><label for="cg-tit">Título</label><input id="cg-tit" maxlength="150" value="${esc(c.titulo || '')}" placeholder="Ex.: Ogum yê, meu pai"></div>
    <div class="field full"><span class="lbl" style="font-weight:600">Seções</span><div class="sec-pick">${pais.map(p => `<div>${chk(p)}${cSecs().filter(f => f.paiId === p.id).map(f => `<div style="padding-left:18px">${chk(f)}</div>`).join('')}</div>`).join('')}</div></div>
    <div class="field"><label for="cg-toq">Toque</label><select id="cg-toq"><option value="">—</option>${(S.cantToques || []).filter(t => t.ativa !== false || t.id === c.toqueId).map(t => `<option value="${t.id}" ${c.toqueId === t.id ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select></div>
    <div class="field"><label for="cg-ori">Origem</label><select id="cg-ori" data-ch="cantOri">${Object.keys(ORIGEM).map(k => `<option value="${k}" ${c.origem === k ? 'selected' : ''}>${ORIGEM[k]}</option>`).join('')}</select></div>
    <div class="field" data-ori="autor casa"><label for="cg-aut" id="cg-aut-lb">Autor ou quem recebeu</label><input id="cg-aut" maxlength="150" value="${esc(c.autor || '')}"></div>
    <div class="field" data-ori="casa"><label for="cg-dc">Criada ou recebida em</label><input id="cg-dc" type="date" value="${c.dataCasa || ''}" max="${TODAY()}"></div>
    <div class="field full"><label for="cg-yt">Vídeo do YouTube (link)</label><div class="inline"><input id="cg-yt" value="${c.youtube ? 'https://youtu.be/' + c.youtube : ''}" placeholder="https://www.youtube.com/watch?v=…">${S.geminiOk ? '<button type="button" class="btn sm" data-act="cantTransYt">Transcrever do vídeo</button>' : ''}</div><span class="hint">Para vídeo próprio sem aparecer em buscas, suba no YouTube como "Não listado".</span></div>
    <div class="field full"><span class="lbl" style="font-weight:600">Áudio</span><div id="cg-audio">${cantAudioHTML(c)}</div></div>
    <div class="field full"><label for="cg-letra">Letra</label><textarea id="cg-letra" style="min-height:180px;font-size:15px">${esc(c.letra || '')}</textarea>${S.geminiOk ? '<span class="hint">A transcrição é um rascunho: confira cada verso antes de salvar.</span>' : '<span class="hint">Para transcrever automaticamente, o administrador ativa o Gemini em Configurações.</span>'}</div>
    <div class="field full"><label for="cg-obs">Observações</label><input id="cg-obs" maxlength="500" value="${esc(c.obs || '')}"></div>
    ${c.id ? `<div class="field full"><label class="check"><input type="checkbox" id="cg-ativa" ${c.ativa ? 'checked' : ''}> Cantiga ativa (aparece no portal)</label></div>` : ''}
  </div><div class="modal-actions"><button class="btn" data-act="cantFechar">Cancelar</button><button class="btn primary" data-act="cantSalvar">Salvar</button></div>`;
}
function cantAudioHTML(c) {
  const u = UI.cant || {};
  if (u.rec) return `<div class="note warn" id="cg-rec"><b>Gravando… <span id="cg-tempo">0:00</span></b><span>Cante perto do microfone. Máximo de 10 minutos.</span><span><button type="button" class="btn sm primary" data-act="cantRecParar">Parar</button></span></div>`;
  if (u.blob) return `<audio controls src="${u.url}" style="width:100%"></audio><div class="toolbar"><span class="small muted">Áudio novo (salva junto com a cantiga)</span><button type="button" class="btn sm ghost" data-act="cantRecDescartar">Descartar</button>${S.geminiOk ? '<button type="button" class="btn sm" data-act="cantTransAudio">Transcrever do áudio</button>' : ''}</div>`;
  return `${c && c.audioId ? `<div class="toolbar"><button type="button" class="btn sm" data-act="cantOuvir" data-id="${c.id}">▶ Ouvir áudio salvo</button><button type="button" class="btn sm ghost" data-act="cantAudioRemover" data-id="${c.id}">Remover áudio</button>${S.geminiOk ? `<button type="button" class="btn sm" data-act="cantTransAudio">Transcrever do áudio</button>` : ''}</div><div id="cg-play"></div>` : ''}
    <div class="toolbar"><button type="button" class="btn sm" data-act="cantRec">● Gravar${c && c.audioId ? ' outro' : ''}</button><label class="btn sm ghost">Enviar arquivo<input type="file" accept="audio/*" hidden data-ch="cantArq"></label><label class="btn sm ghost" title="Escolha um vídeo seu (gravação da gira ou vídeo do canal da casa baixado pelo YouTube Studio)">Extrair áudio de um vídeo<input type="file" accept="video/*,.mp4,.mov,.webm,.3gp" hidden data-ch="cantVideo"></label></div>
    <span class="hint">Do YouTube não dá para tirar o áudio (as regras do YouTube não permitem). Para os vídeos da casa, baixe o vídeo pelo YouTube Studio e use "Extrair áudio de um vídeo".</span>`;
}
const cantAtual = () => (S.cantigas || []).find(x => x.id === (UI.cant || {}).id);
const cantRefreshAudio = () => { const el = $('#cg-audio'); if (el) el.innerHTML = cantAudioHTML(cantAtual()); };
function cantOriSync() { const o = $('#cg-ori'); if (!o) return; document.querySelectorAll('[data-ori]').forEach(el => { el.hidden = !el.dataset.ori.split(' ').includes(o.value); }); const lb = $('#cg-aut-lb'); if (lb) lb.textContent = o.value === 'casa' ? 'Autor ou quem recebeu' : 'Autor'; }
function cantPararRec() { const u = UI.cant || {}; if (u.rec) { try { u.rec.stop(); } catch (e) { } } }
async function cantB64() { const u = UI.cant; return u && u.blob ? { mime: u.blob.type || 'audio/webm', dados: await blobB64(u.blob) } : null; }
const blobB64 = b => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = () => rej(new Error('Não foi possível ler o áudio.')); fr.readAsDataURL(b); });
Object.assign(ACT, {
  cantTab(t) { go('cantigas', { f: t.dataset.f }); },
  cantNova() { openModal(cantForm(), 'modal-wide'); cantOriSync(); },
  cantEditar(t) { openModal(cantForm((S.cantigas || []).find(x => x.id === t.dataset.id)), 'modal-wide'); cantOriSync(); },
  cantFechar() { cantPararRec(); closeModal(); },
  cantVer(t) {
    const c = (S.cantigas || []).find(x => x.id === t.dataset.id); UI.cant = { id: c.id };
    openModal(`<h2>${esc(c.titulo)}</h2><p class="small muted">${c.secoes.map(id => esc(secNome(id))).join(' · ')}${c.toqueId ? ' · toque ' + esc(toqNome(c.toqueId)) : ''} · ${ORIGEM[c.origem] || ''}${c.autor ? ': ' + esc(c.autor) : ''}${c.dataCasa ? ' (' + fmtD(c.dataCasa) + ')' : ''}</p>
      ${c.youtube ? ytEmbed(c.youtube) : ''}${c.audioId ? `<div class="toolbar"><button class="btn sm" data-act="cantOuvir" data-id="${c.id}">▶ Ouvir áudio</button></div><div id="cg-play"></div>` : ''}
      <pre class="letra">${esc(c.letra || 'Letra não cadastrada.')}</pre>${c.obs ? `<p class="small muted">${esc(c.obs)}</p>` : ''}
      <div class="modal-actions"><button class="btn" data-act="close">Fechar</button>${podeCant() ? `<button class="btn primary" data-act="cantEditar" data-id="${c.id}">${ic('edit')} Editar</button>` : ''}</div>`, 'modal-wide');
  },
  cantOuvir(t) { run(async () => { const r = await api('cant.audioObter', { id: t.dataset.id }, { msg: 'Carregando o áudio…' }); const el = $('#cg-play'); if (el) el.innerHTML = `<audio controls autoplay src="data:${r.mime};base64,${r.dados}" style="width:100%"></audio>`; }); },
  cantAudioRemover(t) { run(async () => { await api('cant.audioRemover', { id: t.dataset.id }); cantRefreshAudio(); toast('Áudio removido'); }); },
  async cantRec() {
    if (!navigator.mediaDevices || !window.MediaRecorder) { toast('Este navegador não grava áudio. Use "Enviar arquivo".', 'bad'); return; }
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { toast('Não foi possível usar o microfone. Libere o acesso ao microfone para este site.', 'bad'); return; }
    const tipo = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(x => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(x)) || '';
    const rec = new MediaRecorder(stream, tipo ? { mimeType: tipo, audioBitsPerSecond: 64000 } : undefined), partes = [], ini = Date.now();
    UI.cant.rec = rec; rec.ondataavailable = e => e.data.size && partes.push(e.data);
    rec.onstop = () => { stream.getTracks().forEach(tr => tr.stop()); clearInterval(UI.cant.tm); UI.cant.rec = null; const blob = new Blob(partes, { type: (rec.mimeType || tipo || 'audio/webm').split(';')[0] }); if (blob.size) { UI.cant.blob = blob; UI.cant.url = URL.createObjectURL(blob); } cantRefreshAudio(); };
    rec.start(1000); cantRefreshAudio();
    UI.cant.tm = setInterval(() => { const s = Math.floor((Date.now() - ini) / 1000), el = $('#cg-tempo'); if (!$('#cg-rec') || s >= 600) { cantPararRec(); return; } if (el) el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, 500);
  },
  cantRecParar() { cantPararRec(); },
  cantRecDescartar() { UI.cant.blob = null; cantRefreshAudio(); },
  cantTransYt() { const yt = $('#cg-yt').value.trim(); if (!yt) { toast('Cole o link do vídeo primeiro.', 'bad'); return; } run(async () => { const r = await api('cant.transcrever', { youtube: yt }, { msg: 'Transcrevendo o vídeo… (pode levar até 1 minuto)' }); cantPorLetra(r.texto); }); },
  cantTransAudio() { run(async () => { const a = await cantB64(); const r = await api('cant.transcrever', a || { id: UI.cant.id }, { msg: 'Transcrevendo o áudio… (pode levar até 1 minuto)' }); cantPorLetra(r.texto); }); },
  cantSalvar() {
    const v = s => ($(s) ? $(s).value : ''), d = { id: UI.cant.id || undefined, titulo: v('#cg-tit'), secoes: [...document.querySelectorAll('[name=cg-sec]:checked')].map(x => x.value), toqueId: v('#cg-toq'), origem: v('#cg-ori'), autor: v('#cg-aut'), dataCasa: v('#cg-dc'), youtube: v('#cg-yt'), letra: v('#cg-letra'), obs: v('#cg-obs'), ativa: $('#cg-ativa') ? $('#cg-ativa').checked : true };
    if (UI.cant.rec) { toast('Pare a gravação antes de salvar.', 'bad'); return; }
    run(async () => { const r = await api('cant.salvar', d, { msg: 'Salvando…' }); const a = await cantB64(); if (a) await api('cant.audio', Object.assign({ id: r.id }, a), { msg: 'Enviando o áudio…' }); closeModal(); render(); toast('Cantiga salva'); });
  },
  secNova(t) { cantSecModal(null, t.dataset.pai || ''); },
  secEditar(t) { const x = (S.cantSecoes || []).find(y => y.id === t.dataset.id); cantSecModal(x, x.paiId); },
  secSalvar(t) { run(async () => { await api('cant.secao.salvar', { id: t.dataset.id || undefined, nome: $('#sc-nome').value, paiId: $('#sc-pai').value, ordem: $('#sc-ord').value, icone: ($('[name=sc-ic]:checked') || {}).value || '', ativa: $('#sc-at') ? $('#sc-at').checked : true }); closeModal(); render(); toast('Seção salva'); }); },
  toqNovo() { cantToqModal(null); },
  toqEditar(t) { cantToqModal((S.cantToques || []).find(y => y.id === t.dataset.id)); },
  toqSalvar(t) { run(async () => { await api('cant.toque.salvar', { id: t.dataset.id || undefined, nome: $('#tq-nome').value, ativa: $('#tq-at') ? $('#tq-at').checked : true }); closeModal(); render(); toast('Toque salvo'); }); },
  acessoOperador() { UI.operador = true; try { localStorage.setItem('bibAcesso', 'operador'); } catch (e) { } render(); },
  acessoVoltar() { UI.operador = false; UI.loginMsg = ''; try { localStorage.removeItem('bibAcesso'); } catch (e) { } render(); },
  portal() { UI.menu = false; window.open('leitor.html', '_blank', 'noopener'); render(); },
  catMais() { UI.catMax = (UI.catMax || 60) + 60; $('#cat-res').innerHTML = catalogResults(); },
  temaSet(t) { TEMA.set(t.dataset.t); render(); },
  tema() { const o = ['auto', 'claro', 'escuro']; TEMA.set(o[(o.indexOf(TEMA.get()) + 1) % 3]); render(); },
  opCurimba(t) { const o = S.operadores.find(x => x.email === t.dataset.email); run(async () => { await api('operador.curimba', { email: o.email, curimba: !o.curimba }); render(); }); },
  gemSalvar() { const k = $('#c-gem').value.trim(); if (!k) { toast('Cole a chave.', 'bad'); return; } run(async () => { const r = await api('config.gemini', { chave: k }); S.geminiOk = r.geminiOk; render(); toast('Transcrição ativada'); }); },
  gemRemover() { run(async () => { await api('config.gemini', { chave: '' }); S.geminiOk = false; render(); toast('Chave removida'); }); },
});
function cantPorLetra(txt) { const el = $('#cg-letra'); if (!el) return; if (el.value.trim() && !confirmaTroca()) { el.value = el.value.trim() + '\n\n--- transcrição ---\n' + txt; } else el.value = txt; toast('Transcrição pronta: confira a letra antes de salvar.'); }
const confirmaTroca = () => false; // nunca apaga a letra já digitada: a transcrição vai para o fim
function cantSecModal(x, pai) {
  const pais = cSecs().filter(y => !y.paiId && (!x || y.id !== x.id));
  openModal(`<h2>${x ? 'Editar seção' : pai ? 'Nova subseção' : 'Nova seção'}</h2><div class="fields"><div class="field full"><label for="sc-nome">Nome</label><input id="sc-nome" maxlength="80" value="${esc(x ? x.nome : '')}"></div>
    <div class="field"><label for="sc-pai">Dentro de</label><select id="sc-pai"><option value="">— (seção principal)</option>${pais.map(p => `<option value="${p.id}" ${pai === p.id ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></div>
    <div class="field"><label for="sc-ord">Ordem</label><input id="sc-ord" type="number" min="1" value="${x ? x.ordem : ''}" placeholder="automática"></div>
    <div class="field full"><span class="lbl" style="font-weight:600">Ícone no portal</span><div class="ic-pick">${Object.keys(ICONES_SEC).map(k => `<label title="${k}"><input type="radio" name="sc-ic" value="${k}" ${(x && x.icone ? x.icone : iconeSecPadrao(x ? x.nome : '')) === k ? 'checked' : ''}><span>${svgSec(k)}</span></label>`).join('')}</div></div>
    ${x ? `<div class="field full"><label class="check"><input type="checkbox" id="sc-at" ${x.ativa !== false ? 'checked' : ''}> Ativa</label></div>` : ''}</div>
    <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn primary" data-act="secSalvar" data-id="${x ? x.id : ''}">Salvar</button></div>`);
}
function cantToqModal(x) {
  openModal(`<h2>${x ? 'Editar toque' : 'Novo toque'}</h2><div class="field"><label for="tq-nome">Nome do toque</label><input id="tq-nome" maxlength="60" value="${esc(x ? x.nome : '')}"></div>${x ? `<label class="check"><input type="checkbox" id="tq-at" ${x.ativa !== false ? 'checked' : ''}> Ativo</label>` : ''}
    <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn primary" data-act="toqSalvar" data-id="${x ? x.id : ''}">Salvar</button></div>`);
}
Object.assign(CHG, {
  cantSec(el) { P.sec = el.value; $('#cant-res').innerHTML = cantLista(); }, cantToq(el) { P.toq = el.value; $('#cant-res').innerHTML = cantLista(); },
  cantCasa(el) { P.casa = el.checked ? '1' : ''; $('#cant-res').innerHTML = cantLista(); }, cantInat(el) { P.inat = el.checked ? '1' : ''; $('#cant-res').innerHTML = cantLista(); },
  cantOri() { cantOriSync(); },
  cantArq(el) { const f = el.files[0]; if (!f) return; if (f.size > 15 * 1024 * 1024) { toast('Áudio maior que 15 MB.', 'bad'); return; } UI.cant.blob = f; UI.cant.url = URL.createObjectURL(f); cantRefreshAudio(); },
});
INP.cantQ = el => { P.q = el.value; $('#cant-res').innerHTML = cantLista(); };

/* ---- versão 1.7: biblioteca virtual (PDF lido só na tela, pelo portal do leitor) ---- */
const AUTORIZ = { dominio: 'Domínio público', propria: 'Publicação própria da casa', autorizado: 'Autorizado pelo autor ou editora', pendente: 'Aguardando autorização (não aparece no portal)' };
const MB = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' MB';
function digLista() {
  const q = norm(P.q || ''), l = (S.digitais || []).filter(d => (P.inat || d.ativo) && (!q || norm(`${d.titulo} ${d.autor}`).includes(q))).sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'));
  if (!l.length) return `<div class="table-wrap"><div class="empty">${(S.digitais || []).length ? 'Nenhum livro digital encontrado.' : 'Nenhum livro digital ainda. Clique em "Novo livro digital".'}</div></div>`;
  const lt = S.leiturasDig || {};
  return `<div class="table-wrap cards"><table><thead><tr><th>Livro</th><th>Autorização</th><th>PDF</th><th>Leituras</th></tr></thead><tbody>
    ${l.map(d => `<tr class="${d.ativo ? '' : 'dim'}"><td class="lead"><button class="linklike dig-row" data-act="digEditar" data-id="${d.id}">${d.capa ? `<img src="${d.capa}" alt="">` : `<span class="dig-sem">${ic('tablet')}</span>`}<span><span class="t">${esc(d.titulo)}</span><span class="s">${esc(d.autor || '—')}${d.genero ? ' · ' + esc(generoNome(d.genero)) : ''}</span></span></button></td>
      <td data-label="Autorização" class="small">${esc(AUTORIZ[d.autorizacao] || '—')}</td>
      <td data-label="PDF">${(d.partes || []).length ? esc(MB(d.tamanho)) : pill('sem PDF', 'warn')}${d.ativo ? '' : ' ' + pill('desativado', 'mute')}</td>
      <td data-label="Leituras">${lt[d.id] || 0}</td></tr>`).join('')}</tbody></table></div>`;
}
VIEWS.virtual = {
  render() {
    return `<div class="page-head"><div><h1>Biblioteca Virtual</h1><p class="sub">Livros em PDF para os leitores lerem na tela, pelo portal, sem baixar nem imprimir. Cada página leva o nome do leitor como marca d'água.</p></div>
        <div class="toolbar"><button class="btn" data-act="digLote">${ic('upload')} Importar vários PDFs</button><button class="btn primary" data-act="digNovo">${ic('plus')} Novo livro digital</button></div></div>
      <div class="note"><b>Publique só o que pode ser publicado</b><span>Livros em domínio público (no Brasil, em geral autor falecido há mais de 70 anos), publicações da própria casa ou com autorização por escrito do autor ou da editora.</span></div>
      <div class="toolbar"><label class="search" style="flex:1 1 220px"><span class="sr">Buscar</span>${ic('search')}<input data-in="digQ" value="${esc(P.q || '')}" placeholder="Título ou autor" autocomplete="off"></label>
        <label class="check small"><input type="checkbox" data-ch="digInat" ${P.inat ? 'checked' : ''}> Desativados</label></div>
      <div id="dig-res">${digLista()}</div>`;
  }
};
function digForm(d) {
  d = d || { autorizacao: '', ativo: true, partes: [] }; UI.dig = { id: d.id || '', capa: d.capa || '', pdf: null, capaPdf: '', isbn: '' };
  const gens = (S.generos || []).slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')), obras = S.obras.slice().sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'));
  return `<h2>${d.id ? 'Editar livro digital' : 'Novo livro digital'}</h2><div class="fields">
    <div class="field full"><span class="lbl" style="font-weight:600">Arquivo PDF ${d.id && (d.partes || []).length ? '(atual: ' + MB(d.tamanho) + ')' : ''}</span><div class="inline wrap"><label class="btn sm ${d.id ? '' : 'primary'}">${d.id && (d.partes || []).length ? 'Trocar PDF' : 'Escolher PDF'}<input type="file" accept="application/pdf,.pdf" hidden data-ch="digPdf"></label><span class="hint" id="dg-pdf-nome">Até 20 MB.${d.id ? '' : ' Comece pelo PDF: o sistema lê o arquivo e preenche o que conseguir.'}</span></div></div>
    <div class="field full" id="dg-auto"></div>
    <div class="field full"><label for="dg-tit">Título</label><input id="dg-tit" maxlength="200" value="${esc(d.titulo || '')}"></div>
    <div class="field"><label for="dg-aut">Autor</label><input id="dg-aut" maxlength="150" value="${esc(d.autor || '')}"></div>
    <div class="field"><label for="dg-ano">Ano</label><input id="dg-ano" inputmode="numeric" maxlength="4" value="${esc(d.ano || '')}"></div>
    <div class="field"><label for="dg-gen">Gênero</label><select id="dg-gen"><option value="">—</option>${gens.map(g => `<option value="${g.sigla}" ${d.genero === g.sigla ? 'selected' : ''}>${esc(g.nome)}</option>`).join('')}</select></div>
    <div class="field"><label for="dg-obra">Mesmo livro no catálogo físico (opcional)</label><select id="dg-obra"><option value="">—</option>${obras.map(o => `<option value="${o.id}" ${d.obraId === o.id ? 'selected' : ''}>${esc(o.titulo)}${o.autor ? ' — ' + esc(o.autor) : ''}</option>`).join('')}</select></div>
    <div class="field full"><label for="dg-desc">Descrição (aparece para o leitor)</label><textarea id="dg-desc" maxlength="1000" style="min-height:70px">${esc(d.descricao || '')}</textarea></div>
    <div class="field"><label for="dg-autz">Autorização para publicar</label><select id="dg-autz" data-ch="digAutz"><option value="">Escolha…</option>${Object.keys(AUTORIZ).map(k => `<option value="${k}" ${d.autorizacao === k ? 'selected' : ''}>${AUTORIZ[k]}</option>`).join('')}</select></div>
    <div class="field" id="dg-obs-f" ${d.autorizacao === 'autorizado' ? '' : 'hidden'}><label for="dg-obs">Quem autorizou e como</label><input id="dg-obs" maxlength="300" value="${esc(d.autorizacaoObs || '')}" placeholder="Ex.: e-mail da editora em 10/11/2026"></div>
    <p class="field full small muted">No portal, a Biblioteca Virtual é exclusiva dos associados com as mensalidades em dia.</p>
    <div class="field full"><span class="lbl" style="font-weight:600">Capa</span><div class="capa-linha"><span id="dg-capa-prev" class="dig-capa">${d.capa ? `<img src="${esc(d.capa)}" alt="">` : ic('tablet')}</span>
      <div class="inline wrap"><button type="button" class="btn sm" data-act="digCapasNet">${ic('search')} Buscar na internet</button><button type="button" class="btn sm" data-act="digCapaPdf" ${UI.dig.capaPdf ? '' : 'hidden'} id="dg-capa-pdf">Usar a 1ª página do PDF</button><label class="btn sm">Escolher imagem<input type="file" accept="image/*" hidden data-ch="digCapa"></label><button type="button" class="btn sm ghost" data-act="digCapaTirar">Tirar</button></div></div>
      <div id="dg-capas"></div><span class="hint">Ao escolher o PDF, a 1ª página vira a capa; as capas da internet aparecem abaixo para trocar.</span></div>
    ${d.id ? `<div class="field full"><label class="check"><input type="checkbox" id="dg-ativo" ${d.ativo ? 'checked' : ''}> Ativo (aparece no portal)</label></div>` : ''}
  </div><div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn primary" data-act="digSalvar">Salvar</button></div>`;
}
function capaReduzida(file, alt = 420, max = 44000) { // versão 1.10: no máximo 44 mil caracteres (a célula da planilha aceita 50 mil)
  return new Promise((res, rej) => { const img = new Image(), url = URL.createObjectURL(file); img.onload = () => {
    const h = Math.min(alt, img.naturalHeight), w = Math.round(img.naturalWidth * h / img.naturalHeight), cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url);
    let q = 0.82, s = cv.toDataURL('image/jpeg', q); while (s.length > max && q > 0.3) { q -= 0.12; s = cv.toDataURL('image/jpeg', q); } s.length > max ? rej(new Error('Imagem grande demais para capa.')) : res(s); };
    img.onerror = () => rej(new Error('Não foi possível ler a imagem.')); img.src = url; });
}
async function digEnviarPdf(id, file) {
  const PARTE = 3 * 1024 * 1024, total = Math.ceil(file.size / PARTE), envio = 'up' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  for (let i = 0; i < total; i++) await api('dig.upload', { id, envio, parte: i, total, dados: await blobB64(file.slice(i * PARTE, (i + 1) * PARTE)) }, { msg: `Enviando o PDF… parte ${i + 1} de ${total}` });
}
Object.assign(ACT, {
  digNovo() { openModal(digForm()); },
  digEditar(t) { openModal(digForm((S.digitais || []).find(x => x.id === t.dataset.id))); },
  digCapaTirar() { UI.dig.capa = ''; $('#dg-capa-prev').innerHTML = ic('tablet'); marcaCapa('#dg-capas', ''); },
  digSalvar() {
    const v = s => ($(s) ? $(s).value : ''), u = UI.dig, d = { id: u.id || undefined, titulo: v('#dg-tit'), autor: v('#dg-aut'), ano: v('#dg-ano'), genero: v('#dg-gen'), obraId: v('#dg-obra'), descricao: v('#dg-desc'), autorizacao: v('#dg-autz'), autorizacaoObs: v('#dg-obs'), capa: u.capa, ativo: $('#dg-ativo') ? $('#dg-ativo').checked : true };
    if (!u.id && !u.pdf) { toast('Escolha o arquivo PDF.', 'bad'); return; }
    run(async () => { const r = await api('dig.salvar', d, { msg: 'Salvando…' }); if (u.pdf) await digEnviarPdf(r.id, u.pdf); closeModal(); render(); toast(u.pdf ? 'Livro digital salvo com o PDF' : 'Livro digital salvo'); });
  },
});
Object.assign(CHG, {
  digInat(el) { P.inat = el.checked ? '1' : ''; $('#dig-res').innerHTML = digLista(); },
  digAutz(el) { $('#dg-obs-f').hidden = el.value !== 'autorizado'; },
  digCapa(el) { const f = el.files[0]; if (!f) return; run(async () => { UI.dig.capa = await capaReduzida(f); $('#dg-capa-prev').innerHTML = `<img src="${UI.dig.capa}" alt="">`; }); },
  digPdf(el) { const f = el.files[0]; if (!f) return; if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') { toast('Escolha um arquivo PDF.', 'bad'); return; } if (f.size > 25 * 1024 * 1024) { toast(`PDF com ${MB(f.size)}: o limite é 25 MB. Comprima o arquivo (ex.: ilovepdf.com → Comprimir PDF) e tente de novo.`, 'bad'); el.value = ''; return; } UI.dig.pdf = f; $('#dg-pdf-nome').textContent = `${f.name} (${MB(f.size)})`; lerPdfCadastro(f).catch(e => { const n = $('#dg-auto'); if (n) n.innerHTML = `<div class="note warn"><span>Não consegui ler o PDF para preencher (${esc(e.message || 'erro')}). Preencha à mão; o envio funciona do mesmo jeito.</span></div>`; }); },
});
INP.digQ = el => { P.q = el.value; $('#dig-res').innerHTML = digLista(); };

/* ---- versão 1.8: ícones das seções (painel do portal) e extração do áudio de um vídeo (no navegador, em MP3) ---- */
const ICONES_SEC = {
  estrela: '<path d="M12 3l2.6 5.6 6.1.6-4.6 4.1 1.3 6-5.4-3.1-5.4 3.1 1.3-6L3.3 9.2l6.1-.6z"/>',
  pessoas: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c.6-3.4 3-5.5 6-5.5s5.4 2.1 6 5.5"/><circle cx="17" cy="9" r="2.6"/><path d="M15.5 14.6c2.6.1 4.6 2 5 5.4"/>',
  lotus: '<path d="M12 19c-4-1.5-6-5-6-9 3 1 5 3.5 6 9zM12 19c4-1.5 6-5 6-9-3 1-5 3.5-6 9zM12 19c-1.5-3-1.5-8 0-13 1.5 5 1.5 10 0 13z"/><path d="M3 19h18"/>',
  chapeu: '<path d="M7 15c0-4 1.5-8 5-8s5 4 5 8"/><path d="M2.5 15.5c3 2.2 16 2.2 19 0-3.5-1-15.5-1-19 0z"/>',
  livro: '<path d="M3 5.5C5.5 4 8.5 4 12 6c3.5-2 6.5-2 9-.5V19c-2.5-1.5-5.5-1.5-9 .5-3.5-2-6.5-2-9-.5z"/><path d="M12 6v13.5"/>',
  nota: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  tambor: '<ellipse cx="12" cy="6" rx="6" ry="2.5"/><path d="M6 6l1.5 13h9L18 6"/><path d="M8 9.5l4 3 4-3"/>',
  vela: '<path d="M12 3c1.5 2 1.5 3.5 0 5-1.5-1.5-1.5-3 0-5z"/><rect x="9" y="9" width="6" height="11" rx="1"/>',
  folha: '<path d="M5 19C5 10 10 5 20 4c-1 10-6 15-15 15z"/><path d="M5 19l8-8"/>',
  onda: '<path d="M2 11c2.5-3 5-3 7.5 0s5 3 7.5 0 3.5-2 5-1"/><path d="M2 17c2.5-3 5-3 7.5 0s5 3 7.5 0 3.5-2 5-1"/>',
  raio: '<path d="M13 2L5 13h6l-1 9 8-11h-6z"/>',
  coracao: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  espada: '<path d="M14.5 3H20v5.5L10 18.5 5.5 14z"/><path d="M7 16l-3.5 3.5M5 13l6 6"/>',
  flecha: '<path d="M4 20L19 5"/><path d="M13 4h7v7"/><path d="M4 20l1.5-5 3.5 3.5z"/>',
};
const svgSec = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES_SEC[k] || ICONES_SEC.nota}</svg>`;
function iconeSecPadrao(nome) {
  const n = norm(nome), r = [[/defuma/, 'vela'], [/bater|cabeca/, 'tambor'], [/oxum|ibejada|cosme/, 'coracao'], [/iemanja|marinheiro/, 'onda'], [/iansa|xango/, 'raio'], [/ogum/, 'espada'], [/oxossi|caboclo|jurema/, 'flecha'], [/boiadeiro|baiano/, 'chapeu'], [/preto velho|pretos velhos|linha/, 'pessoas'], [/oxala|abertura|encerramento|gira/, 'estrela'], [/orixa/, 'lotus'], [/doutrina|hino/, 'livro'], [/mata|folha|erva/, 'folha']];
  return (r.find(([re]) => re.test(n)) || [0, 'nota'])[1];
}
const LAME = ['https://cdnjs.cloudflare.com/ajax/libs/lamejs/1.2.1/lame.min.js', 'https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lame.min.js'];
const scriptUnico = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
async function carregaLame() { if (window.lamejs) return; for (const u of LAME) { try { await scriptUnico(u); if (window.lamejs) return; } catch (e) { } } throw new Error('Não foi possível carregar o conversor de áudio. Confira a internet e tente de novo.'); }
async function extrairAudio(file, prog) {
  if (file.size > 400 * 1024 * 1024) throw new Error('Vídeo maior que 400 MB. Corte só o trecho da cantiga antes (no próprio celular, em Editar → Cortar).');
  prog('Lendo o vídeo…'); const buf = await file.arrayBuffer();
  const Ctx = window.AudioContext || window.webkitAudioContext, ac = new Ctx(); let audio;
  try { audio = await ac.decodeAudioData(buf); } catch (e) { throw new Error('Não foi possível ler o áudio deste vídeo. Vídeos MP4 do celular costumam funcionar; tente outro arquivo.'); } finally { try { ac.close(); } catch (e) { } }
  if (audio.duration > 15 * 60) throw new Error('O vídeo tem mais de 15 minutos. Corte só o trecho da cantiga antes.');
  prog('Separando o áudio…'); const sr = 44100, off = new OfflineAudioContext(1, Math.ceil(audio.duration * sr), sr), src = off.createBufferSource();
  src.buffer = audio; src.connect(off.destination); src.start(); const mono = (await off.startRendering()).getChannelData(0);
  await carregaLame(); const enc = new lamejs.Mp3Encoder(1, sr, 96), BL = 1152, pcm = new Int16Array(BL), partes = [];
  for (let i = 0; i < mono.length; i += BL) {
    const n = Math.min(BL, mono.length - i); for (let j = 0; j < n; j++) { const s = Math.max(-1, Math.min(1, mono[i + j])); pcm[j] = s < 0 ? s * 0x8000 : s * 0x7fff; }
    const b = enc.encodeBuffer(n === BL ? pcm : pcm.subarray(0, n)); if (b.length) partes.push(new Uint8Array(b));
    if ((i / BL) % 300 === 0) { prog(`Convertendo para MP3… ${Math.round(i / mono.length * 100)}%`); await new Promise(r => setTimeout(r)); }
  }
  const fim = enc.flush(); if (fim.length) partes.push(new Uint8Array(fim));
  return new Blob(partes, { type: 'audio/mpeg' });
}
Object.assign(CHG, {
  cantVideo(el) {
    const f = el.files[0]; if (!f) return; el.value = ''; const box = $('#cg-audio');
    const prog = m => { if (box) box.innerHTML = `<div class="note"><b>${esc(m)}</b><span>Pode levar alguns segundos. Não feche esta janela.</span></div>`; };
    run(async () => { try { const b = await extrairAudio(f, prog); if (b.size > 15 * 1024 * 1024) throw new Error('O áudio ficou maior que 15 MB. Corte o vídeo em um trecho menor.'); UI.cant.blob = b; UI.cant.url = URL.createObjectURL(b); cantRefreshAudio(); toast(`Áudio extraído (${MB(b.size)}). Ele será salvo junto com a cantiga.`); } catch (e) { cantRefreshAudio(); throw e; } });
  },
});

/* ---- versão 1.10: capas (internet, 1ª página do PDF, foto) e leitura do PDF no cadastro do livro digital ---- */
const gbCapa = u => u ? u.replace(/^http:/, 'https:').replace(/&edge=curl/, '') : '';
async function buscarCapas({ isbn, titulo, autor }) {
  const out = [], add = u => { if (u && !out.includes(u)) out.push(u); }, i = String(isbn || '').replace(/[^0-9X]/gi, ''), a1 = String(autor || '').split(',')[0].trim();
  const key = CFG.GOOGLE_BOOKS_KEY ? '&key=' + encodeURIComponent(CFG.GOOGLE_BOOKS_KEY) : '';
  const gb = async q => { const r = await fetch('https://www.googleapis.com/books/v1/volumes?maxResults=6&q=' + encodeURIComponent(q) + key); if (!r.ok) return []; return ((await r.json()).items || []).map(it => gbCapa(((it.volumeInfo || {}).imageLinks || {}).thumbnail)).filter(Boolean); };
  const ol = async q => { const r = await fetch('https://openlibrary.org/search.json?limit=6&fields=cover_i&' + q); if (!r.ok) return []; return ((await r.json()).docs || []).filter(d => d.cover_i).map(d => `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg`); };
  const t = [], nIsbn = i.length >= 10 ? 2 : 0, doIsbn = new Set();
  if (i.length >= 10) { t.push(gb('isbn:' + i)); t.push(Promise.resolve([`https://covers.openlibrary.org/b/isbn/${i}-M.jpg?default=false`])); }
  if (titulo) { t.push(gb(`intitle:${titulo}${a1 ? ' inauthor:' + a1 : ''}`)); t.push(ol('title=' + encodeURIComponent(titulo) + (a1 ? '&author=' + encodeURIComponent(a1) : ''))); }
  (await Promise.allSettled(t.map(x => comPrazo(x, 9000)))).forEach((r, k) => { if (r.status === 'fulfilled') r.value.forEach(u => { add(u); if (k < nIsbn && u) doIsbn.add(u); }); });
  // confere se a imagem existe de verdade (sem capa a Open Library responde 404) e mede o tamanho.
  // versão 2.6: as capas achadas pelo ISBN vêm primeiro e, entre elas, a de maior resolução (a "melhor capa")
  const med = await Promise.all(out.slice(0, 12).map((u, k) => new Promise(res => { const im = new Image(); const fim = v => res(v); im.onload = () => fim(im.naturalWidth > 40 && im.naturalHeight > 60 ? { u, k, a: im.naturalWidth * im.naturalHeight } : null); im.onerror = () => fim(null); setTimeout(() => fim(null), 8000); im.src = u; })));
  const ok = med.filter(Boolean);
  ok.sort((x, y) => (doIsbn.has(y.u) - doIsbn.has(x.u)) || (y.a - x.a) || (x.k - y.k));
  buscarCapas.isbn = doIsbn;
  return ok.map(x => x.u).slice(0, 8);
}
const capasGrade = (l, act, extra = '') => l.length ? `<div class="capas-grade">${l.map(u => `<button type="button" class="capa-op" data-act="${act}" data-url="${esc(u)}" ${extra} aria-pressed="false" aria-label="Usar esta capa"><img src="${esc(u)}" alt="" loading="lazy"></button>`).join('')}</div>`
  : '<p class="small muted" style="margin:6px 0 0">Nenhuma capa encontrada na internet.</p>';
const marcaCapa = (box, url) => document.querySelectorAll(box + ' .capa-op').forEach(b => b.setAttribute('aria-pressed', b.dataset.url === url));
const capaPrev = (sel, url, vazio) => { $(sel).innerHTML = url ? `<img src="${esc(url)}" alt="">` : ic(vazio); };
async function capaDaPagina(pdf) {
  const pg = await pdf.getPage(1), v0 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: 420 / v0.height }), cv = document.createElement('canvas');
  cv.width = Math.round(vp.width); cv.height = Math.round(vp.height); const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  await pg.render({ canvasContext: ctx, viewport: vp }).promise;
  let q = 0.8, s = cv.toDataURL('image/jpeg', q); while (s.length > 44000 && q > 0.3) { q -= 0.1; s = cv.toDataURL('image/jpeg', q); } return s.length <= 44000 ? s : '';
}
const PDFJS_APP = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
const tituloUtil = t => t && t.length > 2 && !/^(untitled|sem t[ií]tulo|microsoft word|documento?\s*\d*$)|\.(docx?|pdf|odt|rtf)$/i.test(t);
async function lerPdfCadastro(f) {
  const nota = t => { const n = $('#dg-auto'); if (n) n.innerHTML = `<div class="note info"><span>${t}</span></div>`; }, u = UI.dig;
  nota('Lendo o PDF para preencher o cadastro…');
  if (!window.pdfjsLib) await scriptUnico(PDFJS_APP + 'pdf.min.js'); pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_APP + 'pdf.worker.min.js';
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false }).promise;
  if (UI.dig !== u) return; // o formulário foi fechado
  const info = ((await pdf.getMetadata().catch(() => ({}))) || {}).info || {}, tMeta = String(info.Title || '').trim(), aMeta = String(info.Author || '').trim();
  const feitos = [], pre = (sel, v, rot) => { const el = $(sel); if (el && v && !el.value.trim()) { el.value = v; feitos.push(rot); } };
  // capa: 1ª página (vira a capa se ainda não houver uma)
  try { u.capaPdf = await capaDaPagina(pdf); if (u.capaPdf) { $('#dg-capa-pdf').hidden = false; if (!u.capa) { u.capa = u.capaPdf; capaPrev('#dg-capa-prev', u.capa, 'tablet'); feitos.push('capa (1ª página)'); } } } catch (e) { }
  // texto das primeiras páginas: procura o ISBN e serve para o Gemini
  let texto = ''; for (let i = 1; i <= Math.min(pdf.numPages, 6) && texto.length < 15000; i++) { try { texto += (await (await pdf.getPage(i)).getTextContent()).items.map(x => (x.str || '') + (x.hasEOL ? '\n' : ' ')).join('') + '\n'; } catch (e) { } }
  const temTexto = texto.replace(/\s/g, '').length >= 40, mi = texto.replace(/[‐-―]/g, '-').match(/97[89](?:[-\s]?\d){10}/);
  let livro = null; if (mi) { u.isbn = mi[0].replace(/\D/g, ''); try { livro = (await buscarIsbn(u.isbn)).res; } catch (e) { } }
  pre('#dg-tit', (livro && livro.titulo) || (tituloUtil(tMeta) ? tMeta : ''), 'título'); pre('#dg-aut', (livro && livro.autor) || (aMeta && !/^(user|usu[aá]rio|admin|autor)$/i.test(aMeta) ? aMeta : ''), 'autor'); pre('#dg-ano', livro && livro.ano, 'ano');
  let obs = temTexto ? '' : ' O PDF parece escaneado (só imagem): não há texto para ler.';
  // versão 1.10.1: o Gemini só é chamado pelo botão, em segundo plano (o plano gratuito às vezes demora minutos)
  u.texto = temTexto ? texto : ''; u.meta = [tMeta && 'Título: ' + tMeta, aMeta && 'Autor: ' + aMeta].filter(Boolean).join('; ');
  if (temTexto && !S.geminiOk) obs += ' A descrição e o gênero podem ser sugeridos pelo Gemini quando a chave estiver cadastrada em Configurações.';
  const ob = S.obras.find(o => (u.isbn && digits(o.isbn) === u.isbn) || (norm(o.titulo) && norm(o.titulo) === norm($('#dg-tit').value)));
  if (ob && !$('#dg-obra').value) { $('#dg-obra').value = ob.id; feitos.push('ligação com o catálogo físico'); }
  nota(`${feitos.length ? `<b>Preenchido a partir do PDF: ${feitos.join(', ')}.</b> Revise antes de salvar.` : 'O PDF não trouxe nada novo para preencher.'}${u.isbn ? ` ISBN encontrado: ${u.isbn}.` : ''}${obs}`);
  if (u.texto && S.geminiOk) $('#dg-auto').insertAdjacentHTML('beforeend', `<div id="dg-gem" style="margin-top:8px"><button type="button" class="btn sm" data-act="digSugerir">Sugerir descrição e gênero com o Gemini</button></div>`);
  if ($('#dg-tit').value.trim() || u.isbn) ACT.digCapasNet();
}
function capasFaltamLinha(o) {
  const c = UI.cf[o.id]; if (!c) return '';
  return `<div class="cf-row"><label class="check"><input type="checkbox" data-ch="cfMarca" data-id="${o.id}" ${c.esc ? (o.isbn && !o.semIsbn ? 'checked' : '') : 'disabled'}> <span><b>${esc(o.titulo)}</b><br><span class="small muted">${esc(o.autor)}${o.isbn ? ' · ' + esc(o.isbn) : ''}</span></span></label>
    ${c.lista.length && !(o.isbn && !o.semIsbn) ? '<span class="small muted">Sem ISBN: achada pelo título, confira antes de marcar.</span>' : ''}${c.lista.length ? capasGrade(c.lista, 'cfEsc', `data-id="${o.id}"`) : '<p class="small muted" style="margin:0">Não encontrada. Dá para tirar uma foto da capa na tela da obra.</p>'}</div>`;
}
Object.assign(ACT, {
  obCapaBuscar() {
    const isbn = $('#f-semisbn') && $('#f-semisbn').checked ? '' : ($('#f-isbn').value || ''), titulo = $('#f-titulo').value.trim(), autor = $('#f-autor').value.trim();
    if (!titulo && digits(isbn).length < 10) { toast('Preencha o ISBN ou o título primeiro.', 'bad'); return; }
    $('#ob-capas').innerHTML = '<p class="small muted" style="margin:6px 0 0">Procurando capas na internet…</p>';
    buscarCapas({ isbn, titulo, autor }).then(l => {
      const b = $('#ob-capas'); if (!b) return;
      const auto = !UI.obCapa && l.length && buscarCapas.isbn && buscarCapas.isbn.has(l[0]); if (auto) { UI.obCapa = l[0]; capaPrev('#ob-capa-prev', UI.obCapa, 'book'); }
      b.innerHTML = (auto ? '<p class="small muted" style="margin:6px 0 4px">Escolhi a capa de maior resolução achada pelo ISBN. Toque em outra para trocar.</p>' : '') + capasGrade(l, 'obCapaUsar'); marcaCapa('#ob-capas', UI.obCapa);
    });
  },
  obCapaUsar(t) { UI.obCapa = t.dataset.url; capaPrev('#ob-capa-prev', UI.obCapa, 'book'); marcaCapa('#ob-capas', UI.obCapa); },
  obCapaTirar() { UI.obCapa = ''; capaPrev('#ob-capa-prev', '', 'book'); marcaCapa('#ob-capas', ''); },
  digCapasNet() {
    const titulo = ($('#dg-tit') || {}).value || '', autor = ($('#dg-aut') || {}).value || '';
    if (!titulo.trim() && !UI.dig.isbn) { toast('Preencha o título primeiro.', 'bad'); return; }
    $('#dg-capas').innerHTML = '<p class="small muted" style="margin:6px 0 0">Procurando capas na internet…</p>'; const u = UI.dig;
    buscarCapas({ isbn: u.isbn, titulo: titulo.trim(), autor }).then(l => { const b = $('#dg-capas'); if (b && UI.dig === u) { b.innerHTML = capasGrade(l, 'digCapaUsar'); marcaCapa('#dg-capas', u.capa); } });
  },
  digSugerir(t) {
    const u = UI.dig; if (!u || !u.texto) { toast('Este PDF não tem texto para o Gemini ler.', 'bad'); return; }
    const box = $('#dg-gem'); box.innerHTML = '<div class="note info"><span>O Gemini está lendo o PDF… Pode continuar preenchendo e até salvar: se a sugestão chegar, ela só completa os campos vazios.</span></div>';
    const fim = new Promise((_, rej) => setTimeout(() => rej(new Error('O Gemini demorou mais de 40 segundos (o plano gratuito às vezes fica lento).')), 40000));
    Promise.race([api('dig.sugerir', { texto: u.texto, meta: u.meta }, { silent: true }), fim]).then(g => {
      if (UI.dig !== u || !$('#dg-gem')) return; const feitos = [], pre = (sel, v, rot) => { const el = $(sel); if (el && v && !el.value.trim()) { el.value = v; feitos.push(rot); } };
      pre('#dg-tit', g.titulo, 'título'); pre('#dg-aut', g.autor, 'autor'); pre('#dg-ano', g.ano, 'ano'); pre('#dg-desc', g.descricao, 'descrição'); if (g.genero && !$('#dg-gen').value) { $('#dg-gen').value = g.genero; feitos.push('gênero'); }
      $('#dg-gem').innerHTML = `<div class="note ok"><span>${feitos.length ? `<b>O Gemini preencheu: ${feitos.join(', ')}.</b> Revise antes de salvar.` : 'O Gemini não trouxe nada novo: os campos já estavam preenchidos.'}</span></div>`;
    }).catch(e => { if (UI.dig !== u || !$('#dg-gem')) return; $('#dg-gem').innerHTML = `<div class="note warn"><span>${esc(e.message)} Preencha à mão ou tente de novo daqui a pouco.</span><button type="button" class="btn sm" data-act="digSugerir" style="margin-top:6px">Tentar de novo</button></div>`; });
  },
  digCapaUsar(t) { UI.dig.capa = t.dataset.url; capaPrev('#dg-capa-prev', UI.dig.capa, 'tablet'); marcaCapa('#dg-capas', UI.dig.capa); },
  digCapaPdf() { if (!UI.dig.capaPdf) return; UI.dig.capa = UI.dig.capaPdf; capaPrev('#dg-capa-prev', UI.dig.capa, 'tablet'); marcaCapa('#dg-capas', ''); },
  capasFaltam() {
    const f = catalogFiltro(), todas = S.obras.filter(o => !o.capa && f(o)), l = todas.sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR')).slice(0, 60); UI.cf = {};
    if (!l.length) { toast(P.cat || P.q ? 'Nenhuma obra sem capa com este filtro.' : 'Todas as obras já têm capa.'); return; }
    openModal(`<h2>Buscar capas que faltam</h2><p class="small">Procurando na internet as capas de ${plural(l.length, 'obra sem capa', 'obras sem capa')}${P.cat ? ` de ${esc(generoNome(P.cat))}` : ''}${P.q ? ` com "${esc(P.q)}"` : ''}${todas.length > 60 ? ' (60 por vez)' : ''}. Confira cada uma: marque as certas e, se precisar, clique em outra opção.</p>
      <p class="small muted" id="cf-prog">Procurando… 0 de ${l.length}</p><div id="cf-res" class="cf-lista"></div>
      <div class="modal-actions"><button class="btn" data-act="close">Fechar</button><button class="btn primary" data-act="capasSalvar" id="cf-salvar" disabled>Salvar as marcadas</button></div>`);
    let i = 0, feitos = 0; const um = async () => { while (i < l.length) { const o = l[i++]; if (!$('#cf-res')) return; let lista = []; try { lista = await buscarCapas({ isbn: o.semIsbn ? '' : o.isbn, titulo: o.titulo, autor: o.autor }); } catch (e) { }
      UI.cf[o.id] = { lista, esc: lista[0] || '' }; const box = $('#cf-res'); if (!box) return; box.insertAdjacentHTML('beforeend', capasFaltamLinha(o)); if (o.isbn && !o.semIsbn) marcaCapa(`#cf-res .cf-row:last-child`, UI.cf[o.id].esc);
      $('#cf-prog').textContent = `Procurando… ${++feitos} de ${l.length}`; $('#cf-salvar').disabled = !Object.values(UI.cf).some(c => c.esc); } };
    Promise.all([um(), um(), um()]).then(() => { const p = $('#cf-prog'); if (p) { const n = Object.values(UI.cf).filter(c => c.esc).length; p.textContent = `Pronto: capa encontrada para ${n} de ${l.length}.`; } });
  },
  cfEsc(t) { const c = UI.cf[t.dataset.id]; if (!c) return; c.esc = t.dataset.url; const row = t.closest('.cf-row'); row.querySelectorAll('.capa-op').forEach(b => b.setAttribute('aria-pressed', b === t)); const cb = row.querySelector('input'); cb.disabled = false; cb.checked = true; },
  capasSalvar() {
    const capas = [...document.querySelectorAll('#cf-res input[data-ch=cfMarca]:checked')].map(cb => ({ id: cb.dataset.id, capa: UI.cf[cb.dataset.id].esc })).filter(x => x.capa);
    if (!capas.length) { toast('Marque pelo menos uma capa.', 'bad'); return; }
    run(async () => { const r = await api('obra.capas', { capas }, { msg: 'Salvando as capas…' }); closeModal(); render(); toast(`${plural(r.n, 'capa salva', 'capas salvas')}`); });
  },
});
Object.assign(CHG, {
  // versão 2.6: foto da capa/ficha → Gemini sugere os dados (só completa campos vazios)
  obFotoLer(el) {
    const fs = [...el.files].slice(0, 2); el.value = ''; if (!fs.length) return;
    const nota = (h, cls = 'info') => { const n = $('#gb-note'); if (n) n.innerHTML = `<div class="note ${cls}"><span>${h}</span></div>`; };
    nota(`O Gemini está lendo ${fs.length > 1 ? 'as fotos' : 'a foto'}… Pode continuar preenchendo; a sugestão só completa os campos vazios.`);
    const reduz = f => new Promise((ok, err) => { const u = URL.createObjectURL(f), im = new Image(); im.onload = () => { const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', 0.82).split(',')[1]); }; im.onerror = () => { URL.revokeObjectURL(u); err(new Error('Não consegui abrir a foto.')); }; im.src = u; });
    const fim = new Promise((_, rej) => setTimeout(() => rej(new Error('O Gemini demorou mais de 60 segundos (o plano gratuito às vezes fica lento).')), 60000));
    Promise.all(fs.map(reduz)).then(ds => Promise.race([api('obra.lerFoto', { imagens: ds.map(data => ({ mime: 'image/jpeg', data })) }, { silent: true }), fim])).then(async g => {
      if (!$('#f-titulo')) return;
      const feitos = [], pre = (sel, v, rot) => { const el2 = $(sel); if (el2 && !el2.disabled && v && !el2.value.trim()) { el2.value = v; feitos.push(rot); } };
      pre('#f-titulo', g.titulo, 'título'); pre('#f-autor', g.autor, 'autor'); pre('#f-editora', g.editora, 'editora'); pre('#f-ano', g.ano, 'ano'); pre('#f-edicao', g.edicao, 'edição');
      if (g.idioma && $('#f-idioma') && (!$('#f-idioma').value.trim() || $('#f-idioma').value === 'Português' && feitos.length === 0)) { $('#f-idioma').value = g.idioma; }
      if (g.genero && $('#f-genero') && !$('#f-genero').value) { $('#f-genero').value = g.genero; CHG.obraGen && CHG.obraGen($('#f-genero')); feitos.push('gênero'); }
      let extra = '';
      if (g.isbn && $('#f-isbn') && !$('#f-isbn').disabled && !digits($('#f-isbn').value)) {
        $('#f-isbn').value = g.isbn; feitos.push('ISBN');
        try { const r = (await buscarIsbn(g.isbn)).res; if (r) { pre('#f-titulo', r.titulo, 'título'); pre('#f-autor', r.autor, 'autor'); pre('#f-editora', r.editora, 'editora'); pre('#f-ano', r.ano, 'ano'); extra = ` Com o ISBN, também consultei ${esc(r.fontes.join(' + '))}.`; } } catch (e) { }
        if (!UI.obCapa && $('#ob-capas')) ACT.obCapaBuscar();
      }
      nota(feitos.length ? `<b>O Gemini preencheu: ${[...new Set(feitos)].join(', ')}.</b> Revise antes de salvar; ele pode errar letras.${extra}` : 'O Gemini não trouxe nada novo: os campos já estavam preenchidos ou a foto não estava legível.', feitos.length ? 'ok' : 'warn');
    }).catch(e => nota(`${esc(e.message)} Tente uma foto mais nítida e bem iluminada, ou preencha à mão.`, 'warn'));
  },
  obCapaFoto(el) { const f = el.files[0]; el.value = ''; if (!f) return; run(async () => { const blob = await recortarCapa(f); if (!blob) return; UI.obCapa = await capaReduzida(blob, 300, 20000); capaPrev('#ob-capa-prev', UI.obCapa, 'book'); marcaCapa('#ob-capas', ''); toast('Capa pronta. Salve a obra para gravar.'); }); },
  cfMarca(el) { const c = UI.cf[el.dataset.id]; if (c) el.closest('.cf-row').querySelectorAll('.capa-op').forEach(b => b.setAttribute('aria-pressed', el.checked && b.dataset.url === c.esc)); },
});

/* ---- versão 1.11: importar vários PDFs de uma vez (lê cada arquivo no navegador, revisa numa tabela e envia um por um) ---- */
const GEN_PALAVRAS = { ERV: /\b(erva|ervas|fitoter|planta|plantas|chas?\b|banhos? de|defumac|folhas? sagrad|herbal|medicinais)/, UMB: /\b(umbanda|umbandista|exus?\b|pomba ?gira|preto velho|pretos velhos|caboclos?|terreiro|ponto riscado|ponto cantado|baianos|boiadeiro|marinheiro)/,
  AFR: /\b(candombl|afro|ioruba|yoruba|nag[oô]|ifa\b|odu|axe\b|orix)/, ESP: /\b(espirit|kardec|mediunidade|medium|perispirito|reencarna|chico xavier|evangelho segundo)/, ESO: /\b(esoter|magia|magico|tarot|taro\b|astrolog|cabala|chakra|cristais|wicca|ocult|runas|feiti)/,
  FIL: /\b(filosof)/, HIS: /\b(historia|historico)/, BIO: /\b(biografia|memorias)/, POE: /\b(poesia|poemas?)/, INF: /\b(infantil|criancas?)/, AUT: /\b(autoajuda|auto-ajuda|afirmac|prosperidade|lei da atracao|autoestima|autoconhecimento)/ };
function generoPorPalavras(principal, texto) {
  const ok = Object.keys(GEN_PALAVRAS).filter(g => (S.generos || []).some(x => x.sigla === g)), a = norm(principal), t = norm(texto);
  const g1 = ok.find(g => GEN_PALAVRAS[g].test(a)); if (g1) return g1; // título, nome do arquivo e o que vier entre colchetes
  let melhor = '', n = 0; ok.forEach(g => { const m = (t.match(new RegExp(GEN_PALAVRAS[g].source, 'g')) || []).length; if (m > n) { n = m; melhor = g; } });
  return n >= 2 ? melhor : '';
}
const nomeArquivo = f => { const t = nomeArq0(f); return t === t.toLowerCase() ? tituloBonito(t.toUpperCase()) : tituloBonito(t); }; // nome todo em minúsculas ou maiúsculas vira "Título Bonito"
const nomeArq0 = f => f.name.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/^[\s\-–—.]+|[\s\-–—.]+$/g, '').replace(/\s{2,}/g, ' ').trim();
function linhaLote(r, i) {
  const gens = (S.generos || []).slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return `<tr data-i="${i}" class="${r.estado === 'ok' ? 'lote-ok' : r.estado === 'erro' ? 'lote-erro' : ''}"><td><input type="checkbox" data-ch="loteMarca" data-i="${i}" ${r.marcado ? 'checked' : ''} ${r.estado === 'ok' || r.bloqueio ? 'disabled' : ''} aria-label="Enviar ${esc(r.titulo)}"></td>
    <td><span class="dig-capa">${r.capa ? `<img src="${r.capa}" alt="">` : ic('tablet')}</span></td>
    <td><input class="lote-in" data-in="loteTit" data-i="${i}" value="${esc(r.titulo)}" aria-label="Título"><span class="small muted">${esc(r.arquivo)} · ${MB(r.tamanho)}${r.isbn ? ' · ISBN ' + r.isbn : ''}</span></td>
    <td><input class="lote-in" data-in="loteAut" data-i="${i}" value="${esc(r.autor)}" aria-label="Autor"></td>
    <td><select data-ch="loteGen" data-i="${i}" aria-label="Gênero"><option value="">—</option>${gens.map(g => `<option value="${g.sigla}" ${r.genero === g.sigla ? 'selected' : ''}>${esc(g.nome)}</option>`).join('')}</select></td>
    <td><select data-ch="loteAutz" data-i="${i}" aria-label="Autorização"><option value="">Escolha…</option>${['dominio', 'propria', 'autorizado', 'pendente'].map(k => `<option value="${k}" ${r.autorizacao === k ? 'selected' : ''}>${AUTORIZ[k]}</option>`).join('')}</select></td>
    <td class="small" id="lote-st-${i}">${r.status}</td></tr>`;
}
const loteResumo = () => { const L = UI.lote, m = L.linhas.filter(r => r.marcado && r.estado !== 'ok').length, ok = L.linhas.filter(r => r.estado === 'ok').length; const el = $('#lote-res'); if (el) el.textContent = `${L.linhas.length} arquivo(s) lido(s)${L.lendo ? ' — lendo…' : ''} · ${m} marcado(s) para enviar${ok ? ` · ${ok} enviado(s)` : ''}`; const b = $('#lote-enviar'); if (b) b.disabled = !m || L.lendo || L.enviando; };
async function lerLote(files) {
  const L = UI.lote; L.lendo = true; loteResumo();
  if (!window.pdfjsLib) await scriptUnico(PDFJS_APP + 'pdf.min.js'); pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_APP + 'pdf.worker.min.js';
  const existentes = new Set((S.digitais || []).map(d => norm(d.titulo)));
  for (const f of files) {
    if (UI.lote !== L) return;
    const r = { arquivo: f.name, tamanho: f.size, file: f, titulo: nomeArquivo(f), autor: '', ano: '', genero: '', isbn: '', capa: '', obraId: '', autorizacao: L.autz, soAssociados: L.assoc, marcado: true, estado: '', status: '' };
    if (!/\.pdf$/i.test(f.name)) { r.bloqueio = true; r.marcado = false; r.status = 'Não é PDF'; }
    else if (f.size > 25 * 1024 * 1024) { r.bloqueio = true; r.marcado = false; r.status = `Acima de 25 MB: comprima e envie depois`; }
    else {
      let texto = '';
      try {
        const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false }).promise;
        const info = ((await pdf.getMetadata().catch(() => ({}))) || {}).info || {}, tMeta = String(info.Title || '').trim(), aMeta = String(info.Author || '').trim();
        try { r.capa = await capaDaPagina(pdf); } catch (e) { }
        for (let p = 1; p <= Math.min(pdf.numPages, 3); p++) { try { texto += (await (await pdf.getPage(p)).getTextContent()).items.map(x => (x.str || '') + (x.hasEOL ? '\n' : ' ')).join('') + '\n'; } catch (e) { } }
        pdf.destroy();
        const mi = texto.replace(/[‐-―]/g, '-').match(/97[89](?:[-\s]?\d){10}/); if (mi) { r.isbn = mi[0].replace(/\D/g, ''); try { const lv = (await buscarIsbn(r.isbn)).res; if (lv) { r.titulo = lv.titulo || r.titulo; r.autor = lv.autor || ''; r.ano = lv.ano || ''; } } catch (e) { } }
        if (!r.autor && aMeta && !/^(user|usu[aá]rio|admin|autor|unknown)$/i.test(aMeta)) r.autor = aMeta;
        if (!r.isbn && tituloUtil(tMeta) && tMeta.length > 4 && !/^[\w-]+$/.test(tMeta)) r.titulo = tMeta;
        r.status = texto.replace(/\s/g, '').length < 40 ? 'Lido (escaneado: sem texto)' : 'Lido';
      } catch (e) { r.status = 'Não consegui ler: confira o arquivo'; }
      r.genero = generoPorPalavras(`${r.titulo} ${f.name}`, texto);
      const ob = (S.obras || []).find(o => (r.isbn && digits(o.isbn) === r.isbn) || norm(o.titulo) === norm(r.titulo)); if (ob) r.obraId = ob.id;
      if (existentes.has(norm(r.titulo)) || L.linhas.some(x => norm(x.titulo) === norm(r.titulo))) { r.marcado = false; r.status = 'Parece repetido (mesmo título): desmarcado'; }
    }
    L.linhas.push(r); const tb = $('#lote-tb'); if (tb) tb.insertAdjacentHTML('beforeend', linhaLote(r, L.linhas.length - 1)); loteResumo();
  }
  L.lendo = false; loteResumo();
}
Object.assign(ACT, {
  digLote() {
    UI.lote = { linhas: [], autz: 'dominio', assoc: false, lendo: false, enviando: false };
    openModal(`<h2>Importar vários PDFs</h2>
      <p class="small">Escolha os arquivos (pode selecionar todos de uma pasta). O sistema lê cada PDF neste computador: título, autor, ISBN, capa da 1ª página e um gênero sugerido por palavras-chave. Confira a tabela e envie.</p>
      <div class="note warn"><span><b>Só publique o que pode ser publicado:</b> domínio público (autor falecido há mais de 70 anos), publicação própria da casa ou com autorização por escrito. Confira a autorização de cada livro antes de enviar.</span></div>
      <div class="inline wrap" style="margin:10px 0"><label class="btn primary">${ic('plus')} Escolher PDFs<input type="file" accept="application/pdf,.pdf" multiple hidden data-ch="loteArq"></label>
        <label class="small">Autorização para os novos <select data-ch="loteAutzPad"><option value="dominio" selected>${AUTORIZ.dominio}</option><option value="propria">${AUTORIZ.propria}</option><option value="pendente">${AUTORIZ.pendente}</option><option value="">Escolher em cada um</option></select></label>
</div>
      <p class="small muted" id="lote-res">Nenhum arquivo escolhido.</p>
      <div class="lote-wrap"><table class="lote"><thead><tr><th><span class="sr">Enviar</span></th><th>Capa</th><th>Título</th><th>Autor</th><th>Gênero</th><th>Autorização</th><th>Situação</th></tr></thead><tbody id="lote-tb"></tbody></table></div>
      <div class="modal-actions"><button class="btn" data-act="close">Fechar</button><button class="btn primary" data-act="loteEnviar" id="lote-enviar" disabled>Enviar os marcados</button></div>`);
    const m = $('#modal-root .modal'); if (m) m.classList.add('modal-lote');
  },
  loteEnviar() {
    const L = UI.lote; if (!L || L.enviando) return;
    const fila = L.linhas.map((r, i) => [r, i]).filter(([r]) => r.marcado && r.estado !== 'ok');
    const sem = fila.filter(([r]) => !r.titulo.trim() || !r.autorizacao); if (sem.length) { toast(`${plural(sem.length, 'livro marcado está', 'livros marcados estão')} sem título ou sem autorização. Confira as linhas destacadas.`, 'bad'); sem.forEach(([, i]) => { const tr = $(`#lote-tb tr[data-i="${i}"]`); if (tr) tr.classList.add('lote-erro'); }); return; }
    L.enviando = true; loteResumo(); let feitos = 0, erros = 0;
    run(async () => {
      for (const [r, i] of fila) {
        if (UI.lote !== L) break; const st = $(`#lote-st-${i}`), n = `Livro ${feitos + erros + 1} de ${fila.length}`;
        try {
          const res = await api('dig.salvar', { titulo: r.titulo.trim(), autor: r.autor.trim(), ano: r.ano, genero: r.genero, obraId: r.obraId, autorizacao: r.autorizacao, autorizacaoObs: r.obs || '', descricao: r.descricao || '', soAssociados: r.soAssociados, capa: r.capa, ativo: true }, { msg: `${n}: salvando…` });
          const PARTE = 3 * 1024 * 1024, total = Math.ceil(r.file.size / PARTE), envio = 'up' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
          for (let k = 0; k < total; k++) await api('dig.upload', { id: res.id, envio, parte: k, total, dados: await blobB64(r.file.slice(k * PARTE, (k + 1) * PARTE)) }, { msg: `${n}: enviando o PDF${total > 1 ? ` (parte ${k + 1} de ${total})` : ''}…` });
          r.estado = 'ok'; r.status = 'Enviado'; r.file = null; feitos++;
        } catch (e) { r.estado = 'erro'; r.status = 'Erro: ' + esc(e.message); erros++; }
        const tr = $(`#lote-tb tr[data-i="${i}"]`); if (tr) tr.outerHTML = linhaLote(r, i); if (st) st.innerHTML = r.status; loteResumo();
      }
      L.enviando = false; loteResumo(); render(); toast(`${plural(feitos, 'livro enviado', 'livros enviados')}${erros ? ` · ${erros} com erro (ficaram na tabela para tentar de novo)` : ''}`, erros ? 'bad' : 'ok');
    });
  },
});
Object.assign(CHG, {
  loteArq(el) { const fs = [...el.files]; el.value = ''; if (!fs.length || !UI.lote) return; lerLote(fs).catch(e => { UI.lote.lendo = false; loteResumo(); toast('Não foi possível ler os PDFs: ' + e.message, 'bad'); }); },
  loteAutzPad(el) { if (UI.lote) UI.lote.autz = el.value; },
  loteAssocPad(el) { if (UI.lote) UI.lote.assoc = el.checked; },
  loteMarca(el) { const r = UI.lote && UI.lote.linhas[+el.dataset.i]; if (r) { r.marcado = el.checked; loteResumo(); } },
  loteGen(el) { const r = UI.lote && UI.lote.linhas[+el.dataset.i]; if (r) r.genero = el.value; },
  loteAutz(el) { const r = UI.lote && UI.lote.linhas[+el.dataset.i]; if (r) { r.autorizacao = el.value; el.closest('tr').classList.remove('lote-erro'); } },
  loteAssoc(el) { const r = UI.lote && UI.lote.linhas[+el.dataset.i]; if (r) r.soAssociados = el.checked; },
});
INP.loteTit = el => { const r = UI.lote && UI.lote.linhas[+el.dataset.i]; if (r) r.titulo = el.value; };
INP.loteAut = el => { const r = UI.lote && UI.lote.linhas[+el.dataset.i]; if (r) r.autor = el.value; };

/* ============ versão 1.13: Acessos do Portal (só administradores) ============ */
Object.assign(I, { chart: '<path d="M4 20V11M10 20V5M16 20v-8M21 20H3"/>', down: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>' });
const ACS_PER = [['hoje', 'Hoje'], ['7', 'Últimos 7 dias'], ['30', 'Últimos 30 dias'], ['mes', 'Este mês'], ['12', 'Últimos 12 meses'], ['outro', 'Escolher datas']];
const EV_ROT = { entrada: 'Entrou no portal', login: 'Entrou com a senha', 'senha errada': 'Errou a senha', pagina: 'Abriu a página', ver: 'Viu', abrir: 'Abriu para ler', leitura: 'Leu', ouvir: 'Ouviu', assistir: 'Assistiu', letra: 'Leu a letra', pedido: 'Pediu retirada', busca: 'Buscou' };
const acsDatas = () => { const t = TODAY(); return ({ hoje: [t, t], 7: [addDays(t, -6), t], 30: [addDays(t, -29), t], mes: [t.slice(0, 8) + '01', t], 12: [addDays(t, -364), t] })[ACS.per] || [ACS.de || addDays(t, -29), ACS.ate || t]; };
const acsEv = e => `<b>${esc(EV_ROT[e.evento] || e.evento)}</b>${e.tipo && e.tipo !== 'portal' ? ` <span class="small muted">· ${esc(e.tipo)}</span>` : ''}`;
const acsDet = e => esc([e.alvo, e.detalhe].filter(Boolean).join(' — '));
async function acsCarregar() { const [de, ate] = acsDatas(); ACS.de = de; ACS.ate = ate; ACS.dados = await api('acessos.relatorio', { de, ate }, { msg: 'Carregando os acessos…' }); ACS.resumo = null; ACS.resumoPedido = 0; if (VIEW === 'acessos') render(); }
function acsProbTabela(l, ficha) {
  if (!l.length) return '<p class="muted">Nenhum problema relatado.</p>';
  return `<div class="table-wrap cards"><table><thead><tr><th>Data</th>${ficha ? '' : '<th>Leitor</th>'}<th>Onde</th><th>Problema</th><th>Situação</th>${ficha ? '' : '<th></th>'}</tr></thead><tbody>${l.map(x => `<tr>
    <td data-label="Data" class="num">${fmtStamp(x.ts)}</td>${ficha ? '' : `<td data-label="Leitor">${x.userId ? `<button class="link" data-act="go" data-v="usuario" data-id="${x.userId}">${esc(x.nome)}</button>` : '—'}</td>`}
    <td data-label="Onde">${esc({ livro: 'Livro', cantiga: 'Cantiga', portal: 'Portal' }[x.tipo] || x.tipo)}${x.alvo && x.tipo !== 'portal' ? `: ${esc(x.alvo)}` : x.alvo ? ` <span class="small muted">(${esc(x.alvo)})</span>` : ''}</td>
    <td data-label="Problema"><b>${esc(x.categoria)}</b>${x.mensagem ? `<br><span class="small">${esc(x.mensagem)}</span>` : ''}${x.origem === 'automatico' ? '<br><span class="small muted">Percebido pelo próprio portal</span>' : ''}</td>
    <td data-label="Situação">${x.status === 'aberto' ? pill('Aberto', 'warn') : pill('Resolvido', 'ok')}${x.nota ? `<br><span class="small muted">${esc(x.nota)}</span>` : ''}</td>
    ${ficha ? '' : `<td class="actions">${x.status === 'aberto' ? `<button class="btn sm primary" data-act="acsResolver" data-id="${x.id}">Resolver</button>` : `<button class="btn sm ghost" data-act="acsReabrir" data-id="${x.id}">Reabrir</button>`}</td>`}</tr>`).join('')}</tbody></table></div>`;
}
VIEWS.acessos = {
  admin: true,
  render() {
    const R = ACS.dados;
    if (!R) setTimeout(() => run(acsCarregar), 0);
    const kpi = (label, val, note, cls = '', act = '') => `<${act ? 'button' : 'div'} class="kpi ${cls}" ${act}><span class="k-label">${label}</span><span class="k-val">${val}</span><span class="k-note">${note}</span></${act ? 'button' : 'div'}>`;
    const top = (l, vazio) => l && l.length ? `<ol class="acs-top">${l.map(x => `<li><span>${esc(x.nome || x.chave)}</span><b>${x.n}</b><span class="small muted">${fmtStamp(x.ultimo)}</span></li>`).join('')}</ol>` : `<p class="muted">${vazio}</p>`;
    const abas = [['livrosDig', 'Livros digitais'], ['cantigas', 'Cantigas'], ['livrosFis', 'Catálogo físico'], ['buscas', 'Buscas'], ['paginas', 'Páginas']];
    const k = R ? R.kpis : null;
    return `<div class="page-head"><div><h1>Acessos do Portal</h1><p class="sub">Quem acessa o portal do leitor, o que mais foi visto e os problemas relatados. Os registros ficam guardados por 12 meses e só os administradores veem.</p></div>
      <div class="toolbar"><select id="acs-per" data-ch="acsPer" aria-label="Período">${ACS_PER.map(([v, t]) => `<option value="${v}" ${ACS.per === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
        ${ACS.per === 'outro' ? `<input type="date" id="acs-de" data-ch="acsDe" value="${ACS.de}" aria-label="De"><input type="date" id="acs-ate" data-ch="acsAte" value="${ACS.ate}" aria-label="Até">` : ''}
        <button class="btn" data-act="acsAtualizar">${ic('refresh')} Atualizar</button><button class="btn" data-act="acsExportar" ${R ? '' : 'disabled'}>${ic('down')} Exportar (Excel)</button></div></div>
      ${!R ? '<section class="panel"><p class="muted">Carregando…</p></section>' : `
      <p class="small muted">De ${fmtD(ACS.de)} até ${fmtD(ACS.ate)}.</p>
      <div class="kpis">${kpi('Leitores que acessaram', k.leitores, 'no período')}${kpi('Entradas no portal', k.entradas, 'visitas (uma por sessão)')}${kpi('Livros digitais abertos', k.livros, 'leituras iniciadas')}
        ${kpi('Cantigas', k.cantigas, 'vistas, ouvidas ou assistidas')}${kpi('Pedidos pelo portal', k.pedidos, 'retiradas pedidas')}
        ${kpi('Problemas em aberto', k.problemas, k.problemas ? 'ver a lista' : 'nenhum', k.problemas ? 'bad' : '', 'data-act="acsIrProb"')}${k.senhaErrada ? kpi('Senha errada', k.senhaErrada, 'tentativas no período', 'warn') : ''}</div>
      <div class="acs-grid">
        <section class="panel"><h2>Quem mais acessa</h2>${R.leitores.length ? `<div class="table-wrap cards"><table><thead><tr><th>Leitor</th><th class="num">Entradas</th><th class="num">Ações</th><th class="num">Livros</th><th class="num">Cantigas</th><th>Último acesso</th></tr></thead><tbody>
          ${R.leitores.map(x => `<tr><td data-label="Leitor"><button class="link" data-act="go" data-v="usuario" data-id="${x.userId}">${esc(x.nome)}</button>${x.aparelhos.length ? `<br><span class="small muted">${esc(x.aparelhos.join(', '))}</span>` : ''}</td><td data-label="Entradas" class="num">${x.entradas}</td><td data-label="Ações" class="num">${x.acoes}</td><td data-label="Livros" class="num">${x.livros}</td><td data-label="Cantigas" class="num">${x.cantigas}</td><td data-label="Último acesso" class="num">${fmtStamp(x.ultimo)}</td></tr>`).join('')}
          </tbody></table></div>` : '<p class="muted">Ninguém acessou o portal neste período.</p>'}</section>
        <section class="panel" style="margin-top:16px"><h2>Mais acessados</h2><div class="tabs acs-abas" role="tablist">${abas.map(([a, t]) => `<button role="tab" aria-selected="${ACS.aba === a}" class="btn sm ${ACS.aba === a ? 'primary' : 'ghost'}" data-act="acsAba" data-a="${a}">${t}</button>`).join('')}</div>
          ${top(R[ACS.aba], 'Nada registrado neste período.')}</section>
      </div>
      <section class="panel" id="acs-prob" style="margin-top:16px"><h2>Problemas relatados pelos leitores</h2><p class="small muted">Relatos enviados pelo botão “Relatar problema” do portal e erros que o próprio portal percebeu (livro que não abriu, áudio que não tocou).</p>${acsProbTabela(R.problemas)}</section>
      <section class="panel" style="margin-top:16px"><h2>Últimos acessos</h2>${R.ultimos.length ? `<div class="table-wrap cards"><table><thead><tr><th>Data/hora</th><th>Leitor</th><th>O que fez</th><th>Detalhe</th><th>Aparelho</th></tr></thead><tbody>
        ${R.ultimos.map(e => `<tr><td data-label="Data/hora" class="num">${fmtStamp(e.ts)}</td><td data-label="Leitor">${esc(e.nome)}</td><td data-label="O que fez">${acsEv(e)}</td><td data-label="Detalhe">${acsDet(e)}</td><td data-label="Aparelho" class="small">${esc(e.aparelho || '—')}</td></tr>`).join('')}
        </tbody></table></div>` : '<p class="muted">Nenhum acesso neste período.</p>'}</section>`}`;
  }
};
// resumo no Início (carrega em segundo plano)
function acsResumoHTML() {
  const R = ACS.resumo;
  if ((!R || Date.now() - ACS.resumoEm > 60000) && !ACS.resumoPedido) { ACS.resumoPedido = 1; api('acessos.resumo', {}, { silent: true }).then(r => { ACS.resumo = r; ACS.resumoEm = Date.now(); ACS.resumoPedido = 0; const el = $('#acs-ini'); if (el && VIEW === 'inicio') el.outerHTML = acsResumoHTML(); }).catch(() => { ACS.resumoPedido = 0; }); }
  return `<section class="panel" id="acs-ini" style="margin-top:16px"><div class="panel-head"><h2>Portal do leitor</h2><button class="btn sm ghost" data-act="go" data-v="acessos">Ver acessos</button></div>
    ${!R ? '<p class="muted small">Carregando os acessos…</p>' : `<div class="kpis"><button class="kpi" data-act="go" data-v="acessos"><span class="k-label">Acessaram hoje</span><span class="k-val">${R.hoje}</span><span class="k-note">${R.nomesHoje.length ? esc(R.nomesHoje.join(', ')) + (R.hoje > R.nomesHoje.length ? '…' : '') : 'ninguém ainda'}</span></button>
      <button class="kpi" data-act="go" data-v="acessos"><span class="k-label">Leitores no mês</span><span class="k-val">${R.mes}</span><span class="k-note">acessaram o portal</span></button>
      <button class="kpi ${R.problemas ? 'bad' : ''}" data-act="acsIrProb"><span class="k-label">Problemas relatados</span><span class="k-val">${R.problemas}</span><span class="k-note">${R.problemas ? 'em aberto' : 'nenhum em aberto'}</span></button></div>`}</section>`;
}
// ficha do leitor
function acsLeitorHTML(id) {
  const R = ACS.leitor[id];
  if (R === undefined) { ACS.leitor[id] = null; api('acessos.leitor', { userId: id }, { silent: true }).then(r => { ACS.leitor[id] = r; const el = $('#acs-ficha'); if (el && VIEW === 'usuario' && P.id === id) el.outerHTML = acsLeitorHTML(id); }).catch(() => { delete ACS.leitor[id]; }); }
  return `<section class="panel" id="acs-ficha"><h2>Acessos ao portal</h2>${!R ? '<p class="muted small">Carregando…</p>' : !R.total && !R.problemas.length ? '<p class="muted">Ainda não acessou o portal (ou não nos últimos 12 meses).</p>' : `
    <dl class="facts"><div><dt>Entradas</dt><dd>${R.entradas}</dd></div><div><dt>Registros</dt><dd>${R.total}</dd></div><div><dt>Último acesso</dt><dd>${R.ultimo ? fmtStamp(R.ultimo) : '—'}</dd></div><div><dt>Problemas relatados</dt><dd>${R.problemas.length}</dd></div></dl>
    ${R.eventos.length ? `<details class="acs-det"><summary>Ver os últimos acessos (${R.eventos.length})</summary><div class="table-wrap cards"><table><thead><tr><th>Data/hora</th><th>O que fez</th><th>Detalhe</th><th>Aparelho</th></tr></thead><tbody>
      ${R.eventos.map(e => `<tr><td data-label="Data/hora" class="num">${fmtStamp(e.ts)}</td><td data-label="O que fez">${acsEv(e)}</td><td data-label="Detalhe">${acsDet(e)}</td><td data-label="Aparelho" class="small">${esc(e.aparelho || '—')}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
    ${R.problemas.length ? `<h3 class="small muted" style="margin:14px 0 6px">Problemas relatados</h3>${acsProbTabela(R.problemas, true)}` : ''}`}</section>`;
}
Object.assign(ACT, {
  acsAtualizar() { run(acsCarregar); },
  acsAba(t) { ACS.aba = t.dataset.a; render(); const b = $(`[data-act=acsAba][data-a="${ACS.aba}"]`); if (b) b.focus(); },
  acsIrProb() { const ir = () => { const el = $('#acs-prob'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }; if (VIEW !== 'acessos') { go('acessos'); setTimeout(ir, 1500); } else ir(); },
  acsResolver(t) { openModal(`<h2>Resolver o problema</h2><div class="field"><label for="acs-nota">O que foi feito? (opcional)</label><textarea id="acs-nota" rows="3" maxlength="300" placeholder="Ex.: PDF trocado por uma versão completa"></textarea></div>
    <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn primary" data-act="acsResolverOk" data-id="${t.dataset.id}">Marcar como resolvido</button></div>`); },
  acsResolverOk(t) { run(async () => { await api('problema.resolver', { id: t.dataset.id, nota: $('#acs-nota').value }, { msg: 'Salvando…' }); closeModal(); toast('Problema marcado como resolvido'); await acsCarregar(); }); },
  acsReabrir(t) { run(async () => { await api('problema.resolver', { id: t.dataset.id, reabrir: true }, { msg: 'Salvando…' }); toast('Problema reaberto'); await acsCarregar(); }); },
  acsExportar() {
    run(async () => {
      const r = await api('acessos.exportar', { de: ACS.de, ate: ACS.ate }, { msg: 'Preparando a planilha…' }), q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const csv = '﻿' + [['Data/hora', 'Leitor', 'Evento', 'Tipo', 'Item', 'Detalhe', 'Aparelho']].concat(r.linhas.map(l => [l[0], l[1], EV_ROT[l[2]] || l[2], l[3], l[4], l[5], l[6]])).map(l => l.map(q).join(';')).join('\r\n');
      baixarBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `acessos-portal_${ACS.de}_a_${ACS.ate}.csv`); toast(`${r.linhas.length} registros exportados`);
    });
  },
});
Object.assign(CHG, {
  acsPer(el) { ACS.per = el.value; if (ACS.per === 'outro') { render(); return; } run(acsCarregar); },
  acsDe(el) { ACS.de = el.value; if (ACS.de && ACS.ate) run(acsCarregar); },
  acsAte(el) { ACS.ate = el.value; if (ACS.de && ACS.ate) run(acsCarregar); },
});

/* ============ versão 1.14: módulos do portal, prateleira do exemplar e capas pelo celular ============ */
const MODS_PORTAL = [['portal', 'Portal do leitor (inteiro)'], ['catalogo', 'Catálogo físico'], ['pedidos', 'Pedidos de retirada'], ['virtual', 'Biblioteca Virtual'], ['cantigas', 'Cantigas'], ['problemas', 'Relatar problema']];
const EST_MOD = { ativo: 'Ativo', oculto: 'Oculto', manutencao: 'Em manutenção' };
const tsLocal = v => v ? v.replace('T', ' ').slice(0, 16) : '', tsInput = v => v ? v.replace(' ', 'T') : '';
function modulosPortalHTML() {
  const m = (S.config && S.config.portalModulos) || {}, agora = new Date(), hoje = `${TODAY()} ${String(agora.getHours()).padStart(2, '0')}:${String(agora.getMinutes()).padStart(2, '0')}`;
  const linha = ([k, nome]) => { const x = m[k] || {}, est = x.estado || 'ativo', ag = x.agIni && x.agFim, agora_ = ag && hoje >= x.agIni && hoje < x.agFim;
    return `<div class="pm-linha" data-mod="${k}"><div class="pm-tit"><b>${nome}</b>${agora_ ? pill(x.agEstado === 'oculto' ? 'oculto agora (agendado)' : 'em manutenção agora (agendado)', 'warn') : est !== 'ativo' ? pill(EST_MOD[est], est === 'oculto' ? 'mute' : 'warn') : pill('ativo', 'ok')}</div>
      <div class="pm-campos"><label class="small">Situação<select data-pm="estado">${Object.keys(EST_MOD).map(e => `<option value="${e}" ${est === e ? 'selected' : ''}>${EST_MOD[e]}</option>`).join('')}</select></label>
        <label class="small">Mensagem aos leitores<input data-pm="msg" maxlength="300" value="${esc(x.msg || '')}" placeholder="Ex.: Estamos trocando os arquivos. Volte amanhã."></label>
        <label class="small">Previsão de volta<input data-pm="prev" maxlength="60" value="${esc(x.prev || '')}" placeholder="Ex.: sábado à tarde"></label></div>
      <details class="pm-ag" ${ag ? 'open' : ''}><summary>Agendar manutenção${ag ? `: ${fmtStamp(x.agIni)} a ${fmtStamp(x.agFim)}` : ''}</summary><div class="pm-campos">
        <label class="small">Início<input type="datetime-local" data-pm="agIni" value="${tsInput(x.agIni)}"></label><label class="small">Fim<input type="datetime-local" data-pm="agFim" value="${tsInput(x.agFim)}"></label>
        <label class="small">Durante o agendamento<select data-pm="agEstado"><option value="manutencao" ${x.agEstado !== 'oculto' ? 'selected' : ''}>Em manutenção</option><option value="oculto" ${x.agEstado === 'oculto' ? 'selected' : ''}>Oculto</option></select></label>
        ${ag ? `<button type="button" class="btn sm ghost" data-act="pmLimparAg" data-mod="${k}">Cancelar agendamento</button>` : ''}</div></details></div>`; };
  return `<section class="panel" id="pm"><div class="panel-head"><h2>Portal do leitor: módulos e manutenção</h2><button class="btn sm primary" data-act="pmSalvar">Salvar módulos</button></div>
    <p class="small muted"><b>Oculto</b> some do portal; <b>Em manutenção</b> aparece com a sua mensagem. O agendamento liga e desliga sozinho no horário. Administradores continuam vendo tudo no portal para testar (entrando com o CPF do seu cadastro de leitor com o mesmo e-mail do Google).</p>
    <div class="pm-lista">${MODS_PORTAL.map(linha).join('')}</div></section>`;
}
Object.assign(ACT, {
  pmLimparAg(t) { const l = $(`.pm-linha[data-mod="${t.dataset.mod}"]`); l.querySelectorAll('[data-pm=agIni],[data-pm=agFim]').forEach(i => { i.value = ''; }); toast('Agendamento removido. Clique em Salvar módulos.'); },
  pmSalvar() {
    const modulos = {}; document.querySelectorAll('.pm-linha').forEach(l => { const v = k => l.querySelector(`[data-pm=${k}]`).value; modulos[l.dataset.mod] = { estado: v('estado'), msg: v('msg'), prev: v('prev'), agIni: tsLocal(v('agIni')), agFim: tsLocal(v('agFim')), agEstado: v('agEstado') }; });
    run(async () => { const r = await api('portal.modulos', { modulos }, { msg: 'Salvando…' }); S.config.portalModulos = r.portalModulos; render(); const fora = Object.keys(r.efetivo).filter(k => r.efetivo[k].estado !== 'ativo'); toast(fora.length ? `Salvo. Fora do ar agora: ${fora.map(k => MODS_PORTAL.find(x => x[0] === k)[1]).join(', ')}` : 'Salvo. Tudo ativo no portal.'); });
  },
  exLocal(t) {
    const um = t.dataset.id ? S.exemplares.find(e => e.id === t.dataset.id) : null, ob = obra(um ? um.obraId : t.dataset.obra), n = S.exemplares.filter(e => e.obraId === ob.id && e.status !== 'Baixado').length;
    openModal(`<h2>${um ? 'Mudar a prateleira' : 'Mudar a prateleira de todos'}</h2><p><b>${esc(ob.titulo)}</b><br><span class="small muted">${um ? `Exemplar <span class="mono">${um.codigo}</span> · hoje em ${esc(um.local)}` : plural(n, 'exemplar', 'exemplares')}</span></p>
      <div class="field"><label for="m-novo-local">Nova localização</label><input id="m-novo-local" list="dl-local2" value="${esc(um ? um.local : '')}" placeholder="Ex.: Estante A · Prateleira 2"><datalist id="dl-local2">${[...new Set(S.exemplares.map(e => e.local))].sort().map(l => `<option value="${esc(l)}">`).join('')}</datalist></div>
      <div class="modal-actions"><button class="btn" data-act="close">Cancelar</button><button class="btn primary" data-act="exLocalOk" data-id="${um ? um.id : ''}" data-obra="${um ? '' : ob.id}">Salvar</button></div>`);
  },
  exLocalOk(t) { const local = $('#m-novo-local').value.trim(); if (!local) { toast('Informe a nova localização.', 'bad'); return; } run(async () => { const r = await api('exemplar.local', { id: t.dataset.id || undefined, obraId: t.dataset.obra || undefined, local }, { msg: 'Salvando…' }); closeModal(); render(); toast(r.alterados ? `Localização alterada (${plural(r.alterados, 'exemplar', 'exemplares')})` : 'Nada mudou'); }); },
});
// recorte da capa: o quadro já vem sugerido (fundo liso ao redor do livro); arrastar os cantos ajusta, arrastar o meio move
function sugerirQuadro(img) {
  const W = 160, H = Math.max(1, Math.round(img.height * W / img.width)), cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d'); cx.drawImage(img, 0, 0, W, H);
  const d = cx.getImageData(0, 0, W, H).data, px = (x, y) => { const i = (y * W + x) * 4; return [d[i], d[i + 1], d[i + 2]]; }, bw = Math.max(2, Math.round(Math.min(W, H) * 0.04));
  let n = 0; const bg = [0, 0, 0]; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x < bw || y < bw || x >= W - bw || y >= H - bw) { const p = px(x, y); bg[0] += p[0]; bg[1] += p[1]; bg[2] += p[2]; n++; }
  bg.forEach((v, i) => { bg[i] = v / n; });
  const col = new Array(W).fill(0), row = new Array(H).fill(0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = px(x, y), dd = Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]); if (dd > 70) { col[x]++; row[y]++; } }
  const lim = (arr, tot) => { const t = tot * 0.25; let a = 0, b = arr.length - 1; while (a < b && arr[a] < t) a++; while (b > a && arr[b] < t) b--; return [a, b]; };
  const [x0, x1] = lim(col, H), [y0, y1] = lim(row, W), k = img.width / W;
  if (x1 - x0 < W * 0.2 || y1 - y0 < H * 0.2) return { x: img.width * 0.05, y: img.height * 0.05, w: img.width * 0.9, h: img.height * 0.9 };
  return { x: x0 * k, y: y0 * k, w: (x1 - x0 + 1) * k, h: (y1 - y0 + 1) * k };
}
function recortarCapa(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img0 = new Image();
    img0.onerror = () => rej(new Error('Não foi possível ler a imagem.'));
    img0.onload = () => {
      let img = img0, Q; const R = { ang: 0 };
      const girar = () => { const c = document.createElement('canvas'); c.width = img.height; c.height = img.width; const x = c.getContext('2d'); x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(img, 0, 0); img = c; Q = sugerirQuadro(img); desenhar(); };
      const anterior = $('#modal-root').innerHTML, voltar = v => { if (anterior && UI.filaCapas) $('#modal-root').innerHTML = anterior; else closeModal(); URL.revokeObjectURL(url); res(v); };
      $('#modal-root').innerHTML = `<div class="overlay"><div class="modal rc-modal" role="dialog" aria-modal="true"><h2>Ajuste a capa</h2><p class="small muted">O quadro já foi sugerido. Arraste os cantos para ajustar ou o meio para mover.</p>
        <div class="rc-area"><canvas id="rc-cv"></canvas></div>
        <div class="inline wrap"><button type="button" class="btn sm" id="rc-sug">${ic('refresh')} Sugestão automática</button><button type="button" class="btn sm" id="rc-tudo">Imagem inteira</button><button type="button" class="btn sm" id="rc-gir">Girar</button></div>
        <div class="modal-actions"><button class="btn" id="rc-canc">Cancelar</button><button class="btn primary" id="rc-ok">Usar esta capa</button></div></div></div>`;
      const cv = $('#rc-cv'), cx = cv.getContext('2d'); let esc_ = 1;
      const desenhar = () => { const maxW = Math.min(560, innerWidth - 60), maxH = Math.min(innerHeight * 0.55, 560); esc_ = Math.min(maxW / img.width, maxH / img.height, 1); cv.width = Math.round(img.width * esc_); cv.height = Math.round(img.height * esc_);
        cx.drawImage(img, 0, 0, cv.width, cv.height); const q = { x: Q.x * esc_, y: Q.y * esc_, w: Q.w * esc_, h: Q.h * esc_ };
        cx.fillStyle = 'rgba(0,0,0,.45)'; cx.fillRect(0, 0, cv.width, q.y); cx.fillRect(0, q.y + q.h, cv.width, cv.height - q.y - q.h); cx.fillRect(0, q.y, q.x, q.h); cx.fillRect(q.x + q.w, q.y, cv.width - q.x - q.w, q.h);
        cx.strokeStyle = '#ffd166'; cx.lineWidth = 2; cx.strokeRect(q.x, q.y, q.w, q.h); cx.fillStyle = '#ffd166'; [[q.x, q.y], [q.x + q.w, q.y], [q.x, q.y + q.h], [q.x + q.w, q.y + q.h]].forEach(([a, b]) => { cx.fillRect(a - 7, b - 7, 14, 14); }); };
      Q = sugerirQuadro(img); desenhar();
      let arr = null; const pos = e => { const b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) * (cv.width / b.width) / esc_, y: (e.clientY - b.top) * (cv.height / b.height) / esc_ }; };
      cv.addEventListener('pointerdown', e => { const p = pos(e), tol = 22 / esc_, cs = [['tl', Q.x, Q.y], ['tr', Q.x + Q.w, Q.y], ['bl', Q.x, Q.y + Q.h], ['br', Q.x + Q.w, Q.y + Q.h]].find(([, a, b]) => Math.abs(p.x - a) < tol && Math.abs(p.y - b) < tol);
        arr = { modo: cs ? cs[0] : (p.x > Q.x && p.x < Q.x + Q.w && p.y > Q.y && p.y < Q.y + Q.h ? 'mover' : 'novo'), p0: p, q0: Object.assign({}, Q) }; if (arr.modo === 'novo') Q = { x: p.x, y: p.y, w: 1, h: 1 }; cv.setPointerCapture(e.pointerId); e.preventDefault(); });
      cv.addEventListener('pointermove', e => { if (!arr) return; const p = pos(e), dx = p.x - arr.p0.x, dy = p.y - arr.p0.y, q = arr.q0, cl = (v, a, b) => Math.min(b, Math.max(a, v)), W = img.width, H = img.height;
        if (arr.modo === 'mover') Q = { x: cl(q.x + dx, 0, W - q.w), y: cl(q.y + dy, 0, H - q.h), w: q.w, h: q.h };
        else { let x0 = q.x, y0 = q.y, x1 = q.x + q.w, y1 = q.y + q.h; if (arr.modo === 'novo') { x0 = arr.p0.x; y0 = arr.p0.y; x1 = p.x; y1 = p.y; } else { if (arr.modo[1] === 'l') x0 += dx; else x1 += dx; if (arr.modo[0] === 't') y0 += dy; else y1 += dy; }
          x0 = cl(x0, 0, W); x1 = cl(x1, 0, W); y0 = cl(y0, 0, H); y1 = cl(y1, 0, H); Q = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.max(10, Math.abs(x1 - x0)), h: Math.max(10, Math.abs(y1 - y0)) }; }
        desenhar(); });
      cv.addEventListener('pointerup', () => { arr = null; });
      $('#rc-sug').onclick = () => { Q = sugerirQuadro(img); desenhar(); }; $('#rc-tudo').onclick = () => { Q = { x: 0, y: 0, w: img.width, h: img.height }; desenhar(); }; $('#rc-gir').onclick = girar;
      $('#rc-canc').onclick = () => voltar(null);
      $('#rc-ok').onclick = () => { const c = document.createElement('canvas'), alt = Math.min(900, Math.round(Q.h)); c.height = alt; c.width = Math.max(1, Math.round(Q.w * alt / Q.h)); c.getContext('2d').drawImage(img, Q.x, Q.y, Q.w, Q.h, 0, 0, c.width, c.height); c.toBlob(b => voltar(b), 'image/jpeg', 0.9); };
      window.__rc = { get Q() { return Q; }, img: () => img }; // usado nos testes
    };
    img0.src = url;
  });
}
// fila de capas: fotografa as obras sem capa em sequência (pela ordem da estante)
function filaCapasHTML() {
  const F = UI.filaCapas, o = F.lista[F.i];
  if (!o) return `<h2>Fotografar capas</h2><p>${F.feitas ? `Pronto! ${plural(F.feitas, 'capa salva', 'capas salvas')}.` : 'Nenhuma capa foi salva.'}</p><div class="modal-actions"><button class="btn primary" data-act="filaFim">Fechar</button></div>`;
  const exs = S.exemplares.filter(e => e.obraId === o.id && e.status !== 'Baixado');
  return `<h2>Fotografar capas <span class="small muted">${F.i + 1} de ${F.lista.length}</span></h2>
    <div class="fc-obra"><b>${esc(o.titulo)}</b><span class="small muted">${esc(o.autor || '')}</span><span class="small">${exs.length ? `${esc(exs[0].local)} · <span class="mono">${exs.map(e => e.codigo).slice(0, 3).join(', ')}</span>` : ''}</span></div>
    <div class="inline wrap"><label class="btn primary">${ic('camera')} Tirar foto<input type="file" accept="image/*" capture="environment" hidden data-ch="filaFoto"></label><label class="btn">${ic('upload')} Escolher da galeria<input type="file" accept="image/*" hidden data-ch="filaFoto"></label></div>
    <p class="small muted">${plural(F.feitas, 'capa salva', 'capas salvas')} nesta rodada.</p>
    <div class="modal-actions"><button class="btn" data-act="filaFim">Parar</button><button class="btn ghost" data-act="filaPular">Pular este livro</button></div>`;
}
const filaMostrar = () => { $('#modal-root .modal').innerHTML = filaCapasHTML(); };
Object.assign(ACT, {
  filaCapas() {
    const loc = id => (S.exemplares.find(e => e.obraId === id && e.status !== 'Baixado') || {}).local || '~';
    const f = catalogFiltro();
    UI.filaCapas = { i: 0, feitas: 0, lista: S.obras.filter(o => !o.capa && f(o)).sort((a, b) => loc(a.id).localeCompare(loc(b.id), 'pt-BR') || a.titulo.localeCompare(b.titulo, 'pt-BR')) };
    openModal(filaCapasHTML());
  },
  filaPular() { UI.filaCapas.i++; filaMostrar(); },
  filaFim() { const f = UI.filaCapas; UI.filaCapas = null; closeModal(); if (f && f.feitas) render(); },
});
CHG.filaFoto = el => { const f = el.files[0]; el.value = ''; if (!f) return; const F = UI.filaCapas, o = F.lista[F.i];
  run(async () => { const blob = await recortarCapa(f); if (!blob) return; const capa = await capaReduzida(blob, 300, 20000); await api('obra.capas', { capas: [{ id: o.id, capa }] }, { msg: 'Salvando a capa…' }); o.capa = capa; F.feitas++; F.i++; filaMostrar(); toast('Capa salva'); }); };
