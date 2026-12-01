import { gerarPosicao } from '../layout/layoutGenerator.js';

let unidades = new Map();
/// faz com que as unidades sejam redefinidas com base ana função atualizarUnidades 

const chaveArmazem = (unidade) =>
    String(unidade.armazem ?? '').trim() || 'Não informado';
// retira os caracters  e espaços em branco 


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

export function obterUnidades(armazem) {
    const todas = Array.from(unidades.values());

    if (!armazem) return todas;

    const alvo = String(armazem).trim().toUpperCase();

    return todas.filter(
        (unidade) => chaveArmazem(unidade).toUpperCase() === alvo
    );
}

/// filtra e limpa o armazém de cada unidade e compara com o

export function obterArmazens() {
    const contagem = new Map();

    // Agrupa ignorando maiúsculas/minúsculas, igual ao filtro de obterUnidades
    for (const unidade of unidades.values()) {
        const codigo = chaveArmazem(unidade);
        const chave = codigo.toUpperCase();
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