/**
 * NexaCore ERP + Mini-CRM — js/api.js
 * Cliente de API para Google Apps Script (text/plain CORS-safe) + Motor Demo LocalStorage.
 */

const DEFAULT_API_URL = 'https://script.google.com/macros/s/AKfycbxcYQkqhZ97ZeCCkhbzhR1pYr9UJs-yNzS7S-vukxDmOXnz6zPcpsA4Uun7XI31v0U/exec';
const DEMO_STORAGE_KEY = 'nexacore_demo_db_v1';

const ApiClient = {
  mode: 'GAS', // Abre na tela de Login real por padrão
  apiUrl: DEFAULT_API_URL,
  token: '',

  initFromStorage() {
    const params = new URLSearchParams(window.location.search);
    const paramApi = params.get('api');
    if (paramApi) localStorage.setItem('nexacore_api_url', paramApi);

    this.apiUrl = localStorage.getItem('nexacore_api_url') || DEFAULT_API_URL;
    this.token = localStorage.getItem('nexacore_token') || '';
    this.mode = localStorage.getItem('nexacore_mode') || 'GAS';
  },

  async login(apiUrl, email, senha) {
    const targetUrl = apiUrl || DEFAULT_API_URL;
    localStorage.setItem('nexacore_api_url', targetUrl);
    this.apiUrl = targetUrl;
    this.mode = 'GAS';
    localStorage.setItem('nexacore_mode', 'GAS');

    const res = await this._postGas('login', { email, senha });
    this.token = res.token;
    localStorage.setItem('nexacore_token', res.token);
    return res;
  },

  enterDemo() {
    this.mode = 'DEMO';
    localStorage.setItem('nexacore_mode', 'DEMO');
    const db = this._loadDemoDb();
    return { token: 'demo-token', user: db.usuarios[0], bootstrap: db };
  },

  async call(action, payload = {}) {
    if (this.mode === 'DEMO') {
      return this._handleDemoAction(action, payload);
    }
    return this._postGas(action, payload);
  },

  async _postGas(action, payload) {
    const resp = await fetch(this.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, token: this.token, payload })
    });
    const json = await resp.json();
    if (!json.ok) {
      if (json.code === 'UNAUTHORIZED') logout();
      throw new Error(json.error || 'Erro na API Apps Script.');
    }
    return json.data;
  },

  // ================= MOTOR DEMO LOCALSTORAGE (ESPELHA O APPS SCRIPT) =================
  _loadDemoDb() {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) return JSON.parse(raw);

    const today = new Date().toISOString().split('T')[0];
    const seed = {
      config: { nome_empresa: 'Distribuidora Vanguarda (DEMO)', teto_alcada: '5000', imposto_dre_pct: '8.5', status_licenca: 'ATIVA' },
      user: { id: 'USR-001', nome: 'Administrador Master', email: 'admin@empresa.com.br', perfil: 'ADM_MASTER', perm_lancar: true, perm_editar: true, perm_aprovar: true, perm_bancos: true },
      bancos: [
        { id: 'inter', nome: 'Banco Inter PJ', agencia_conta: 'CC 998120-4', saldo_inicial: 120000, saldo_atual: 125000, ativo: true },
        { id: 'bradesco', nome: 'Bradesco Corporate', agencia_conta: 'CC 44210-1', saldo_inicial: 85000, saldo_atual: 85000, ativo: true },
        { id: 'bb', nome: 'Banco do Brasil', agencia_conta: 'CC 11904-2', saldo_inicial: 64000, saldo_atual: 64000, ativo: true },
        { id: 'mp', nome: 'Mercado Pago', agencia_conta: 'Conta Digital', saldo_inicial: 25000, saldo_atual: 25000, ativo: true }
      ],
      parceiros: [
        { id: 'PAR-0001', tipo: 'CLIENTE', razao_social: 'Distribuidora Norte Ltda', cnpj_cpf: '14.882.109/0001-44', whatsapp: '5511999991111', email: 'fin@norte.com.br', limite_credito: 50000, bloquear_se_atrasado: true },
        { id: 'PAR-0002', tipo: 'FORNECEDOR', razao_social: 'Transportadora Sul S/A', cnpj_cpf: '19.442.810/0001-22', whatsapp: '5511988882222', email: 'cob@sul.com.br', limite_credito: 0, bloquear_se_atrasado: false }
      ],
      pedidos: [
        { id: 'PED-0001', parceiro_id: 'PAR-0001', parceiro_nome: 'Distribuidora Norte Ltda', data: today, etapa: 'APROVADO', valor_total: 9000, condicao_pgto: 'Entrada 3k + 2x 3k', titulo_gerado_ref: '' }
      ],
      titulos: [
        { id: 'CR-0001', natureza: 'RECEBER', parceiro_id: 'PAR-0001', parceiro_nome: 'Distribuidora Norte Ltda', pedido_id: '', nf: 'NF-4810', parcela: '1/1', centro_custo: 'CC-01 Comercial', plano_contas: '1.01 Receita de Vendas', emissao: today, vencimento: '2026-12-10', valor_orig: 12000, ajuste: 0, valor_pago: 5000, status: 'PARCIAL', alcada_status: 'LIBERADO', link_drive: '' },
        { id: 'CP-0002', natureza: 'PAGAR', parceiro_id: 'PAR-0002', parceiro_nome: 'Transportadora Sul S/A', pedido_id: '', nf: 'CTe-9012', parcela: '1/1', centro_custo: 'CC-02 Logística', plano_contas: '3.01 CMV / Custos Diretos', emissao: today, vencimento: '2026-12-08', valor_orig: 7200, ajuste: 0, valor_pago: 0, status: 'PENDENTE', alcada_status: 'AGUARDANDO_ALCADA', link_drive: '' }
      ],
      movimentos: [
        { id: 'MOV-0001', data_hora: new Date().toLocaleString('pt-BR'), tipo: 'ENTRADA', banco_id: 'inter', titulo_id: 'CR-0001', forma_pgto: 'PIX', valor_bruto: 5000, taxa_mdr: 0, valor_liquido: 5000, impacto_caixa: 5000, fitid_ofx: '', conciliado: false, estornado: false, operador: 'Admin Master', obs: 'Entrada NF-4810' }
      ],
      auditoria: [
        { id: 'AUD-0001', data_hora: new Date().toLocaleString('pt-BR'), usuario: 'Admin Master', entidade: 'TITULO', registro_id: 'CR-0001', evento: 'PAYMENT', before_after: 'Pago: R$ 0.00 -> R$ 5000.00 | Resta: R$ 7000.00', motivo: 'Entrada inicial' }
      ],
      budget: [
        { competencia: today.slice(0, 7), centro_custo: 'CC-01 Comercial', teto_previsto: 45000 },
        { competencia: today.slice(0, 7), centro_custo: 'CC-02 Logística', teto_previsto: 120000 },
        { competencia: today.slice(0, 7), centro_custo: 'CC-03 Adm / TI', teto_previsto: 35000 }
      ],
      usuarios: [
        { id: 'USR-001', nome: 'Administrador Master', email: 'admin@empresa.com.br', perfil: 'ADM_MASTER', perm_lancar: true, perm_editar: true, perm_aprovar: true, perm_bancos: true, ativo: true }
      ]
    };
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(seed));
    return seed;
  },

  _saveDemoDb(db) {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(db));
  },

  _handleDemoAction(action, p) {
    const db = this._loadDemoDb();
    const r2 = n => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
    const today = new Date().toISOString().split('T')[0];
    const now = new Date().toLocaleString('pt-BR');
    const recalcBank = id => {
      const b = db.bancos.find(x => x.id === id);
      if (!b) return;
      b.saldo_atual = r2(Number(b.saldo_inicial) + db.movimentos.filter(m => m.banco_id === id).reduce((a, m) => a + Number(m.impacto_caixa), 0));
    };
    const compStatus = t => {
      const rest = r2(Math.max(0, Number(t.valor_orig) + Number(t.ajuste) - Number(t.valor_pago)));
      if (rest <= 0.01) return 'QUITADO';
      if (t.vencimento < today) return 'ATRASADO';
      return Number(t.valor_pago) > 0 ? 'PARCIAL' : 'PENDENTE';
    };
    const audit = (ent, id, ev, diff, mot) => db.auditoria.unshift({ id: 'AUD-' + (db.auditoria.length + 1), data_hora: now, usuario: db.user.nome, entidade: ent, registro_id: id, evento: ev, before_after: diff, motivo: mot });

    if (action === 'getBootstrap') return db;
    if (action === 'savePartner') {
      const obj = { id: 'PAR-' + String(db.parceiros.length + 1).padStart(4, '0'), ...p };
      db.parceiros.push(obj);
      audit('PARCEIRO', obj.id, 'CREATED', obj.razao_social, 'Cadastro CRM');
    } else if (action === 'createOrder') {
      const obj = { id: 'PED-' + String(db.pedidos.length + 1).padStart(4, '0'), data: today, titulo_gerado_ref: '', responsavel: db.user.nome, ...p };
      db.pedidos.unshift(obj);
      audit('PEDIDO_CRM', obj.id, 'CREATED', `${obj.parceiro_nome} R$ ${obj.valor_total}`, 'Pedido CRM');
    } else if (action === 'convertOrderToTitle') {
      const ped = db.pedidos.find(x => x.id === p.pedido_id);
      if (!ped) throw new Error('Pedido não encontrado.');
      this._handleDemoAction('createTitle', { natureza: 'RECEBER', parceiro_id: ped.parceiro_id, parceiro_nome: ped.parceiro_nome, pedido_id: ped.id, nf: p.nf || ped.id, centro_custo: 'CC-01 Comercial', plano_contas: '1.01 Receita de Vendas', vencimento: p.primeiro_vencimento || today, valor_orig: ped.valor_total, ajuste: 0, parcelas: p.parcelas || 1, valor_entrada: p.valor_entrada || 0, banco_id: p.banco_id || 'inter' });
      const freshDb = this._loadDemoDb();
      freshDb.pedidos.find(x => x.id === ped.id).etapa = 'FATURADO';
      this._saveDemoDb(freshDb);
      return freshDb;
    } else if (action === 'createTitle') {
      const net = r2(Number(p.valor_orig) + Number(p.ajuste || 0));
      const ent = Math.min(net, Math.max(0, r2(p.valor_entrada || 0)));
      const parcs = Math.max(1, parseInt(p.parcelas || 1, 10));
      if (ent > 0) {
        const id = (p.natureza === 'RECEBER' ? 'CR-' : 'CP-') + String(db.titulos.length + 1).padStart(4, '0');
        db.titulos.unshift({ id, natureza: p.natureza, parceiro_id: p.parceiro_id || '', parceiro_nome: p.parceiro_nome, pedido_id: p.pedido_id || '', nf: p.nf, parcela: net > ent ? 'Entrada' : '1/1', centro_custo: p.centro_custo, plano_contas: p.plano_contas, emissao: today, vencimento: today, valor_orig: ent, ajuste: 0, valor_pago: ent, status: 'QUITADO', alcada_status: 'LIBERADO', link_drive: '' });
        const liq = Math.max(0, r2(ent - Number(p.taxa_mdr || 0)));
        db.movimentos.unshift({ id: 'MOV-' + String(db.movimentos.length + 1).padStart(4, '0'), data_hora: now, tipo: p.natureza === 'RECEBER' ? 'ENTRADA' : 'SAIDA', banco_id: p.banco_id || 'inter', titulo_id: id, forma_pgto: p.forma_pgto || 'PIX', valor_bruto: ent, taxa_mdr: Number(p.taxa_mdr || 0), valor_liquido: liq, impacto_caixa: p.natureza === 'RECEBER' ? liq : -liq, fitid_ofx: '', conciliado: false, estornado: false, operador: db.user.nome, obs: 'Entrada no ato' });
        recalcBank(p.banco_id || 'inter');
        audit('TITULO', id, 'CREATED', `Entrada R$ ${ent.toFixed(2)}`, 'Lançamento com entrada');
      }
      const rest = r2(net - ent);
      if (rest > 0) {
        const base = r2(rest / parcs);
        let acc = 0;
        for (let i = 1; i <= parcs; i++) {
          const val = i === parcs ? r2(rest - acc) : base;
          acc = r2(acc + val);
          const dt = new Date((p.vencimento || today) + 'T12:00:00');
          dt.setMonth(dt.getMonth() + i - 1);
          const vIso = dt.toISOString().split('T')[0];
          const id = (p.natureza === 'RECEBER' ? 'CR-' : 'CP-') + String(db.titulos.length + 1).padStart(4, '0');
          const tObj = { id, natureza: p.natureza, parceiro_id: p.parceiro_id || '', parceiro_nome: p.parceiro_nome, pedido_id: p.pedido_id || '', nf: p.nf, parcela: `${i}/${parcs}`, centro_custo: p.centro_custo, plano_contas: p.plano_contas, emissao: today, vencimento: vIso, valor_orig: val, ajuste: 0, valor_pago: 0, status: vIso < today ? 'ATRASADO' : 'PENDENTE', alcada_status: 'LIBERADO', link_drive: '' };
          db.titulos.unshift(tObj);
          audit('TITULO', id, 'CREATED', `Parcela ${tObj.parcela}: R$ ${val.toFixed(2)}`, p.obs || 'Lançamento');
        }
      }
    } else if (action === 'registerPayment') {
      const t = db.titulos.find(x => x.id === p.titulo_id);
      if (!t) throw new Error('Título não encontrado');
      const prev = Number(t.valor_pago);
      t.ajuste = r2(Number(t.ajuste) - Number(p.desconto || 0) + Number(p.juros_multa || 0));
      t.valor_pago = r2(prev + Number(p.valor_bruto));
      t.status = compStatus(t);
      const liq = Math.max(0, r2(Number(p.valor_bruto) - Number(p.taxa_mdr || 0)));
      db.movimentos.unshift({ id: 'MOV-' + String(db.movimentos.length + 1).padStart(4, '0'), data_hora: now, tipo: t.natureza === 'RECEBER' ? 'ENTRADA' : 'SAIDA', banco_id: p.banco_id, titulo_id: t.id, forma_pgto: p.forma_pgto, valor_bruto: Number(p.valor_bruto), taxa_mdr: Number(p.taxa_mdr || 0), valor_liquido: liq, impacto_caixa: t.natureza === 'RECEBER' ? liq : -liq, fitid_ofx: '', conciliado: false, estornado: false, operador: db.user.nome, obs: p.obs || '' });
      recalcBank(p.banco_id);
      audit('TITULO', t.id, 'PAYMENT', `Pago: R$ ${prev.toFixed(2)} -> R$ ${t.valor_pago.toFixed(2)} (${t.status})`, p.obs || 'Baixa');
    } else if (action === 'reversePayment') {
      const m = db.movimentos.find(x => x.id === p.movimento_id);
      if (!m || m.estornado) throw new Error('Movimento inválido ou já estornado.');
      m.estornado = true;
      db.movimentos.unshift({ id: 'MOV-' + String(db.movimentos.length + 1).padStart(4, '0'), data_hora: now, tipo: 'ESTORNO', banco_id: m.banco_id, titulo_id: m.titulo_id, forma_pgto: m.forma_pgto, valor_bruto: m.valor_bruto, taxa_mdr: m.taxa_mdr, valor_liquido: m.valor_liquido, impacto_caixa: -Number(m.impacto_caixa), fitid_ofx: '', conciliado: false, estornado: false, operador: db.user.nome, obs: `Estorno ${m.id}: ${p.motivo}` });
      recalcBank(m.banco_id);
      const t = db.titulos.find(x => x.id === m.titulo_id);
      if (t) {
        const prev = Number(t.valor_pago);
        t.valor_pago = Math.max(0, r2(prev - Number(m.valor_bruto)));
        t.status = compStatus(t);
        audit('TITULO', t.id, 'REVERSED', `Estorno ${m.id} | Pago: R$ ${prev.toFixed(2)} -> R$ ${t.valor_pago.toFixed(2)}`, p.motivo);
      }
    } else if (action === 'editTitle') {
      const t = db.titulos.find(x => x.id === p.titulo_id);
      if (!t) throw new Error('Título não encontrado');
      const diff = `Orig: ${t.valor_orig}->${p.valor_orig} | Venc: ${t.vencimento}->${p.vencimento}`;
      Object.assign(t, { parceiro_nome: p.parceiro_nome, nf: p.nf, vencimento: p.vencimento, valor_orig: Number(p.valor_orig), ajuste: Number(p.ajuste) });
      t.status = compStatus(t);
      audit('TITULO', t.id, 'EDITED', diff, p.motivo);
    } else if (action === 'approveAlcada') {
      const t = db.titulos.find(x => x.id === p.titulo_id);
      if (t) { t.alcada_status = 'APROVADO'; audit('TITULO', t.id, 'APPROVED', 'Alçada liberada', 'Aprovação Master'); }
    } else if (action === 'transferBanks') {
      db.movimentos.unshift({ id: 'MOV-' + String(db.movimentos.length + 1).padStart(4, '0'), data_hora: now, tipo: 'TRANSF_OUT', banco_id: p.origem_banco_id, titulo_id: '', forma_pgto: 'TED/PIX', valor_bruto: Number(p.valor), taxa_mdr: 0, valor_liquido: Number(p.valor), impacto_caixa: -Number(p.valor), fitid_ofx: '', conciliado: false, estornado: false, operador: db.user.nome, obs: p.obs });
      db.movimentos.unshift({ id: 'MOV-' + String(db.movimentos.length + 2).padStart(4, '0'), data_hora: now, tipo: 'TRANSF_IN', banco_id: p.destino_banco_id, titulo_id: '', forma_pgto: 'TED/PIX', valor_bruto: Number(p.valor), taxa_mdr: 0, valor_liquido: Number(p.valor), impacto_caixa: Number(p.valor), fitid_ofx: '', conciliado: false, estornado: false, operador: db.user.nome, obs: p.obs });
      recalcBank(p.origem_banco_id);
      recalcBank(p.destino_banco_id);
      audit('BANCO', `${p.origem_banco_id}->${p.destino_banco_id}`, 'TRANSFER', `R$ ${Number(p.valor).toFixed(2)}`, p.obs || 'Transferência');
    } else if (action === 'reconcileOfxBatch') {
      (p.matches || []).forEach(pair => {
        const m = db.movimentos.find(x => x.id === pair.movimento_id);
        if (m) { m.fitid_ofx = pair.fitid_ofx; m.conciliado = true; }
      });
      audit('CONCILIACAO_OFX', 'LOTE', 'RECONCILED', `${(p.matches || []).length} itens conciliados`, 'Parser OFX');
    } else if (action === 'saveUser') {
      const idx = db.usuarios.findIndex(u => u.id === p.id);
      if (idx >= 0) db.usuarios[idx] = { ...db.usuarios[idx], ...p };
      else db.usuarios.push({ id: 'USR-' + String(db.usuarios.length + 1).padStart(3, '0'), ...p });
      audit('USUARIO', p.email, 'SAVED', `Perfil: ${p.perfil}`, 'Gestão Equipe');
    } else if (action === 'updateConfig') {
      Object.assign(db.config, p);
      audit('CONFIG', 'GLOBAL', 'UPDATED', JSON.stringify(p), 'Parâmetros');
    } else if (action === 'uploadAttachment') {
      const t = db.titulos.find(x => x.id === p.titulo_id);
      if (t) { t.link_drive = '#demo-anexo-' + encodeURIComponent(p.fileName); audit('TITULO', t.id, 'ATTACHMENT', p.fileName, 'Anexo demo'); }
    }

    this._saveDemoDb(db);
    return { ok: true };
  }
};
