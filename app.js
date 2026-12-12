/* Paginação Pro – Edilson Azulejista */
const { createApp } = Vue;

const CHAVE = 'paginacao_pro_v1';
const SOBRA_PADRAO = 15; // % de sobra de revestimento
const KG_ARG_M2 = 8.5;   // argamassa por m²
const SACO_KG = 20;

const uid = p => p + Date.now() + Math.random().toString(36).slice(2, 7);
const num = v => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? n : 0; };
const pctSobra = a => (a.margemPerda === '' || a.margemPerda == null || !Number.isFinite(+a.margemPerda)) ? SOBRA_PADRAO : Math.max(0, +a.margemPerda);
const mod = (v, p) => ((v % p) + p) % p;
const fm = (n, d = 2) => (Number.isFinite(n) ? n : 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });

const novoAmb = (o = {}) => ({
  id: uid('a'), nome: 'Ambiente 1', tipo: 'piso', largura: '', comprimento: '',
  pecaLargura: '', pecaComprimento: '', junta: '', padrao: 'alinhado', pontoPartida: 'centro',
  incluirRodaPe: false, alturaRodaPe: '', descontoRodaPe: '', margemPerda: SOBRA_PADRAO, interferencias: [], ...o
});
const novoProj = (nome = '') => ({ id: uid('p'), nome, cliente: '', ambientes: [novoAmb()] });

/* Paginação: posição de cada peça (inteira ou recortada) dentro do ambiente */
function grade(a) {
  const W = num(a.largura), L = num(a.comprimento);
  const tw = num(a.pecaLargura) / 100, tl = num(a.pecaComprimento) / 100, j = num(a.junta) / 1000;
  if (!W || !L || !tw || !tl) return { tiles: [], W, L, tw, tl };
  const px = tw + j, py = tl + j, pp = a.pontoPartida || 'centro';
  const ox = pp === 'centro' ? mod(W, px) / 2 : pp.endsWith('dir') ? mod(W - tw, px) : 0;
  const oy = pp === 'centro' ? mod(L, py) / 2 : pp.includes('inf') ? mod(L - tl, py) : 0;
  const tiles = [];
  const maxR = Math.ceil(L / py) + 1, maxC = Math.ceil(W / px) + 2;
  if (maxR * maxC > 40000) return { tiles: [], W, L, tw, tl, demais: true };
  for (let r = -1; r <= maxR; r++) {
    let sh = 0;
    if (a.padrao === 'amarrado50' && Math.abs(r) % 2 === 1) sh = px / 2;
    else if (a.padrao === 'amarrado33') sh = px * (Math.abs(r) % 3) / 3;
    for (let c = -3; c <= maxC; c++) {
      const x = c * px + ox + sh, y = r * py + oy;
      const x0 = Math.max(0, x), x1 = Math.min(W, x + tw), y0 = Math.max(0, y), y1 = Math.min(L, y + tl);
      const w = x1 - x0, h = y1 - y0;
      if (w > 0.005 && h > 0.005) tiles.push({ x: x0, y: y0, w, h, full: Math.abs(w - tw) < 0.005 && Math.abs(h - tl) < 0.005, thin: w < 0.05 || h < 0.05 });
    }
  }
  return { tiles, W, L, tw, tl };
}

const areaLiq = a => Math.max(0, num(a.largura) * num(a.comprimento) - (a.interferencias || []).reduce((s, i) => s + num(i.largura) * num(i.altura), 0));

function rodape(a) {
  if (!a.incluirRodaPe) return { perim: 0, tiras: 0, tirasPeca: 0, pecasRoda: 0 };
  const tw = num(a.pecaLargura) / 100, tl = num(a.pecaComprimento) / 100, ah = num(a.alturaRodaPe) / 100;
  const perim = Math.max(0, 2 * num(a.largura) + 2 * num(a.comprimento) - num(a.descontoRodaPe));
  // tiras cortadas no sentido do comprimento da peça: cada tira tem a largura da peça
  const tirasPeca = ah > 0 && tl > 0 ? Math.floor(tl / ah) : 0;
  const tiras = tw > 0 ? Math.ceil(perim / tw) : 0;
  const pecasRoda = tirasPeca > 0 ? Math.ceil(tiras / tirasPeca) : 0;
  return { perim, tiras, tirasPeca, pecasRoda };
}

