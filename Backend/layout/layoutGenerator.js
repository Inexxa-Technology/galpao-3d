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

// Chave do mapa: armazém + nome. Prateleira sem armazém usa armazém ''
// e vale para todos os armazéns.
function chavePrateleira(armazem, nome) {
    return `${normalizarArmazem(armazem)}-${String(nome ?? '').trim().toUpperCase()}`;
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
            )
        };

        for (const [nome, indice] of Object.entries(colunas)) {
            const opcional = ['orientacao', 'largura', 'armazem'].includes(nome);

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

            const prateleira = {
                nome: String(nome).trim().toUpperCase(),
                armazem: armazem || null,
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

            const chave = chavePrateleira(armazem, prateleira.nome);

            if (mapa.has(chave)) {
                throw new Error(
                    `Prateleira duplicada no Excel: ${prateleira.nome}` +
                    (armazem ? ` (armazém ${armazem})` : ' (sem armazém)')
                );
            }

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

        const jaTem = porNome.get(prateleira.nome);

        // A do próprio armazém tem prioridade sobre a compartilhada
        if (!jaTem || (dono && !jaTem.armazem)) {
            porNome.set(prateleira.nome, prateleira);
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

    // Primeiro procura a prateleira do armazém da unidade;
    // se não houver, usa a prateleira sem armazém (compartilhada).
    const prateleiraInfo =
        prateleiras.get(chavePrateleira(armazem, nomePrateleira)) ??
        prateleiras.get(chavePrateleira('', nomePrateleira));

    if (!prateleiraInfo) {
        console.log('Prateleira não encontrada no Excel:', {
            prateleira: nomePrateleira,
            armazem: normalizarArmazem(armazem) || '(vazio)'
        });
        return null;
    }

    if (numeroNivel > prateleiraInfo.qtdNiveis) {
        console.log('Nível fora da capacidade:', {
            prateleira: nomePrateleira,
            nivel: numeroNivel
        });
        return null;
    }

    if (numeroPosicao > prateleiraInfo.posicoesPorNivel) {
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