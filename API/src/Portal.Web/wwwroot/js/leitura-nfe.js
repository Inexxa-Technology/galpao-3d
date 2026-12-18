// Leitura de NF-e na tela de novo registro de portaria.
// O leitor USB funciona como teclado: digita a chave e envia Enter.
// Sem validação nem feedback em tempo real — as chaves só são conferidas (existência,
// liberação do Fiscal e duplicata) quando o registro é salvo no LN.
// "Escolher entre as notas do sistema" lista as notas liberadas (paginadas) e adiciona a chave.
(() => {
  const form = document.getElementById('form-registro');
  const leitura = document.getElementById('leitura');
  const tbody = document.getElementById('notas');
  const hidden = document.getElementById('notas-hidden');
  const btn = document.getElementById('btn-registrar');

  /** @type {{chave: string}[]} */
  const notas = JSON.parse(form.dataset.notas || '[]');
  /** Chaves que o LN recusou no último envio (destacadas em vermelho até serem removidas). */
  const problemas = new Set(JSON.parse(form.dataset.problemas || '[]'));

  // ---- lista ----
  const blocos = c => c.replace(/(.{4})(?=.)/g, '$1 ');
  const cnpj = c => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');

  function render() {
    tbody.replaceChildren(...notas.map((n, i) => {
      const tr = document.createElement('tr');
      if (problemas.has(n.chave)) tr.className = 'table-danger';
      // Só mostra emitente/número/série quando a chave bate com o formato usual da NF-e (44 dígitos).
      const padrao = /^\d{44}$/.test(n.chave);
      const celulas = [
        String(i + 1),
        blocos(n.chave),
        padrao ? cnpj(n.chave.slice(6, 20)) : '',
        padrao ? `${Number(n.chave.slice(25, 34))} / ${Number(n.chave.slice(22, 25))}` : '',
      ];
      celulas.forEach((t, j) => {
        const td = document.createElement('td');
        td.textContent = t;
        if (j === 1) td.className = 'font-monospace small';
        tr.appendChild(td);
      });
      const td = document.createElement('td');
      td.className = 'text-end';
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'btn btn-outline-danger btn-sm';
      rm.textContent = 'Remover';
      rm.addEventListener('click', () => { notas.splice(i, 1); render(); marcarAdicionadas(); leitura.focus(); });
      td.appendChild(rm);
      tr.appendChild(td);
      return tr;
    }));

    hidden.replaceChildren(...notas.map((n, i) => campo(`Notas[${i}].Chave`, n.chave)));
    btn.textContent = notas.length ? `Registrar (${notas.length} NF-e)` : 'Registrar';
  }

  function campo(name, value) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    return input;
  }

  // ---- eventos ----
  function adicionarDigitada() {
    const chave = leitura.value.trim();
    leitura.value = '';
    if (!chave) return;

    notas.push({ chave });
    render();
  }

  leitura.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    adicionarDigitada();
    marcarAdicionadas();
  });

  document.getElementById('btn-adicionar-chave')?.addEventListener('click', () => {
    adicionarDigitada();
    marcarAdicionadas();
    leitura.focus();
  });

  // ---- notas do sistema (lista paginada, uma por vez) ----
  const btnSistema = document.getElementById('btn-notas-sistema');
  const painel = document.getElementById('painel-notas');
  const areaSistema = document.getElementById('notas-sistema');

  async function carregarSistema(pagina) {
    areaSistema.innerHTML = '<div class="text-muted small">Carregando...</div>';
    try {
      const r = await fetch(`${btnSistema.dataset.url}?pagina=${pagina}`, { headers: { 'X-Requested-With': 'fetch' } });
      if (r.redirected || !r.ok) {
        areaSistema.innerHTML = '<div class="alert alert-warning mb-0">Não foi possível carregar as notas. Tente de novo.</div>';
        return;
      }
      areaSistema.innerHTML = await r.text();
      marcarAdicionadas();
    } catch {
      areaSistema.innerHTML = '<div class="alert alert-warning mb-0">Sem comunicação. Tente de novo.</div>';
    }
  }

  function marcarAdicionadas() {
    areaSistema.querySelectorAll('.btn-adicionar').forEach(b => {
      const ja = notas.some(n => n.chave === b.dataset.chave);
      b.disabled = ja;
      b.textContent = ja ? 'Adicionada' : 'Adicionar';
    });
  }

  btnSistema.addEventListener('click', () => {
    const abrir = painel.classList.contains('d-none');
    painel.classList.toggle('d-none', !abrir);
    btnSistema.textContent = abrir ? 'Fechar a lista de notas do sistema' : 'Escolher entre as notas do sistema';
    if (abrir) carregarSistema(1);
  });

  areaSistema.addEventListener('click', e => {
    const add = e.target.closest('.btn-adicionar');
    if (add) {
      if (!notas.some(n => n.chave === add.dataset.chave)) notas.push({ chave: add.dataset.chave });
      render();
      marcarAdicionadas();
      return;
    }
    const pag = e.target.closest('.btn-pagina');
    if (pag && !pag.disabled) carregarSistema(Number(pag.dataset.pagina));
  });

  // Enter nos campos de texto avança em vez de enviar o formulário.
  form.querySelectorAll('[data-proximo]').forEach(el => {
    el.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      document.getElementById(el.dataset.proximo)?.focus();
    });
  });

  form.addEventListener('submit', () => {
    btn.disabled = true; // evita envio duplo
  });

  render();
  (document.getElementById('Motorista').value ? leitura : document.getElementById('Motorista')).focus();
})();
