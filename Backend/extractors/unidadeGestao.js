
import { getConnection } from '../database/connection.js';
import { normalizarUnidade } from '../normalizers/normalizarUnidade.js';

export async function buscarUnidadesGestao() {
    const pool = await getConnection();

    const resultado = await pool.request().query(`
        SELECT *
        FROM [dbo].[VW_UNIDADE_GESTÃO]
    `);

    const registro = resultado.recordset.find(
        (r) => r['Und de Gestão'] === 'W000008104'
    );

    console.log('CHAVES DO SQL:', Object.keys(registro ?? {}));

    console.log('REGISTRO COMPLETO:', JSON.stringify(registro, null, 2));

    console.log('CDF_PSCA:', registro?.['cdf_psca']);

    const unidadeNormalizada = registro
        ? normalizarUnidade(registro)
        : null;

    console.log('UNIDADE NORMALIZADA:', unidadeNormalizada);

    return resultado.recordset.map(normalizarUnidade);
}
