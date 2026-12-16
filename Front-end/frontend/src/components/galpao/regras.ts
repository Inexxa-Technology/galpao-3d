// Regras de endereçamento e busca. Mesma lógica da versão anterior.
import type { Unidade } from '../../services/unidadesService';

export interface PrateleiraConfig {
  nome: string;
  origemX: number;
  origemY: number;
  origemZ: number;
  qtdNiveis: number;
  posicoesPorNivel: number;
  orientacao: 'horizontal' | 'vertical';
  // Largura total (m), da coluna "Largura" do Excel. Ausente: largura padrão.
  largura?: number | null;
  // Armazém dono da prateleira. Ausente: aparece em todos os armazéns.
  armazem?: string | null;
}

export type UnidadeERP = Omit<Unidade, 'posicao'> & {
  prateleira?: string | number | null;
  nivel?: string | number | null;
  posicao?: string | number | null;
};

// Por qual campo a busca filtra: código do item ou grupo (citg).
export type ModoBusca = 'item' | 'grupo';

// Dados mostrados no painel lateral quando uma caixa é clicada.
export type CaixaDetalhe = {
  endereco: string;
  partes: string[];
  itens: string[];
  locais: string[];
  grupos: string[];
  quantidade: number;
  semPosicao: boolean;
  itensEmAlerta: string[];
};

export const LARGURA_VAGA = 2;
export const ALTURA_NIVEL = 0.95;
export const PROFUNDIDADE_PRATELEIRA = 1.25;
export const LARGURA_CAIXA = 1.5;
export const ALTURA_CAIXA = 0.7;
export const PROFUNDIDADE_CAIXA = 0.8;
export const ESPESSURA_PRATELEIRA = 0.075;
export const FOLGA_CAIXA = 0.005;

export function normalizarBusca(valor: unknown) {
  return String(valor ?? '')
    .toLocaleLowerCase()
    .replace(/[\s\-_./]/g, '');
}

export function interpretarPosicaoERP(unidade: UnidadeERP) {
  const nomePrateleira = String(unidade.prateleira ?? '').trim().toUpperCase();
  const nivelTexto = String(unidade.nivel ?? '').match(/\d+/)?.[0];
  const posicaoTexto = String(unidade.posicao ?? '').match(/\d+/)?.[0];
  const nivel = nivelTexto ? Number(nivelTexto) : NaN;
  const posicao = posicaoTexto ? Number(posicaoTexto) : NaN;

  if (
    !nomePrateleira ||
    nomePrateleira === '0' ||
    !Number.isInteger(nivel) ||
    !Number.isInteger(posicao) ||
    nivel < 1 ||
    posicao < 1
  ) {
    return null;
  }
  return { nomePrateleira, nivel, posicao };
}

// No endereço do ERP, o nível define a coluna e a posição define a linha.
export function enderecoCabeNaPrateleira(
  config: PrateleiraConfig,
  nivel: number,
  posicao: number,
) {
  return (
    nivel >= 1 &&
    posicao >= 1 &&
    nivel <= config.posicoesPorNivel &&
    posicao <= config.qtdNiveis
  );
}

export function acharPrateleira(prateleiras: PrateleiraConfig[], nome: string) {
  return prateleiras.find((p) => p.nome.trim().toUpperCase() === nome);
}

// Endereço válido + prateleira cadastrada onde ele cabe; senão, null.
export function localizarUnidade(
  unidade: UnidadeERP,
  prateleiras: PrateleiraConfig[],
) {
  const endereco = interpretarPosicaoERP(unidade);
  if (!endereco) return null;
  const prateleira = acharPrateleira(prateleiras, endereco.nomePrateleira);
  if (!prateleira) return null;
  if (!enderecoCabeNaPrateleira(prateleira, endereco.nivel, endereco.posicao)) {
    return null;
  }
  return { ...endereco, prateleira };
}

export function obterLarguraVaga(config: PrateleiraConfig) {
  const larguraExcel = Number(config.largura);
  if (config.largura != null && Number.isFinite(larguraExcel) && larguraExcel > 0) {
    return larguraExcel / Math.max(config.posicoesPorNivel, 1);
  }
  return LARGURA_VAGA;
}

export function comprimentoPrateleira(config: PrateleiraConfig) {
  return Math.max(config.posicoesPorNivel, 1) * obterLarguraVaga(config);
}

export function calcularCoordenadasCaixa(
  config: PrateleiraConfig,
  nivel: number,
  posicao: number,
) {
  if (!enderecoCabeNaPrateleira(config, nivel, posicao)) return null;

  const deslocamento = (nivel - 1) * obterLarguraVaga(config);
  const vertical = config.orientacao === 'vertical';

  return {
    x: vertical ? config.origemX : config.origemX + deslocamento,
    y:
      config.origemY +
      (posicao - 1) * ALTURA_NIVEL +
      ESPESSURA_PRATELEIRA / 2 +
      FOLGA_CAIXA +
      ALTURA_CAIXA / 2,
    z: vertical ? config.origemZ + deslocamento : config.origemZ,
    rotacaoY: vertical ? -Math.PI / 2 : 0,
  };
}
