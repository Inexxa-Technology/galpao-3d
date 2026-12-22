import { gerarPosicao, carregarPrateleirasDoExcel } from '../layout/layoutGenerator.js';

let unidades = new Map();
/// faz com que as unidades sejam redefinidas com base ana função atualizarUnidades 

const chaveArmazem = (unidade) =>
    String(unidade.armazem ?? '').trim() || 'Não informado';
// retira os caracters  e espaços em branco 


// Armazéns que têm pelo menos uma prateleira cadastrada na planilha.
// Só eles aparecem no galpão: botões, indicadores e gráficos.
// Se nenhuma prateleira tiver armazém preenchido, devolve um conjunto
// vazio e nada é filtrado (evita a tela ficar em branco por engano).
async function armazensCadastrados() {
    const mapa = await carregarPrateleirasDoExcel();
    const codigos = new Set();

    for (const prateleira of mapa.values()) {
        const codigo = String(prateleira.armazem ?? '').trim().toUpperCase();

        if (codigo) codigos.add(codigo);
    }

    return codigos;
}


export async function atualizarUnidades(novasUnidades) {
    const novoMapa = new Map();
  
    // contadores para rastrear alterações
    let adicionadas = 0;
    let modificadas = 0;
    let removidas = 0;

    for (const unidade of novasUnidades) {
        const id = unidade.unidadeGestao;

        if (!id) {
            console.warn('Unidade sem identificador:', unidade);
            continue;
        }

        // Calcula as coordenadas usando os campos do ERP
        // (o armazém escolhe a prateleira certa quando dois armazéns têm o mesmo nome)
        const coordenadas = await gerarPosicao(
            unidade.prateleira,
            unidade.nivel,
            unidade.posicao,
            unidade.armazem
        );

        const unidadeComPosicao = {
            ...unidade,
            coordenadas
        };

        const unidadeAnterior = unidades.get(id);
/// vefifica se a unidade é nova ou foi modificada
        if (!unidadeAnterior) {
            adicionadas++;
        } else if (
            JSON.stringify(unidadeAnterior) !==
            JSON.stringify(unidadeComPosicao)
        ) {
            modificadas++;
        }

        novoMapa.set(id, unidadeComPosicao);
    }

    // Identifica unidades removidas
    for (const id of unidades.keys()) {
        if (!novoMapa.has(id)) {
            removidas++;
        }
    }

    unidades = novoMapa;

    return {
        total: unidades.size,
        adicionadas,
        modificadas,
        removidas
    };
}


export function obterUnidadePorId(id) {
    return unidades.get(id);
}

export async function obterUnidades(armazem) {
    const todas = Array.from(unidades.values());
    const permitidos = await armazensCadastrados();

    // Sem armazém escolhido: devolve só os que têm prateleira cadastrada.
    if (!armazem) {
        if (permitidos.size === 0) return todas;

        return todas.filter(
            (unidade) => permitidos.has(chaveArmazem(unidade).toUpperCase())
        );
    }

    const alvo = String(armazem).trim().toUpperCase();

    // Armazém sem prateleira cadastrada não é exibido, nem pela URL.
    if (permitidos.size > 0 && !permitidos.has(alvo)) return [];

    return todas.filter(
        (unidade) => chaveArmazem(unidade).toUpperCase() === alvo
    );
}

/// filtra e limpa o armazém de cada unidade e compara com o

export async function obterArmazens() {
    const contagem = new Map();
    const permitidos = await armazensCadastrados();

    // Agrupa ignorando maiúsculas/minúsculas, igual ao filtro de obterUnidades
    for (const unidade of unidades.values()) {
        const codigo = chaveArmazem(unidade);
        const chave = codigo.toUpperCase();

        // Fora da planilha, fora da tela.
        if (permitidos.size > 0 && !permitidos.has(chave)) continue;

        const atual = contagem.get(chave);

        if (atual) {
            atual.total += 1;
        } else {
            contagem.set(chave, { codigo, total: 1 });
        }
    }

     return Array.from(contagem.values())
        .sort((a, b) =>
            b.total - a.total || a.codigo.localeCompare(b.codigo, 'pt-BR')
        );
}