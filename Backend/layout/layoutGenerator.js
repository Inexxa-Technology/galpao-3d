import readXlsxFile from 'read-excel-file/node';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const caminhoExcel = path.join(__dirname, 'Prateleiras.xlsx');

// Cache das prateleiras para evitar leituras repetidas do Excel
let cachePrateleiras = null;

function normalizarTexto(texto) {
    return String(texto ?? '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
}

// Normaliza o código do armazém: "valmox " -> "VALMOX"; vazio -> ''
function normalizarArmazem(armazem) {
    return String(armazem ?? '').trim().toUpperCase();
}

// Chave do mapa: armazém + nome + nível inicial. Prateleira sem armazém usa
// armazém '' e vale para todos os armazéns. O nível inicial entra na chave
// porque a mesma prateleira pode ser cadastrada em mais de um trecho.
function chavePrateleira(armazem, nome, inicio = 1) {
    return `${normalizarArmazem(armazem)}-${String(nome ?? '').trim().toUpperCase()}-${inicio}`;
}

// Níveis (altura) de cada coluna do trecho. A lista pode ser menor que o
// número de colunas: o último valor vale para todas as que sobram.
function niveisPorColuna(prateleira) {
    const colunas = Math.max(prateleira.posicoesPorNivel, 1);
    const lista = Array.isArray(prateleira.niveisPorColuna)
        ? prateleira.niveisPorColuna
        : [];

    return Array.from({ length: colunas }, (_, i) => {
        if (Number.isInteger(lista[i]) && lista[i] >= 1) return lista[i];
        const ultimo = lista[lista.length - 1];
        if (Number.isInteger(ultimo) && ultimo >= 1) return ultimo;
        return Math.max(prateleira.qtdNiveis, 1);
    });
}

// Primeiro nível do ERP coberto por um trecho (coluna "Início" do Excel).
function inicioDoTrecho(prateleira) {
    const valor = Number(prateleira?.inicio);
    return Number.isInteger(valor) && valor >= 1 ? valor : 1;
}

// Último nível do ERP coberto por um trecho.
function fimDoTrecho(prateleira) {
    return inicioDoTrecho(prateleira) + Math.max(prateleira.posicoesPorNivel, 1) - 1;
}

// Trecho que atende um nível do ERP. Prefere o do armazém da unidade;
// na falta dele, usa o trecho compartilhado (sem armazém).
function acharTrecho(mapa, armazem, nome, nivel) {
    const alvo = normalizarArmazem(armazem);
    let compartilhado = null;

    for (const prateleira of mapa.values()) {
        if (prateleira.nome !== nome) continue;
        if (nivel < inicioDoTrecho(prateleira)) continue;
        if (nivel > fimDoTrecho(prateleira)) continue;

        const dono = normalizarArmazem(prateleira.armazem);

        if (dono === alvo) return prateleira;
        if (!dono) compartilhado = prateleira;
    }

    return compartilhado;
}


// Lê as prateleiras cadastradas no Excel
export async function carregarPrateleirasDoExcel() {

    if (cachePrateleiras) {
        return cachePrateleiras;
    }

    try {
        console.log('====================================');
        console.log('Lendo arquivo Excel:', caminhoExcel);

        const resultado = await readXlsxFile(caminhoExcel);

        const linhas = resultado[0]?.data ?? resultado;

        console.log('Total de linhas encontradas:', linhas.length);

        const indiceCabecalho = linhas.findIndex(linha =>
            linha.some(coluna =>
                normalizarTexto(coluna) === 'prateleira'
            )
        );

        if (indiceCabecalho === -1) {
            throw new Error('Cabeçalho "Prateleira" não encontrado.');
        }

        const cabecalho = linhas[indiceCabecalho];

        console.log('Cabeçalho encontrado na linha:', indiceCabecalho + 1);

        const colunas = {
            prateleira: cabecalho.findIndex(c =>
                normalizarTexto(c) === 'prateleira'
            ),
            origemX: cabecalho.findIndex(c =>
                normalizarTexto(c) === 'origem x'
            ),
            origemY: cabecalho.findIndex(c =>
                normalizarTexto(c) === 'origem y'
            ),
            origemZ: cabecalho.findIndex(c =>
                normalizarTexto(c) === 'origem z'
            ),
            qtdNiveis: cabecalho.findIndex(c =>
                normalizarTexto(c) === 'qtd. niveis'
            ),
            posicoesPorNivel: cabecalho.findIndex(c =>
                normalizarTexto(c) === 'posicoes por nivel'
            ),
            orientacao: cabecalho.findIndex(c =>
                normalizarTexto(c) === 'orientacao'
            ),
            // Opcional: largura total da prateleira, em metros
            largura: cabecalho.findIndex(c =>
                normalizarTexto(c).startsWith('largura')
            ),
            // Opcional: armazém dono da prateleira (vazio = todos)
            armazem: cabecalho.findIndex(c =>
                normalizarTexto(c) === 'armazem'
            ),
            // Opcional: primeiro nível do ERP que esta linha cobre.
            // Permite partir uma prateleira em dois trechos. Vazio = 1.
            inicio: cabecalho.findIndex(c =>
                normalizarTexto(c).startsWith('inicio') ||
                normalizarTexto(c) === 'nivel inicial'
            ),
            // Opcional: altura de cada coluna, separada por vírgula.
            // "9,8" = a primeira coluna tem 9 níveis e as demais 8.
            niveisPorColuna: cabecalho.findIndex(c =>
                normalizarTexto(c).startsWith('niveis por coluna')
            )
        };

        for (const [nome, indice] of Object.entries(colunas)) {
            const opcional = [
                'orientacao', 'largura', 'armazem', 'inicio', 'niveisPorColuna'
            ].includes(nome);

            if (!opcional && indice === -1) {
                throw new Error(`Coluna não encontrada: ${nome}`);
            }
        }

        const mapa = new Map();

        for (const [indice, linha] of linhas
            .slice(indiceCabecalho + 1)
            .entries()) {

            const nome = linha[colunas.prateleira];

            if (!nome) continue;

            const orientacaoTexto = normalizarTexto(
                colunas.orientacao === -1
                    ? 'horizontal'
                    : linha[colunas.orientacao] || 'horizontal'
            );

            let orientacao;

            if (['horizontal', 'x', '0', '0°'].includes(orientacaoTexto)) {
                orientacao = 'horizontal';
            } else if (['vertical', 'z', '90', '90°'].includes(orientacaoTexto)) {
                orientacao = 'vertical';
            } else {
                throw new Error(
                    `Orientação inválida na linha ${indice + indiceCabecalho + 2}: ${orientacaoTexto}`
                );
            }

            // Largura opcional: se vier no Excel (número > 0) é usada;
            // senão fica null e o 3D usa a largura padrão do sistema.
            let largura = null;
            const larguraBruta = colunas.largura === -1
                ? null
                : linha[colunas.largura];

            if (
                larguraBruta !== null &&
                larguraBruta !== undefined &&
                String(larguraBruta).trim() !== ''
            ) {
                const valor = Number(
                    String(larguraBruta).trim().replace(',', '.')
                );

                if (Number.isFinite(valor) && valor > 0) {
                    largura = valor;
                } else {
                    console.warn(
                        `Largura inválida na prateleira ${String(nome).trim().toUpperCase()} (${larguraBruta}); usando a largura padrão do sistema.`
                    );
                }
            }

            // Armazém opcional: vazio = prateleira aparece em todos os armazéns
            const armazem = colunas.armazem === -1
                ? ''
                : normalizarArmazem(linha[colunas.armazem]);

            // Início opcional: nível do ERP em que este trecho começa.
            // Uma prateleira partida em dois usa, por exemplo, 1 e 8.
            let inicio = 1;
            const inicioBruto = colunas.inicio === -1
                ? null
                : linha[colunas.inicio];

            if (
                inicioBruto !== null &&
                inicioBruto !== undefined &&
                String(inicioBruto).trim() !== ''
            ) {
                const valor = Number(String(inicioBruto).trim());

                if (Number.isInteger(valor) && valor >= 1) {
                    inicio = valor;
                } else {
                    console.warn(
                        `Início inválido na prateleira ${String(nome).trim().toUpperCase()} (${inicioBruto}); usando 1.`
                    );
                }
            }

            // Lista de alturas: "9,8" ou "7,6,6,6,7,6". Vazia = altura única.
            let listaNiveis = null;
            const niveisBruto = colunas.niveisPorColuna === -1
                ? null
                : linha[colunas.niveisPorColuna];

            if (
                niveisBruto !== null &&
                niveisBruto !== undefined &&
                String(niveisBruto).trim() !== ''
            ) {
                const valores = String(niveisBruto)
                    .split(/[;,/]/)
                    .map(parte => Number(parte.trim()))
                    .filter(valor => Number.isInteger(valor) && valor >= 1);

                if (valores.length) {
                    listaNiveis = valores;
                } else {
                    console.warn(
                        `Níveis por coluna inválidos na prateleira ${String(nome).trim().toUpperCase()} (${niveisBruto}); usando a altura única.`
                    );
                }
            }

            const prateleira = {
                nome: String(nome).trim().toUpperCase(),
                armazem: armazem || null,
                inicio,
                niveisPorColuna: listaNiveis,
                origemX: Number(linha[colunas.origemX]),
                origemY: Number(linha[colunas.origemY]),
                origemZ: Number(linha[colunas.origemZ]),
                qtdNiveis: Number(linha[colunas.qtdNiveis]),
                posicoesPorNivel: Number(linha[colunas.posicoesPorNivel]),
                orientacao,
                largura
            };

            if (
                !Number.isFinite(prateleira.origemX) ||
                !Number.isFinite(prateleira.origemY) ||
                !Number.isFinite(prateleira.origemZ) ||
                !Number.isInteger(prateleira.qtdNiveis) ||
                !Number.isInteger(prateleira.posicoesPorNivel) ||
                prateleira.qtdNiveis < 1 ||
                prateleira.posicoesPorNivel < 1
            ) {
                throw new Error(
                    `Dados inválidos na prateleira ${prateleira.nome}.`
                );
            }

            // A mesma prateleira pode ter vários trechos, desde que as faixas
            // de níveis não se cruzem. Senão o endereço do ERP ficaria ambíguo.
            const fim = fimDoTrecho(prateleira);

            for (const outra of mapa.values()) {
                if (outra.nome !== prateleira.nome) continue;
                if (normalizarArmazem(outra.armazem) !== armazem) continue;

                if (inicio <= fimDoTrecho(outra) && inicioDoTrecho(outra) <= fim) {
                    throw new Error(
                        `Trechos sobrepostos da prateleira ${prateleira.nome}` +
                        (armazem ? ` (armazém ${armazem})` : ' (sem armazém)') +
                        `: níveis ${inicioDoTrecho(outra)}-${fimDoTrecho(outra)} e ${inicio}-${fim}.`
                    );
                }
            }

            const chave = chavePrateleira(armazem, prateleira.nome, inicio);

            mapa.set(chave, prateleira);
        }

        console.log('Total de prateleiras carregadas:', mapa.size);
        console.table(Array.from(mapa.values()));
        console.log('====================================');

        cachePrateleiras = mapa;

        return mapa;

    } catch (error) {
        console.error('Erro ao carregar prateleiras:', error);
        throw error;
    }
}

// Prateleiras que valem para um armazém: as dele + as sem armazém.
// Se existir uma "A" do armazém e uma "A" sem armazém, fica a do armazém.
// Sem armazém informado, devolve todas.
export async function obterPrateleirasDoArmazem(armazem) {
    const mapa = await carregarPrateleirasDoExcel();
    const todas = Array.from(mapa.values());
    const alvo = normalizarArmazem(armazem);

    if (!alvo) return todas;

    const porNome = new Map();

    for (const prateleira of todas) {
        const dono = normalizarArmazem(prateleira.armazem);

        // Prateleira de outro armazém: pula
        if (dono && dono !== alvo) continue;

        // Cada trecho é tratado separadamente: a chave inclui o nível inicial.
        const chave = `${prateleira.nome}-${inicioDoTrecho(prateleira)}`;
        const jaTem = porNome.get(chave);

        // A do próprio armazém tem prioridade sobre a compartilhada
        if (!jaTem || (dono && !jaTem.armazem)) {
            porNome.set(chave, prateleira);
        }
    }

    return Array.from(porNome.values());
}

// Interpreta endereços antigos: A-L1-P01
export function interpretarEndereco(endereco) {

    if (!endereco) return null;

    const padrao = /^([A-Z]+)-L(\d+)-P(\d+)$/i;
    const resultado = String(endereco).trim().match(padrao);

    if (!resultado) {
        return null;
    }

    return {
        rack: resultado[1].toUpperCase(),
        nivel: Number(resultado[2]),
        posicao: Number(resultado[3])
    };
}

// Calcula as coordenadas físicas utilizando os campos do ERP
export async function gerarPosicao(prateleira, nivel, posicao, armazem) {

    const nomePrateleira = String(prateleira ?? '')
        .trim()
        .toUpperCase();

    const numeroNivelTexto = String(nivel ?? '').match(/\d+/)?.[0];
    const numeroPosicaoTexto = String(posicao ?? '').match(/\d+/)?.[0];

    const numeroNivel = numeroNivelTexto
        ? Number(numeroNivelTexto)
        : NaN;

    const numeroPosicao = numeroPosicaoTexto
        ? Number(numeroPosicaoTexto)
        : NaN;

    // Ignora unidades ainda não posicionadas
    if (
        !nomePrateleira ||
        nomePrateleira === '0' ||
        !Number.isInteger(numeroNivel) ||
        !Number.isInteger(numeroPosicao) ||
        numeroNivel < 1 ||
        numeroPosicao < 1
    ) {
        return null;
    }

    const prateleiras = await carregarPrateleirasDoExcel();

    // Procura o trecho que cobre este nível, preferindo o do armazém da
    // unidade; na falta dele, o trecho compartilhado (sem armazém).
    const prateleiraInfo = acharTrecho(
        prateleiras,
        armazem,
        nomePrateleira,
        numeroNivel
    );

    if (!prateleiraInfo) {
        console.log('Nenhum trecho cobre este endereço:', {
            prateleira: nomePrateleira,
            nivel: numeroNivel,
            armazem: normalizarArmazem(armazem) || '(vazio)'
        });
        return null;
    }

    // No endereço do ERP o nível anda ao longo da prateleira e a posição é a
    // altura, então a posição é conferida contra a altura daquela coluna.
    const alturaDaColuna = niveisPorColuna(prateleiraInfo)[
        numeroNivel - inicioDoTrecho(prateleiraInfo)
    ];

    if (numeroPosicao > alturaDaColuna) {
        console.log('Posição fora da capacidade:', {
            prateleira: nomePrateleira,
            posicao: numeroPosicao
        });
        return null;
    }

    const larguraVaga = 0.5;
    const alturaNivel = 0.6;

    let x = prateleiraInfo.origemX;
    let z = prateleiraInfo.origemZ;

    if (prateleiraInfo.orientacao === 'horizontal') {
        x += (numeroPosicao - 1) * larguraVaga;
    } else {
        z += (numeroPosicao - 1) * larguraVaga;
    }

    const y =
        prateleiraInfo.origemY +
        ((numeroNivel - 1) * alturaNivel);

    const coordenadas = { x, y, z };

    console.log('POSIÇÃO CALCULADA:', {
        prateleira: nomePrateleira,
        nivel: numeroNivel,
        posicao: numeroPosicao,
        coordenadas
    });

    return coordenadas;
}