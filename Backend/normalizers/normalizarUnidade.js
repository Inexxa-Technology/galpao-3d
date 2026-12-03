export function normalizarUnidade(registro) {
    return {
        unidadeGestao: registro['Und de Gestão'],
        unidadeGestaoPai: registro['Und Gestão Pai'],
        localizacao: registro.loca,
        item: registro.item,
        quantidade: registro.qhnd,
        unidade: registro.unit,
        armazem: registro.cwar,
        lote: registro.clot,

        prateleira: registro.cdf_prat,
        nivel: registro.cdf_nivl,
        posicao: registro.cdf_psca,

        // Grupo de item (citg) vindo da view, usado para colorir as caixas por grupo
        grupoItem: registro.citg,
        sfst: registro.sfst

    };
}