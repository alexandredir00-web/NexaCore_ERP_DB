/**
 * NexaCore ERP + Mini-CRM — js/app.js
 * Controlador SPA dos 6 módulos integrados, Parser OFX real, DRE Dinâmica e Exportação CSV.
 */

let DB = null;
let ACTIVE_MOD = 'dashboard';
let FIN_FILTER = 'TODOS';
let ACTIVE_TITLE_ID = null;
let PENDING_ATTACH_TITLE_ID = null;
let PENDING_OFX_MATCHES = [];

const MODULES = [
  { id: 'dashboard', label: '1. Visão Geral & DRE' },
  { id: 'crm', label: '2. CRM & Pedidos' },
  { id: 'financeiro', label: '3. Receber & Pagar' },
  { id: 'bancos', label: '4. Bancos & OFX' },
  { id: 'relatorios', label: '5. Relatórios' },
  { id: 'admin', label: '6. ADM & Auditoria', masterOnly: true }
];

const fmtBRL = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const r2 = n => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const todayIso = () => new Date().toISOString().split('T')[0];
const netVal = t => Math.max(0, r2(Number(t.valor_orig) + Number(t.ajuste)));
const restVal = t => Math.max(0, r2(netVal(t) - Number(t.valor_pago)));
const fmtDateBR = iso => (iso && iso.includes('-')) ? iso.split('-').reverse().join('/') : (iso || '');

