
import { buscarUnidadesGestao } from '../extractors/unidadeGestao.js';

import {
    atualizarUnidades,
    obterUnidades
} from '../store/sceneStore.js';

const INTERVALO = 30 * 1000;

const esperar = (tempo) =>
    new Promise(resolve => setTimeout(resolve, tempo));

export async function iniciarExtrator() {
    console.log('Extrator iniciado!');

    while (true) {
        try {
            console.log('Consultando estoque...');

            const unidades = await buscarUnidadesGestao();

            // Aguarda o cálculo das coordenadas
            const alteracoes = await atualizarUnidades(unidades);

            console.log('Resultado da atualização:', alteracoes);
            console.log('Total de registros:', unidades.length);

            console.log(
                'Primeira unidade normalizada:',
                unidades[0]
            );

            console.log(
                'Primeira unidade no Scene Store:',
                (await obterUnidades())[0]
            );

            console.log(
                'Consulta concluída:',
                new Date().toLocaleString()
            );

        } catch (error) {
            console.error('Erro no extrator:', error.message);
        }

        await esperar(INTERVALO);
    }
}