function carregar() {
  try {
    const d = JSON.parse(localStorage.getItem(CHAVE) || 'null');
    if (d && Array.isArray(d.projetos) && d.projetos.length) {
      d.projetos.forEach(p => {
        if (!Array.isArray(p.ambientes) || !p.ambientes.length) p.ambientes = [novoAmb()];
        p.ambientes = p.ambientes.map(a => novoAmb(a));
      });
      return d;
    }
  } catch (e) { /* dados corrompidos: começa do zero */ }
  return null;
}

createApp({
  data() {
    return {
      projetos: [], pid: null, aid: null, tab: '2d', obra: false, cotas: true, zoom: 1, pan: { x: 0, y: 0 }, drag: null, copiado: false,
      presets: [[60, 60], [80, 80], [90, 90], [120, 60], [120, 120], [20, 120]]
    };
  },
  computed: {
    proj() { return this.projetos.find(p => p.id === this.pid) || this.projetos[0]; },
    amb() { return this.proj.ambientes.find(a => a.id === this.aid) || this.proj.ambientes[0]; },
    nomePonto() {
      return { centro: 'centralizado', 'canto-sup-esq': 'canto superior esquerdo', 'canto-inf-esq': 'canto inferior esquerdo', 'canto-sup-dir': 'canto superior direito', 'canto-inf-dir': 'canto inferior direito' }[this.amb.pontoPartida];
    },
    calc() {
      const a = this.amb, g = grade(a), liq = areaLiq(a), comSobra = liq * (1 + pctSobra(a) / 100);
      const inteiras = g.tiles.filter(t => t.full).length, cuts = g.tiles.filter(t => !t.full);
      const pool = [], lista = [], bordas = {};
      cuts.forEach(t => {
        const horiz = t.w < g.tw - 0.005;
        const need = (horiz ? t.w : t.h) * 100, left = (horiz ? g.tw - t.w : g.tl - t.h) * 100;
        const i = pool.findIndex(s => s >= need);
        let re = false;
        if (i > -1) { pool.splice(i, 1); re = true; } else if (left >= 10) pool.push(left);
        const borda = horiz ? (t.x <= 0.001 ? 'Esquerda' : 'Direita') : (t.y <= 0.001 ? 'Superior' : 'Inferior');
        const k = { Esquerda: 'esq', Direita: 'dir', Superior: 'sup', Inferior: 'inf' }[borda];
        if (bordas[k] === undefined) bordas[k] = need;
        lista.push({ borda, w: t.w * 100, h: t.h * 100, sobra: left, re });
      });
      const area = g.tw * g.tl;
      return {
        liq, comSobra, pecas: area > 0 ? Math.ceil(comSobra / area - 1e-9) : 0, inteiras, cortes: cuts.length, salvas: lista.filter(c => c.re).length,
        fino: g.tiles.some(t => t.thin), lista: lista.slice(0, 30), totalLista: lista.length, bordas, ...rodape(a)
      };
    },
    lista() {
      const p = this.proj;
      const itens = p.ambientes.map(a => {
        const liq = areaLiq(a), pct = pctSobra(a), sobra = liq * (1 + pct / 100);
        const pa = (num(a.pecaLargura) / 100) * (num(a.pecaComprimento) / 100);
        return { nome: a.nome || 'Ambiente', liq, pct, sobra, pecas: pa > 0 ? Math.ceil(sobra / pa - 1e-9) : 0, pecasRoda: rodape(a).pecasRoda };
      });
      const totLiq = itens.reduce((s, i) => s + i.liq, 0), totSobra = itens.reduce((s, i) => s + i.sobra, 0);
      const totPecas = itens.reduce((s, i) => s + i.pecas + i.pecasRoda, 0);
      const kgArg = totLiq * KG_ARG_M2, sacos = Math.ceil(kgArg / SACO_KG - 1e-9);
      let t = 'LISTA DE MATERIAIS\n';
      t += 'Cliente: ' + (p.cliente || 'a confirmar') + '\n';
      t += 'Obra: ' + (p.nome || 'a confirmar') + '\n';
      t += '\nREVESTIMENTO (área real + sobra)\n';
      itens.forEach(i => {
        t += '- ' + i.nome + ': ' + fm(i.liq) + ' m² + ' + fm(i.pct, 0) + '% = ' + fm(i.sobra) + ' m²';
        if (i.pecas) t += ' (' + i.pecas + ' peças' + (i.pecasRoda ? ' + ' + i.pecasRoda + ' para rodapé' : '') + ')';
        t += '\n';
      });
      t += 'Total de revestimento: ' + fm(totSobra) + ' m²' + (totPecas ? ' (' + totPecas + ' peças)' : '') + '\n';
      t += '\nARGAMASSA (8,5 kg por m²)\nTotal: ' + fm(totLiq) + ' m² x 8,5 kg = ' + fm(kgArg) + ' kg (' + sacos + ' sacos de 20 kg)\n';
      t += '\nREJUNTE\n- Compra do rejunte – solicitar orientação e quantidade correta com o vendedor da loja de materiais de construção\n';
      t += '\nOUTROS ITENS\n- Ralo – a confirmar\n- Impermeabilizante: 1 unidade de 18 kg Via Plus 2000 Fibras – a confirmar\n- Ripa de pinus 1×2 polegadas (para sustentação dos porcelanatos de parede) – a confirmar\n- Salva-piso – a confirmar\n- Lona de proteção – a confirmar\n';
      t += '\nObservação: Fornecimento de argamassa disponível caso o cliente tenha interesse.';
      return { itens, totLiq, totSobra, totPecas, kgArg, sacos, texto: t };
    }
  },
  watch: {
    projetos: { deep: true, handler() { this.salvar(); this.$nextTick(this.draw); } },
    pid() { this.salvar(); this.aid = null; this.$nextTick(this.draw); },
    tab() { this.$nextTick(this.draw); },
    zoom() { this.draw(); }, cotas() { this.draw(); }, aid() { this.$nextTick(this.draw); }
  },
  created() {
    const d = carregar();
    if (d) { this.projetos = d.projetos; this.pid = d.pid && d.projetos.some(p => p.id === d.pid) ? d.pid : d.projetos[0].id; }
    else { this.projetos = [novoProj()]; this.pid = this.projetos[0].id; }
  },
  mounted() {
    window.addEventListener('resize', this.draw);
    this.$nextTick(this.draw);
  },
  methods: {
    fm,
    salvar() { try { localStorage.setItem(CHAVE, JSON.stringify({ pid: this.pid, projetos: this.projetos })); } catch (e) { /* sem armazenamento */ } },
    novoProjeto() { const p = novoProj('Nova obra'); this.projetos.push(p); this.pid = p.id; },
    duplicarProjeto() {
      const c = JSON.parse(JSON.stringify(this.proj));
      c.id = uid('p'); c.nome = (c.nome || 'Obra') + ' (cópia)'; c.ambientes.forEach(a => { a.id = uid('a'); });
      this.projetos.push(c); this.pid = c.id;
    },
    delProjeto() {
      if (!confirm('Excluir a obra "' + (this.proj.nome || 'Obra sem nome') + '"?')) return;
      const id = this.proj.id;
      this.projetos = this.projetos.filter(p => p.id !== id);
      if (!this.projetos.length) this.projetos.push(novoProj());
      this.pid = this.projetos[0].id;
    },
    addAmb() { const a = novoAmb({ nome: 'Ambiente ' + (this.proj.ambientes.length + 1) }); this.proj.ambientes.push(a); this.aid = a.id; },
    delAmb() {
      if (this.proj.ambientes.length <= 1) return;
      if (!confirm('Excluir o ambiente "' + this.amb.nome + '"?')) return;
      const id = this.amb.id; this.proj.ambientes = this.proj.ambientes.filter(a => a.id !== id); this.aid = null;
    },
    toggleObra() { this.obra = !this.obra; this.tab = this.obra ? 'guia' : '2d'; },
    fmtB(v) { return v === undefined ? '-' : v.toFixed(1); },
    roda(e) { this.zoom = Math.min(8, Math.max(0.5, this.zoom * (e.deltaY < 0 ? 1.1 : 0.9))); },
    dn(e) { this.drag = { x: e.clientX - this.pan.x, y: e.clientY - this.pan.y }; e.currentTarget.setPointerCapture(e.pointerId); },
    mv(e) { if (!this.drag) return; this.pan = { x: e.clientX - this.drag.x, y: e.clientY - this.drag.y }; this.draw(); },
    up() { this.drag = null; },
    copiar() {
      const ok = () => { this.copiado = true; setTimeout(() => { this.copiado = false; }, 2000); };
      const fb = () => { const el = this.$refs.txt; if (!el) return; el.focus(); el.select(); try { document.execCommand('copy'); ok(); } catch (e) {} };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(this.lista.texto).then(ok).catch(fb); else fb();
    },
    draw() {
      const cv = this.$refs.cv;
      if (!cv || this.tab !== '2d' || this.obra) return;
      const r = cv.parentElement.getBoundingClientRect();
      if (!r.width) return;
      const dpr = window.devicePixelRatio || 1;
      cv.width = r.width * dpr; cv.height = r.height * dpr;
      const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const CW = r.width, CH = r.height, g = grade(this.amb), m = 45;
      ctx.fillStyle = '#090d16'; ctx.fillRect(0, 0, CW, CH);
      if (!g.tiles.length) {
        ctx.fillStyle = '#94a3b8'; ctx.font = '14px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(g.demais ? 'Peça muito pequena para o desenho' : 'Preencha as medidas do ambiente e do revestimento', CW / 2, CH / 2); return;
      }
      const s = Math.min((CW - 2 * m) / g.W, (CH - 2 * m) / g.L) * this.zoom;
      const X = (CW - g.W * s) / 2 + this.pan.x, Y = (CH - g.L * s) / 2 + this.pan.y;
      ctx.font = '10px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      g.tiles.forEach(t => {
        ctx.fillStyle = t.full ? '#0284c7' : t.thin ? '#dc2626' : '#f59e0b';
        ctx.fillRect(X + t.x * s, Y + t.y * s, t.w * s, t.h * s);
        ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1;
        ctx.strokeRect(X + t.x * s, Y + t.y * s, t.w * s, t.h * s);
        if (this.cotas && !t.full && t.w * s > 30 && t.h * s > 16) {
          ctx.fillStyle = '#fff';
          ctx.fillText(Math.round(t.w * 100) + 'x' + Math.round(t.h * 100), X + (t.x + t.w / 2) * s, Y + (t.y + t.h / 2) * s);
        }
      });
      (this.amb.interferencias || []).forEach(v => {
        const w = Math.min(num(v.largura), g.W) * s, h = Math.min(num(v.altura), g.L) * s, x = X + g.W * 0.1 * s, y = Y + g.L * s - h;
        ctx.fillStyle = 'rgba(239,68,68,.3)'; ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#ef4444'; ctx.setLineDash([4, 4]); ctx.strokeRect(x, y, w, h); ctx.setLineDash([]);
        ctx.fillStyle = '#fca5a5'; ctx.fillText(v.nome || 'Vão', x + w / 2, y + 10);
      });
      ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2.5; ctx.strokeRect(X, Y, g.W * s, g.L * s);
      ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 12px sans-serif';
      ctx.fillText(fm(g.W) + ' m', X + g.W * s / 2, Y - 14);
      ctx.save(); ctx.translate(X - 16, Y + g.L * s / 2); ctx.rotate(-Math.PI / 2); ctx.fillText(fm(g.L) + ' m', 0, 0); ctx.restore();
    }
  }
}).mount('#app');