function toast(msg, type = 'success') {
  const box = document.getElementById('toastBox');
  const border = type === 'error' ? 'border-red-500' : (type === 'warn' ? 'border-amber-500' : 'border-emerald-500');
  const el = document.createElement('div');
  el.className = `bg-navy text-white border-l-4 ${border} px-4 py-3 rounded-xl shadow-xl text-xs`;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

function closeModal(id) {
  const el = document.getElementById(id);
  el.classList.add('hidden');
  el.classList.remove('flex');
}

// ============================================================================
// LOGIN & BOOTSTRAP
// ============================================================================
document.addEventListener('DOMContentLoaded', async () => {
  ApiClient.initFromStorage();
  document.getElementById('loginApiUrl').value = ApiClient.apiUrl || '';
  document.getElementById('titVenc').value = todayIso();
  document.getElementById('repIni').value = todayIso().slice(0, 8) + '01';
  document.getElementById('repFim').value = todayIso().slice(0, 4) + '-12-31';

  if (ApiClient.mode === 'DEMO') {
    enterDemoMode();
  } else if (ApiClient.token && ApiClient.apiUrl) {
    try {
      DB = await ApiClient.call('getBootstrap');
      showApp();
    } catch (_) {
      logout();
    }
  }
});

async function handleLoginSubmit(e) {
  e.preventDefault();
  const btn = document.getElementById('btnLoginReal');
  btn.disabled = true;
  btn.textContent = 'Autenticando na Planilha...';
  try {
    const res = await ApiClient.login(
      document.getElementById('loginApiUrl').value.trim(),
      document.getElementById('loginEmail').value.trim(),
      document.getElementById('loginPass').value
    );
    DB = res.bootstrap;
    showApp();
    toast('Conectado com sucesso à Google Planilha!');
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Entrar na Planilha Real';
  }
}

function enterDemoMode() {
  const res = ApiClient.enterDemo();
  DB = res.bootstrap;
  showApp();
}

function logout() {
  localStorage.removeItem('nexacore_token');
  localStorage.removeItem('nexacore_mode');
  document.getElementById('appShell').classList.add('hidden');
  document.getElementById('loginScreen').classList.remove('hidden');
}

function showApp() {
  document.getElementById('loginScreen').classList.add('hidden');
  document.getElementById('appShell').classList.remove('hidden');
  renderAll();
}

async function syncData() {
  try {
    DB = await ApiClient.call('getBootstrap');
    renderAll();
    toast('Dados sincronizados com sucesso!');
  } catch (err) {
    toast(err.message, 'error');
  }
}

function setLoadingBar(active) {
  let bar = document.getElementById('globalLoadingBar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'globalLoadingBar';
    bar.className = 'fixed top-0 left-0 right-0 h-1 bg-sky-400 animate-pulse z-50 hidden';
    document.body.appendChild(bar);
  }
  bar.classList.toggle('hidden', !active);
}

async function runAction(action, payload, msgOk) {
  setLoadingBar(true);
  try {
    const res = await ApiClient.call(action, payload);
    if (res && res.bootstrap) {
      DB = res.bootstrap; // Já veio na mesma resposta! Zero 2ª requisição.
    } else {
      DB = await ApiClient.call('getBootstrap'); // Usado apenas no Modo Demo local
    }
    renderAll();
    if (msgOk) toast(msgOk);
    return true;
  } catch (err) {
    toast(err.message, 'error');
    return false;
  } finally {
    setLoadingBar(false);
  }
}


function switchMod(id) {
  ACTIVE_MOD = id;
  document.querySelectorAll('.mod-panel').forEach(p => p.classList.add('hidden'));
  document.getElementById('mod-' + id).classList.remove('hidden');
  renderNav();
}

// ============================================================================
// HEADER, NAV & DASHBOARD (DRE REAL + FLUXO 15 DIAS + BUDGET)
// ============================================================================
function renderAll() {
  if (!DB) return;
  document.getElementById('hdrEmpresa').textContent = DB.config.nome_empresa || 'NexaCore ERP';
  document.getElementById('hdrUserInfo').textContent = `${DB.user.nome} (${DB.user.perfil})`;
  const modeBadge = document.getElementById('hdrModeBadge');
  modeBadge.textContent = ApiClient.mode === 'DEMO' ? 'MODO DEMO OFFLINE' : 'PLANILHA GOOGLE ATIVA';

  renderNav();
  renderHeaderKpis();
  renderDashboard();
  renderCrm();
  renderFinanceiro();
  renderBancos();
  renderRelatorios();
  if (DB.user.perfil === 'ADM_MASTER') renderAdmin();
}

function renderNav() {
  document.getElementById('navTabs').innerHTML = MODULES.map(m => {
    if (m.masterOnly && DB.user.perfil !== 'ADM_MASTER') return '';
    const act = m.id === ACTIVE_MOD;
    return `<button onclick="switchMod('${m.id}')" class="shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold transition ${act ? 'bg-cobalt text-white' : 'text-slate-300 hover:bg-slate-800'}">${m.label}</button>`;
  }).join('');
}

function renderHeaderKpis() {
  const caixa = DB.bancos.reduce((a, b) => a + Number(b.saldo_atual || 0), 0);
  const recAberto = DB.titulos.filter(t => t.natureza === 'RECEBER').reduce((a, t) => a + restVal(t), 0);
  const pagAberto = DB.titulos.filter(t => t.natureza === 'PAGAR').reduce((a, t) => a + restVal(t), 0);
  const atrasado = DB.titulos.filter(t => t.natureza === 'RECEBER' && t.status === 'ATRASADO').reduce((a, t) => a + restVal(t), 0);
  const alcadaPendente = DB.titulos.filter(t => t.alcada_status === 'AGUARDANDO_ALCADA').length;

  document.getElementById('hdrKpis').innerHTML = `
    <div class="bg-slateCorp px-3 py-2 rounded-xl border border-emerald-500/40"><span class="block text-[10px] text-emerald-300 uppercase">Caixa Consolidado</span><strong class="text-sm font-mono text-white">${fmtBRL(caixa)}</strong></div>
    <div class="bg-slateCorp px-3 py-2 rounded-xl border border-slate-700"><span class="block text-[10px] text-sky-300 uppercase">A Receber Aberto</span><strong class="text-sm font-mono text-sky-400">${fmtBRL(recAberto)}</strong></div>
    <div class="bg-slateCorp px-3 py-2 rounded-xl border border-slate-700"><span class="block text-[10px] text-amber-300 uppercase">A Pagar Aberto</span><strong class="text-sm font-mono text-amber-400">${fmtBRL(pagAberto)}</strong></div>
    <div class="bg-slateCorp px-3 py-2 rounded-xl border border-slate-700"><span class="block text-[10px] text-red-300 uppercase">Inadimplência</span><strong class="text-sm font-mono text-red-400">${fmtBRL(atrasado)}</strong></div>
    <div class="bg-slateCorp px-3 py-2 rounded-xl border border-slate-700"><span class="block text-[10px] text-slate-300 uppercase">Alçadas Pendentes</span><strong class="text-sm font-mono text-amber-300">${alcadaPendente} título(s)</strong></div>
  `;
}

function renderDashboard() {
  document.getElementById('dashBancos').innerHTML = DB.bancos.map(b => `
    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between items-center text-xs">
      <div><strong class="text-navy block">${b.nome}</strong><span class="font-mono text-[11px] text-slate-500">${b.agencia_conta}</span></div>
      <strong class="font-mono text-sm text-emeraldCorp">${fmtBRL(b.saldo_atual)}</strong>
    </div>
  `).join('');

  // Fluxo Diário 15 dias
  let saldoAcum = DB.bancos.reduce((a, b) => a + Number(b.saldo_atual || 0), 0);
  const rowsFluxo = [];
  for (let i = 0; i < 15; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const iso = d.toISOString().split('T')[0];
    const ent = DB.titulos.filter(t => t.natureza === 'RECEBER' && t.vencimento === iso).reduce((a, t) => a + restVal(t), 0);
    const sai = DB.titulos.filter(t => t.natureza === 'PAGAR' && t.vencimento === iso).reduce((a, t) => a + restVal(t), 0);
    const liq = r2(ent - sai);
    saldoAcum = r2(saldoAcum + liq);
    rowsFluxo.push(`<tr><td class="py-2 px-3">${fmtDateBR(iso)}</td><td class="py-2 px-3 text-right text-emeraldCorp">${fmtBRL(ent)}</td><td class="py-2 px-3 text-right text-dangerCorp">${fmtBRL(sai)}</td><td class="py-2 px-3 text-right ${liq >= 0 ? 'text-emeraldCorp' : 'text-dangerCorp'}">${fmtBRL(liq)}</td><td class="py-2 px-3 text-right font-bold ${saldoAcum < 0 ? 'text-dangerCorp' : 'text-navy'}">${fmtBRL(saldoAcum)}</td></tr>`);
  }
  document.getElementById('tbodyFluxoDiario').innerHTML = rowsFluxo.join('');

  // DRE Competência vs DFC Caixa (Calculada 100% dos lançamentos reais!)
  const recComp = DB.titulos.filter(t => t.natureza === 'RECEBER').reduce((a, t) => a + netVal(t), 0);
  const cmvComp = DB.titulos.filter(t => t.natureza === 'PAGAR' && String(t.plano_contas).startsWith('3.')).reduce((a, t) => a + netVal(t), 0);
  const despComp = DB.titulos.filter(t => t.natureza === 'PAGAR' && !String(t.plano_contas).startsWith('3.')).reduce((a, t) => a + netVal(t), 0);
  const impPct = Number(DB.config.imposto_dre_pct || 8.5) / 100;
  const impComp = r2(recComp * impPct);
  const lucroComp = r2(recComp - cmvComp - despComp - impComp);

  const recCaixa = DB.movimentos.filter(m => m.tipo === 'ENTRADA' && !m.estornado).reduce((a, m) => a + Number(m.valor_liquido), 0);
  const saiCaixa = DB.movimentos.filter(m => m.tipo === 'SAIDA' && !m.estornado).reduce((a, m) => a + Number(m.valor_liquido), 0);
  const mdrTotal = DB.movimentos.filter(m => !m.estornado).reduce((a, m) => a + Number(m.taxa_mdr || 0), 0);
  const liqCaixa = r2(recCaixa - saiCaixa);

  const dreRows = [
    ['(+) Receita Bruta / Entradas Líquidas', recComp, recCaixa],
    ['(-) Impostos Estimados (' + (impPct * 100).toFixed(1) + '%)', -impComp, 0],
    ['(-) CMV / Custos & Despesas (Saídas Caixa)', -(cmvComp + despComp), -saiCaixa],
    ['(-) Taxas Cartão (MDR)', 0, -mdrTotal],
    ['(=) Resultado Líquido Real', lucroComp, liqCaixa]
  ];
  document.getElementById('tbodyDreReal').innerHTML = dreRows.map((r, i) => `
    <tr class="${i === dreRows.length - 1 ? 'bg-navy text-white font-bold' : ''}">
      <td class="py-2.5 px-4">${r[0]}</td>
      <td class="py-2.5 px-4 text-right font-mono">${fmtBRL(r[1])}</td>
      <td class="py-2.5 px-4 text-right font-mono">${fmtBRL(r[2])}</td>
      <td class="py-2.5 px-4 text-right font-mono">${fmtBRL(r[2] - r[1])}</td>
    </tr>
  `).join('');

  // Budget
  const compAtual = todayIso().slice(0, 7);
  document.getElementById('dashBudget').innerHTML = DB.budget.filter(b => b.competencia === compAtual).map(b => {
    const gasto = DB.titulos.filter(t => t.natureza === 'PAGAR' && t.centro_custo === b.centro_custo && String(t.emissao).startsWith(compAtual)).reduce((a, t) => a + netVal(t), 0);
    const pct = Math.min(100, b.teto_previsto > 0 ? (gasto / b.teto_previsto) * 100 : 0);
    return `<div class="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
      <div class="flex justify-between font-bold"><span>${b.centro_custo}</span><span>${pct.toFixed(0)}%</span></div>
      <div class="w-full bg-slate-200 h-2 rounded-full"><div class="${pct > 90 ? 'bg-dangerCorp' : 'bg-emeraldCorp'} h-2 rounded-full" style="width:${pct}%"></div></div>
      <div class="flex justify-between font-mono text-[11px] text-slate-500"><span>Real: ${fmtBRL(gasto)}</span><span>Teto: ${fmtBRL(b.teto_previsto)}</span></div>
    </div>`;
  }).join('') || '<p class="text-xs text-slate-400">Sem metas cadastradas para o mês.</p>';
}

// ============================================================================
// MÓDULO CRM (PARCEIROS & PEDIDOS -> FATURAMENTO)
// ============================================================================
function renderCrm() {
  document.getElementById('tbodyCrmParceiros').innerHTML = DB.parceiros.map(p => `
    <tr><td class="py-2 px-3"><strong>${p.razao_social}</strong><div class="text-[10px] font-mono text-slate-500">${p.cnpj_cpf || '-'}</div></td><td class="py-2 px-3 font-mono">${p.tipo}</td><td class="py-2 px-3 font-mono">${p.whatsapp || '-'}</td></tr>
  `).join('');

  const clientes = DB.parceiros.filter(p => p.tipo === 'CLIENTE');
  document.getElementById('pedParceiro').innerHTML = clientes.map(c => `<option value="${c.id}">${c.razao_social}</option>`).join('') || '<option value="">Cadastre um cliente primeiro</option>';
  document.getElementById('dlParceiros').innerHTML = DB.parceiros.map(p => `<option value="${p.razao_social}"></option>`).join('');

  document.getElementById('tbodyCrmPedidos').innerHTML = DB.pedidos.map(ped => {
    const btn = ped.etapa === 'FATURADO'
      ? `<span class="text-emeraldCorp font-bold">Faturado</span>`
      : `<button onclick="faturarPedido('${ped.id}')" class="px-2.5 py-1 rounded-lg bg-emeraldCorp text-white font-bold">Faturar &rarr; Título</button>`;
    return `<tr><td class="py-2 px-3"><strong>${ped.id}</strong> • ${ped.parceiro_nome}<div class="text-[10px] text-slate-500">${ped.condicao_pgto}</div></td><td class="py-2 px-3 text-right font-mono font-bold">${fmtBRL(ped.valor_total)}</td><td class="py-2 px-3 font-mono">${ped.etapa}</td><td class="py-2 px-3 text-right">${btn}</td></tr>`;
  }).join('');
}

async function submitPartner(e) {
  e.preventDefault();
  const ok = await runAction('savePartner', {
    tipo: document.getElementById('crmTipo').value,
    razao_social: document.getElementById('crmNome').value.trim(),
    cnpj_cpf: document.getElementById('crmDoc').value.trim(),
    whatsapp: document.getElementById('crmWhats').value.trim(),
    email: document.getElementById('crmEmail').value.trim(),
    limite_credito: document.getElementById('crmLimite').value || 0,
    bloquear_se_atrasado: document.getElementById('crmBloqAtraso').checked
  }, 'Parceiro salvo no CRM!');
  if (ok) e.target.reset();
}

async function submitOrder(e) {
  e.preventDefault();
  const sel = document.getElementById('pedParceiro');
  const p = DB.parceiros.find(x => x.id === sel.value);
  if (!p) return toast('Cadastre um cliente primeiro!', 'warn');
  const ok = await runAction('createOrder', {
    parceiro_id: p.id, parceiro_nome: p.razao_social,
    valor_total: document.getElementById('pedValor').value,
    condicao_pgto: document.getElementById('pedCond').value,
    etapa: document.getElementById('pedEtapa').value
  }, 'Pedido criado no CRM!');
  if (ok) e.target.reset();
}

async function faturarPedido(pedId) {
  const parcs = prompt('Em quantas parcelas deseja gerar no Contas a Receber? (ex: 1, 2, 3)', '1');
  if (!parcs) return;
  const ent = prompt('Houve entrada no ato? Informe o valor (ou 0):', '0');
  await runAction('convertOrderToTitle', {
    pedido_id: pedId, parcelas: Number(parcs) || 1, valor_entrada: Number(ent) || 0, primeiro_vencimento: todayIso(), banco_id: DB.bancos[0]?.id || 'inter'
  }, 'Pedido faturado com sucesso para o Financeiro!');
}

// ============================================================================
// MÓDULO FINANCEIRO (RECEBER & PAGAR, BAIXAS, EDIÇÃO, ANEXO, WHATSAPP)
// ============================================================================
function setFinFilter(f) {
  FIN_FILTER = f;
  document.querySelectorAll('.ff-btn').forEach(b => b.className = 'ff-btn px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700');
  document.getElementById('ff-' + f).className = 'ff-btn px-3 py-1.5 rounded-lg bg-navy text-white';
  renderFinanceiro();
}

function renderFinanceiro() {
  const bankOpts = DB.bancos.map(b => `<option value="${b.id}">${b.nome}</option>`).join('');
  ['titBanco', 'mbBanco', 'trOrigem', 'trDestino', 'ofxBancoSel'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = bankOpts;
  });

  const q = (document.getElementById('finSearch').value || '').toLowerCase().trim();
  const list = DB.titulos.filter(t => {
    if (FIN_FILTER === 'RECEBER' && t.natureza !== 'RECEBER') return false;
    if (FIN_FILTER === 'PAGAR' && t.natureza !== 'PAGAR') return false;
    if (FIN_FILTER === 'ATRASADO' && t.status !== 'ATRASADO') return false;
    if (FIN_FILTER === 'PARCIAL' && t.status !== 'PARCIAL') return false;
    if (!q) return true;
    return `${t.id} ${t.parceiro_nome} ${t.nf}`.toLowerCase().includes(q);
  });

  document.getElementById('tbodyTitulos').innerHTML = list.map(t => {
    const rest = restVal(t);
    const badgeColor = t.status === 'QUITADO' ? 'bg-emerald-100 text-emeraldCorp' : (t.status === 'ATRASADO' ? 'bg-red-100 text-dangerCorp' : (t.status === 'PARCIAL' ? 'bg-sky-100 text-cobalt' : 'bg-amber-100 text-amberCorp'));
    const alcadaTag = t.alcada_status === 'AGUARDANDO_ALCADA' ? `<span class="ml-1 px-1.5 py-0.5 rounded bg-amber-500 text-white text-[10px]">🔒 Alçada</span>` : '';

    let btns = '';
    if (t.alcada_status === 'AGUARDANDO_ALCADA') {
      btns += `<button onclick="aprovarAlcada('${t.id}')" class="px-2 py-1 rounded bg-amberCorp text-white font-bold">Aprovar</button> `;
    } else if (rest > 0.01) {
      btns += `<button onclick="openBaixa('${t.id}')" class="px-2 py-1 rounded bg-emeraldCorp text-white font-bold">${t.natureza === 'RECEBER' ? 'Receber' : 'Pagar'}</button> `;
    }
    if (t.natureza === 'RECEBER' && rest > 0.01) {
      btns += `<button onclick="cobrarWhatsapp('${t.id}')" class="px-2 py-1 rounded bg-emerald-50 text-emeraldCorp border border-emerald-200 font-bold" title="Cobrar no WhatsApp">📲</button> `;
    }
    btns += `<button onclick="openEditar('${t.id}')" class="px-2 py-1 rounded bg-slate-100 border border-slate-300 font-bold">Editar</button> `;
    btns += `<button onclick="triggerAttach('${t.id}')" class="px-2 py-1 rounded bg-slate-100 border border-slate-300 font-bold" title="Anexar NF/Comprovante no Drive">${t.link_drive ? '📎✓' : '📎'}</button> `;
    btns += `<button onclick="openHistorico('${t.id}')" class="px-2 py-1 rounded bg-navy text-white font-bold">Histórico</button>`;

    return `<tr class="hover:bg-slate-50">
      <td class="py-3 px-4"><div class="font-bold text-navy">${t.natureza === 'RECEBER' ? '📥' : '📤'} ${t.parceiro_nome}</div><div class="text-[11px] font-mono text-slate-500">${t.id} • ${t.nf} (${t.parcela}) • ${t.centro_custo}</div></td>
      <td class="py-3 px-4 font-mono">${fmtDateBR(t.vencimento)}</td>
      <td class="py-3 px-4 text-right font-mono font-bold">${fmtBRL(netVal(t))}</td>
      <td class="py-3 px-4 text-right font-mono text-emeraldCorp font-bold">${fmtBRL(t.valor_pago)}</td>
      <td class="py-3 px-4 text-right font-mono text-amberCorp font-bold">${fmtBRL(rest)}</td>
      <td class="py-3 px-4"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeColor}">${t.status}</span>${alcadaTag}</td>
      <td class="py-3 px-4 text-right whitespace-nowrap">${btns}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="7" class="py-6 text-center text-slate-400">Nenhum título encontrado.</td></tr>';
}

async function submitNewTitle(e) {
  e.preventDefault();
  const nome = document.getElementById('titParceiro').value.trim();
  const parceiro = DB.parceiros.find(p => p.razao_social.toLowerCase() === nome.toLowerCase());
  const ok = await runAction('createTitle', {
    natureza: document.getElementById('titNat').value,
    parceiro_id: parceiro ? parceiro.id : '',
    parceiro_nome: nome,
    nf: document.getElementById('titNf').value.trim(),
    centro_custo: document.getElementById('titCc').value,
    plano_contas: document.getElementById('titPlano').value,
    vencimento: document.getElementById('titVenc').value,
    valor_orig: document.getElementById('titOrig').value,
    valor_entrada: document.getElementById('titEntrada').value || 0,
    parcelas: document.getElementById('titParcelas').value || 1,
    banco_id: document.getElementById('titBanco').value,
    taxa_mdr: document.getElementById('titMdr').value || 0
  }, 'Lançamento gravado com sucesso!');
  if (ok) { e.target.reset(); document.getElementById('titVenc').value = todayIso(); document.getElementById('titParcelas').value = 1; }
}

function openBaixa(id) {
  ACTIVE_TITLE_ID = id;
  const t = DB.titulos.find(x => x.id === id);
  document.getElementById('mbInfo').textContent = `${t.id} (${t.parceiro_nome}) | Resta: ${fmtBRL(restVal(t))}`;
  document.getElementById('mbValor').value = restVal(t).toFixed(2);
  document.getElementById('mbMdr').value = '0';
  document.getElementById('mbDesc').value = '0';
  document.getElementById('mbJuros').value = '0';
  document.getElementById('mbObs').value = '';
  document.getElementById('modalBaixa').classList.replace('hidden', 'flex');
}

async function submitBaixa(e) {
  e.preventDefault();
  const ok = await runAction('registerPayment', {
    titulo_id: ACTIVE_TITLE_ID,
    valor_bruto: document.getElementById('mbValor').value,
    taxa_mdr: document.getElementById('mbMdr').value,
    desconto: document.getElementById('mbDesc').value,
    juros_multa: document.getElementById('mbJuros').value,
    banco_id: document.getElementById('mbBanco').value,
    forma_pgto: document.getElementById('mbForma').value,
    obs: document.getElementById('mbObs').value
  }, 'Baixa registrada e saldo bancário atualizado!');
  if (ok) closeModal('modalBaixa');
}

function openEditar(id) {
  ACTIVE_TITLE_ID = id;
  const t = DB.titulos.find(x => x.id === id);
  document.getElementById('meNome').value = t.parceiro_nome;
  document.getElementById('meNf').value = t.nf;
  document.getElementById('meVenc').value = t.vencimento;
  document.getElementById('meOrig').value = t.valor_orig;
  document.getElementById('meAj').value = t.ajuste;
  document.getElementById('meMotivo').value = '';
  document.getElementById('modalEditar').classList.replace('hidden', 'flex');
}

async function submitEditar(e) {
  e.preventDefault();
  const ok = await runAction('editTitle', {
    titulo_id: ACTIVE_TITLE_ID,
    parceiro_nome: document.getElementById('meNome').value,
    nf: document.getElementById('meNf').value,
    vencimento: document.getElementById('meVenc').value,
    valor_orig: document.getElementById('meOrig').value,
    ajuste: document.getElementById('meAj').value,
    motivo: document.getElementById('meMotivo').value
  }, 'Título editado e auditado!');
  if (ok) closeModal('modalEditar');
}

async function aprovarAlcada(id) {
  await runAction('approveAlcada', { titulo_id: id }, `Alçada do título ${id} aprovada!`);
}

function openHistorico(id) {
  const t = DB.titulos.find(x => x.id === id);
  document.getElementById('dhTitle').textContent = `${t.id} — ${t.parceiro_nome}`;
  document.getElementById('dhSub').textContent = `NF ${t.nf} | Líquido: ${fmtBRL(netVal(t))} | Pago: ${fmtBRL(t.valor_pago)} | Resta: ${fmtBRL(restVal(t))}`;

  const logs = DB.auditoria.filter(a => a.registro_id === id);
  const movs = DB.movimentos.filter(m => m.titulo_id === id);

  let html = '';
  if (t.link_drive) {
    html += `<div class="p-3 rounded-xl bg-sky-50 border border-sky-200 flex justify-between items-center"><span>📎 Comprovante/NF anexado no Drive</span><a href="${t.link_drive}" target="_blank" class="font-bold text-cobalt underline">Abrir Anexo</a></div>`;
  }
  html += `<h4 class="font-bold text-navy uppercase text-[11px]">Movimentos Financeiros deste Título</h4>`;
  html += movs.map(m => {
    const revBtn = (m.tipo === 'ENTRADA' || m.tipo === 'SAIDA') && !m.estornado
      ? `<button onclick="estornarMov('${m.id}')" class="px-2 py-1 rounded bg-red-600 text-white font-bold text-[10px]">Estornar</button>`
      : (m.estornado ? `<span class="text-[10px] text-slate-400">Estornado</span>` : '');
    return `<div class="p-3 rounded-xl border border-slate-200 flex justify-between items-center"><div><strong>${m.id} (${m.tipo})</strong> • ${m.banco_id} • ${m.forma_pgto}<div class="text-slate-500">${m.data_hora} — ${m.obs}</div></div><div class="text-right"><strong class="font-mono block">${fmtBRL(m.valor_bruto)}</strong>${revBtn}</div></div>`;
  }).join('') || '<p class="text-slate-400">Sem pagamentos registrados.</p>';

  html += `<h4 class="font-bold text-navy uppercase text-[11px] pt-2">Trilha de Auditoria</h4>`;
  html += logs.map(l => `<div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1"><div class="flex justify-between font-bold"><span>${l.evento}</span><span class="font-mono text-slate-500">${l.data_hora}</span></div><div class="font-mono text-[11px] text-navy">${l.before_after}</div><div class="text-slate-500 italic">Por: ${l.usuario} | Motivo: "${l.motivo}"</div></div>`).join('');

  document.getElementById('dhBody').innerHTML = html;
  document.getElementById('drawerHistorico').classList.replace('hidden', 'flex');
}

async function estornarMov(movId) {
  const motivo = prompt('Motivo obrigatório do estorno:');
  if (!motivo) return;
  const ok = await runAction('reversePayment', { movimento_id: movId, motivo }, 'Estorno realizado e saldo bancário recalculado!');
  if (ok) closeModal('drawerHistorico');
}

function triggerAttach(id) {
  PENDING_ATTACH_TITLE_ID = id;
  document.getElementById('hiddenAttachInput').click();
}

function handleAttachFileSelected(e) {
  const file = e.target.files[0];
  if (!file || !PENDING_ATTACH_TITLE_ID) return;
  const reader = new FileReader();
  reader.onload = async () => {
    const base64Data = reader.result.split(',')[1];
    await runAction('uploadAttachment', {
      titulo_id: PENDING_ATTACH_TITLE_ID, fileName: file.name, mimeType: file.type, base64Data
    }, 'Arquivo anexado no Google Drive!');
    e.target.value = '';
  };
  reader.readAsDataURL(file);
}

function cobrarWhatsapp(id) {
  const t = DB.titulos.find(x => x.id === id);
  const parceiro = DB.parceiros.find(p => p.id === t.parceiro_id || p.razao_social === t.parceiro_nome);
  const fone = (parceiro && parceiro.whatsapp) ? parceiro.whatsapp.replace(/\D/g, '') : '';
  const msg = encodeURIComponent(`Olá ${t.parceiro_nome}! Lembrete referente ao título ${t.nf} (${t.parcela}), vencimento ${fmtDateBR(t.vencimento)}, saldo em aberto de ${fmtBRL(restVal(t))}.`);
  window.open(`https://wa.me/${fone}?text=${msg}`, '_blank');
}

// ============================================================================
// MÓDULO BANCOS, TRANSFERÊNCIA & PARSER OFX REAL
// ============================================================================
function renderBancos() {
  document.getElementById('tbodyMovimentos').innerHTML = DB.movimentos.map(m => `
    <tr>
      <td class="py-2.5 px-4 text-slate-500">${m.data_hora}</td>
      <td class="py-2.5 px-4 font-bold">${m.banco_id}</td>
      <td class="py-2.5 px-4">${m.tipo} (${m.forma_pgto})</td>
      <td class="py-2.5 px-4">${m.titulo_id || '-'} • ${m.obs}</td>
      <td class="py-2.5 px-4 text-right font-bold ${Number(m.impacto_caixa) >= 0 ? 'text-emeraldCorp' : 'text-dangerCorp'}">${fmtBRL(m.impacto_caixa)}</td>
      <td class="py-2.5 px-4">${m.conciliado ? '✔ ' + m.fitid_ofx : 'Pendente'}</td>
      <td class="py-2.5 px-4 text-right">${(m.tipo === 'ENTRADA' || m.tipo === 'SAIDA') && !m.estornado ? `<button onclick="estornarMov('${m.id}')" class="text-dangerCorp font-bold underline">Estornar</button>` : '-'}</td>
    </tr>
  `).join('');
}

async function submitTransfer(e) {
  e.preventDefault();
  const ok = await runAction('transferBanks', {
    origem_banco_id: document.getElementById('trOrigem').value,
    destino_banco_id: document.getElementById('trDestino').value,
    valor: document.getElementById('trValor').value,
    obs: document.getElementById('trObs').value
  }, 'Transferência entre contas registrada!');
  if (ok) e.target.reset();
}

function parseOfxFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  const bancoId = document.getElementById('ofxBancoSel').value;
  const reader = new FileReader();
  reader.onload = () => {
    const text = reader.result;
    const blocks = text.split('<STMTTRN>').slice(1);
    const ofxTxns = blocks.map(b => ({
      fitid: (b.match(/<FITID>([^<\r\n]+)/) || [])[1]?.trim() || ('OFX-' + Math.random().toString(36).slice(2, 7)),
      amount: parseFloat(((b.match(/<TRNAMT>([^<\r\n]+)/) || [])[1] || '0').replace(',', '.')),
      memo: (b.match(/<MEMO>([^<\r\n]+)/) || [])[1]?.trim() || 'Movimento OFX'
    }));

    const pendentes = DB.movimentos.filter(m => m.banco_id === bancoId && !m.conciliado && !m.estornado);
    PENDING_OFX_MATCHES = [];
    const usedIds = new Set();

    ofxTxns.forEach(tx => {
      const hit = pendentes.find(m => !usedIds.has(m.id) && Math.abs(Number(m.impacto_caixa) - tx.amount) < 0.02);
      if (hit) {
        usedIds.add(hit.id);
        PENDING_OFX_MATCHES.push({ movimento_id: hit.id, fitid_ofx: tx.fitid, desc: tx.memo, val: tx.amount });
      }
    });

    document.getElementById('ofxMatchPreview').innerHTML = `Lidas <strong>${ofxTxns.length}</strong> transações no OFX. Encontrados <strong>${PENDING_OFX_MATCHES.length}</strong> pares exatos no banco ${bancoId}.`;
    document.getElementById('btnConfirmOfx').disabled = PENDING_OFX_MATCHES.length === 0;
  };
  reader.readAsText(file);
}

async function confirmOfxMatches() {
  if (!PENDING_OFX_MATCHES.length) return;
  const ok = await runAction('reconcileOfxBatch', { matches: PENDING_OFX_MATCHES }, `${PENDING_OFX_MATCHES.length} lançamentos conciliados!`);
  if (ok) {
    PENDING_OFX_MATCHES = [];
    document.getElementById('btnConfirmOfx').disabled = true;
    document.getElementById('ofxFileInput').value = '';
  }
}

// ============================================================================
// RELATÓRIOS & EXPORTAÇÃO CSV + ADMIN MASTER
// ============================================================================
let CSV_DATA = { headers: [], rows: [], name: 'relatorio.csv' };

function renderRelatorios() {
  const tipo = document.getElementById('repTipo').value;
  const thead = document.getElementById('repThead');
  const tbody = document.getElementById('repTbody');

  if (tipo === 'TITULOS') {
    CSV_DATA = {
      name: 'Relatorio_Titulos.csv',
      headers: ['ID', 'Natureza', 'Parceiro', 'NF', 'Vencimento', 'Liquido', 'Pago', 'Resta', 'Status'],
      rows: DB.titulos.map(t => [t.id, t.natureza, t.parceiro_nome, t.nf, fmtDateBR(t.vencimento), netVal(t).toFixed(2), Number(t.valor_pago).toFixed(2), restVal(t).toFixed(2), t.status])
    };
    thead.innerHTML = `<tr class="bg-navy text-white uppercase text-[10px]"><th class="py-2.5 px-4">ID / Nat</th><th class="py-2.5 px-4">Parceiro</th><th class="py-2.5 px-4">Vencimento</th><th class="py-2.5 px-4 text-right">Líquido</th><th class="py-2.5 px-4 text-right">Pago</th><th class="py-2.5 px-4 text-right">Resta</th><th class="py-2.5 px-4">Status</th></tr>`;
    tbody.innerHTML = DB.titulos.map(t => `<tr><td class="py-2 px-4 font-mono font-bold">${t.id} (${t.natureza})</td><td class="py-2 px-4">${t.parceiro_nome}</td><td class="py-2 px-4 font-mono">${fmtDateBR(t.vencimento)}</td><td class="py-2 px-4 text-right font-mono">${fmtBRL(netVal(t))}</td><td class="py-2 px-4 text-right font-mono text-emeraldCorp">${fmtBRL(t.valor_pago)}</td><td class="py-2 px-4 text-right font-mono text-amberCorp">${fmtBRL(restVal(t))}</td><td class="py-2 px-4 font-bold">${t.status}</td></tr>`).join('');
  } else if (tipo === 'CAIXA') {
    CSV_DATA = {
      name: 'Relatorio_Caixa.csv',
      headers: ['ID', 'Data', 'Banco', 'Tipo', 'Forma', 'Impacto'],
      rows: DB.movimentos.map(m => [m.id, m.data_hora, m.banco_id, m.tipo, m.forma_pgto, Number(m.impacto_caixa).toFixed(2)])
    };
    thead.innerHTML = `<tr class="bg-navy text-white uppercase text-[10px]"><th class="py-2.5 px-4">Data</th><th class="py-2.5 px-4">Banco</th><th class="py-2.5 px-4">Tipo / Forma</th><th class="py-2.5 px-4 text-right">Impacto</th></tr>`;
    tbody.innerHTML = DB.movimentos.map(m => `<tr><td class="py-2 px-4 font-mono">${m.data_hora}</td><td class="py-2 px-4">${m.banco_id}</td><td class="py-2 px-4">${m.tipo} (${m.forma_pgto})</td><td class="py-2 px-4 text-right font-mono font-bold">${fmtBRL(m.impacto_caixa)}</td></tr>`).join('');
  } else {
    CSV_DATA = {
      name: 'Relatorio_Auditoria.csv',
      headers: ['Data', 'Usuario', 'Evento', 'Registro', 'Before_After', 'Motivo'],
      rows: DB.auditoria.map(a => [a.data_hora, a.usuario, a.evento, a.registro_id, a.before_after, a.motivo])
    };
    thead.innerHTML = `<tr class="bg-navy text-white uppercase text-[10px]"><th class="py-2.5 px-4">Data</th><th class="py-2.5 px-4">Usuário</th><th class="py-2.5 px-4">Evento</th><th class="py-2.5 px-4">Before &rarr; After</th></tr>`;
    tbody.innerHTML = DB.auditoria.map(a => `<tr><td class="py-2 px-4 font-mono">${a.data_hora}</td><td class="py-2 px-4">${a.usuario}</td><td class="py-2 px-4 font-bold">${a.evento} (${a.registro_id})</td><td class="py-2 px-4 font-mono">${a.before_after} | "${a.motivo}"</td></tr>`).join('');
  }
}

function exportReportCsv() {
  const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = '\uFEFF' + [CSV_DATA.headers.map(esc).join(';'), ...CSV_DATA.rows.map(r => r.map(esc).join(';'))].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  a.download = CSV_DATA.name;
  a.click();
}

function renderAdmin() {
  document.getElementById('cfgNome').value = DB.config.nome_empresa || '';
  document.getElementById('cfgAlcada').value = DB.config.teto_alcada || 5000;
  document.getElementById('cfgImposto').value = DB.config.imposto_dre_pct || 8.5;
  document.getElementById('cfgLicenca').value = DB.config.status_licenca || 'ATIVA';

  document.getElementById('tbodyUsuarios').innerHTML = (DB.usuarios || []).map(u => {
    const dis = u.perfil === 'ADM_MASTER' ? 'disabled' : '';
    const cb = (fld) => `<input type="checkbox" ${u[fld] ? 'checked' : ''} ${dis} onchange="togglePerm('${u.id}','${fld}',this.checked)" />`;
    return `<tr><td class="py-2 px-3"><strong>${u.nome}</strong><div class="text-[10px] font-mono text-slate-500">${u.perfil} • ${u.email}</div></td><td class="text-center">${cb('perm_lancar')}</td><td class="text-center">${cb('perm_editar')}</td><td class="text-center">${cb('perm_aprovar')}</td><td class="text-center">${cb('perm_bancos')}</td><td class="text-center">${cb('ativo')}</td></tr>`;
  }).join('');

  document.getElementById('tbodyAuditoria').innerHTML = DB.auditoria.map(a => `
    <tr><td class="py-2 px-4 text-slate-500">${a.data_hora}</td><td class="py-2 px-4 font-bold">${a.usuario}</td><td class="py-2 px-4">${a.evento}</td><td class="py-2 px-4">${a.registro_id}</td><td class="py-2 px-4">${a.before_after} <em class="text-slate-500">(${a.motivo})</em></td></tr>
  `).join('');
}

async function submitNewUser(e) {
  e.preventDefault();
  const perfil = document.getElementById('usrPerfil').value;
  const ok = await runAction('saveUser', {
    nome: document.getElementById('usrNome').value.trim(),
    email: document.getElementById('usrEmail').value.trim(),
    senha: document.getElementById('usrSenha').value,
    perfil, perm_lancar: perfil !== 'AUDITOR', perm_editar: perfil === 'SUPERVISOR', perm_aprovar: perfil === 'SUPERVISOR', perm_bancos: perfil !== 'AUDITOR', ativo: true
  }, 'Colaborador cadastrado na planilha!');
  if (ok) e.target.reset();
}

async function togglePerm(id, field, val) {
  const u = DB.usuarios.find(x => x.id === id);
  if (!u) return;
  await runAction('saveUser', { ...u, [field]: val }, 'Permissão atualizada!');
}

async function submitConfig(e) {
  e.preventDefault();
  await runAction('updateConfig', {
    nome_empresa: document.getElementById('cfgNome').value,
    teto_alcada: document.getElementById('cfgAlcada').value,
    imposto_dre_pct: document.getElementById('cfgImposto').value,
    status_licenca: document.getElementById('cfgLicenca').value
  }, 'Configurações salvas!');
}
