'use client';

import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Html } from '@react-three/drei';
import {
  CanvasTexture,
  PerspectiveCamera,
  Shape,
  Vector3,
  type Group,
  type MeshStandardMaterial,
} from 'three';
import type { Unidade } from '../services/unidadesService';
import { apiFetch } from '../services/api';
import estilos from './estilosGalpao';

interface PrateleiraConfig {
  nome: string;
  origemX: number;
  origemY: number;
  origemZ: number;
  qtdNiveis: number;
  posicoesPorNivel: number;
  orientacao: 'horizontal' | 'vertical';
  // Largura total da prateleira (m), vinda da coluna "Largura" do Excel.
  // Ausente/null: usa a largura padrão do sistema (LARGURA_VAGA × posições).
  largura?: number | null;
  // Armazém dono da prateleira (coluna "Armazém" do Excel).
  // Ausente/null: a prateleira aparece em todos os armazéns.
  armazem?: string | null;
  // Altura de cada coluna, da coluna "Níveis por coluna" do Excel. A lista
  // pode ser menor que o número de colunas: o último valor vale para o resto.
  // Ausente/null: todas as colunas usam "Qtd. Níveis".
  niveisPorColuna?: number[] | null;
  // Primeiro nível do ERP coberto por esta linha (coluna "Início" do Excel).
  // É o que permite cadastrar a mesma prateleira em dois trechos separados
  // do galpão, cada um com a sua origem. Ausente/null: começa no nível 1.
  inicio?: number | null;
}

interface Galpao3DProps {
  unidades: Unidade[];
  // Armazéns disponíveis (botões de navegação) e o selecionado no momento.
  armazens?: { codigo: string; total: number }[];
  armazemAtual?: string | null;
  onSelecionarArmazem?: (codigo: string) => void;
  // Conteúdo do centro do cabeçalho (alternador 3D / Analítico).
  navegacao?: ReactNode;
}

type UnidadeERP = Omit<Unidade, 'posicao'> & {
  prateleira?: string | number | null;
  nivel?: string | number | null;
  posicao?: string | number | null;
};

// Por qual campo a busca do cabeçalho filtra: código do item ou grupo (citg).
type ModoBusca = 'item' | 'grupo';

// Barras da prateleira em cinza; tampos, onde ficam as caixas, em azul.
const CINZA_BARRA = '#b4bcc9';
const AZUL_PRATELEIRA = '#16357a';
const FUNDO = '#eef1ee';

const LARGURA_VAGA = 2.000;
const ALTURA_NIVEL = 0.950;
const PROFUNDIDADE_PRATELEIRA = 1.250;

const LARGURA_CAIXA = 1.5;
const ALTURA_CAIXA = 0.70;
const PROFUNDIDADE_CAIXA = 0.80;
const ESPESSURA_PRATELEIRA = 0.075;
const FOLGA_CAIXA = 0.005;

// Opacidade das prateleiras "apagadas" (sem o item buscado) durante a pesquisa.
const OPACIDADE_APAGADA = 0.1;

/* =====================================================
   CORES POR GRUPO DE ITEM (citg)
   Cada grupo de item ganha uma cor fixa, para bater o olho
   e ver onde cada grupo está no galpão.
===================================================== */

// Cor padrão da caixa quando o grupo de item (citg) não está informado.
const COR_CAIXA_PADRAO = '#C9A36B';
// Cor usada quando uma mesma posição guarda itens de grupos diferentes.
const COR_GRUPO_MISTO = '#9aa0a6';
// Cor de alerta (terracota) para caixas de itens abaixo do estoque mínimo.
const COR_ALERTA = '#c8401f';

// Paleta dos grupos: 36 tons pastel escolhidos para ficarem o mais diferentes possível
// entre si. Vermelho e laranja fortes ficam só para a busca e o alerta.
const PALETA_GRUPOS = [
  '#e8a9b4', '#9ad0cd', '#edce79', '#cd954f',
  '#7cb270', '#b0a5f2', '#acf6bb', '#30b6bc',
  '#f1bafe', '#7ef8fe', '#cf86b7', '#6bbaf0',
  '#a9cf83', '#c1d0f9', '#dad0b8', '#bab387',
  '#d18e82', '#5fc8a6', '#f5b076', '#fed2ee',
  '#c3a5c9', '#5cd4e8', '#e4e7a5', '#7cae9c',
  '#8d9fd7', '#b5ebfd', '#a6a751', '#f1a5d7',
  '#b78ed5', '#76e9d4', '#86bbcc', '#f6c2c1',
  '#c6a9a4', '#b6ddbd', '#ccae59', '#97c6f6',
];

// Normaliza o código do grupo (citg) para uma chave estável.
function normalizarGrupo(valor: unknown) {
  return String(valor ?? '').trim().toUpperCase();
}

// Cores já entregues: cada grupo guarda a sua e nenhuma se repete.
const corPorGrupo = new Map<string, string>();

// Dá uma cor a cada código de grupo. O hash do código indica a cor preferida;
// se ela já for de outro grupo, usa a próxima livre. Só há repetição se houver
// mais grupos do que cores na paleta.
function corDoGrupo(codigo: string) {
  const chave = normalizarGrupo(codigo);
  if (!chave) return COR_CAIXA_PADRAO;

  const existente = corPorGrupo.get(chave);
  if (existente) return existente;

  let hash = 0;
  for (let i = 0; i < chave.length; i += 1) {
    hash = (hash * 31 + chave.charCodeAt(i)) >>> 0;
  }

  const emUso = new Set(corPorGrupo.values());
  let cor = PALETA_GRUPOS[hash % PALETA_GRUPOS.length];
  for (let i = 0; i < PALETA_GRUPOS.length; i += 1) {
    const candidata = PALETA_GRUPOS[(hash + i) % PALETA_GRUPOS.length];
    if (!emUso.has(candidata)) {
      cor = candidata;
      break;
    }
  }

  corPorGrupo.set(chave, cor);
  return cor;
}

// Escurece uma cor hex (#rrggbb) por um fator (0..1), para a fita da caixa.
function escurecer(hex: string, fator: number) {
  const limpo = hex.replace('#', '');
  if (limpo.length !== 6) return hex;

  const r = Math.round(parseInt(limpo.slice(0, 2), 16) * (1 - fator));
  const g = Math.round(parseInt(limpo.slice(2, 4), 16) * (1 - fator));
  const b = Math.round(parseInt(limpo.slice(4, 6), 16) * (1 - fator));

  const para2 = (n: number) => n.toString(16).padStart(2, '0');
  return `#${para2(r)}${para2(g)}${para2(b)}`;
}

// Dada a lista de grupos presentes numa posição, resolve a cor da caixa:
// nenhum grupo → cor padrão; um grupo → a cor dele; vários → "misto" (cinza).
function corDaPosicao(grupos: string[]) {
  if (grupos.length === 0) return COR_CAIXA_PADRAO;
  if (grupos.length === 1) return corDoGrupo(grupos[0]);
  return COR_GRUPO_MISTO;
}


function normalizarBusca(valor: unknown) {
  return String(valor ?? '')
    .toLocaleLowerCase()
    .replace(/[\s\-_./]/g, '');
}


function interpretarPosicaoERP(unidade: UnidadeERP) {
  const nomePrateleira = String(unidade.prateleira ?? '')
    .trim()
    .toUpperCase();

  const numeroNivelTexto = String(unidade.nivel ?? '').match(/\d+/)?.[0];
  const numeroPosicaoTexto = String(unidade.posicao ?? '').match(/\d+/)?.[0];

  const nivel = numeroNivelTexto ? Number(numeroNivelTexto) : NaN;
  const posicao = numeroPosicaoTexto ? Number(numeroPosicaoTexto) : NaN;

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



// Primeiro e último nível do ERP cobertos por este trecho da prateleira.
function inicioDaPrateleira(config: PrateleiraConfig) {
  const valor = Number(config.inicio);
  return Number.isInteger(valor) && valor >= 1 ? valor : 1;
}

function fimDaPrateleira(config: PrateleiraConfig) {
  return (
    inicioDaPrateleira(config) + Math.max(config.posicoesPorNivel, 1) - 1
  );
}

// Altura de cada coluna do trecho, já preenchida até o número de colunas.
function niveisPorColunaDe(config: PrateleiraConfig): number[] {
  const colunas = Math.max(config.posicoesPorNivel, 1);
  const lista = Array.isArray(config.niveisPorColuna)
    ? config.niveisPorColuna
    : [];
  const ultimo = lista[lista.length - 1];

  return Array.from({ length: colunas }, (_, i) => {
    if (Number.isInteger(lista[i]) && lista[i] >= 1) return lista[i];
    if (Number.isInteger(ultimo) && ultimo >= 1) return ultimo;
    return Math.max(config.qtdNiveis, 1);
  });
}

// Altura da coluna que atende um nível do ERP.
function alturaDaColuna(config: PrateleiraConfig, nivel: number) {
  return niveisPorColunaDe(config)[nivel - inicioDaPrateleira(config)] ?? 0;
}

// Trechos contíguos de colunas que passam num teste. Serve para desenhar uma
// tábua só por faixa, em vez de uma por coluna.
function faixasDeColunas(colunas: number, cabe: (i: number) => boolean) {
  const faixas: { de: number; ate: number }[] = [];
  let de: number | null = null;

  for (let i = 0; i < colunas; i += 1) {
    if (cabe(i)) {
      if (de === null) de = i;
    } else if (de !== null) {
      faixas.push({ de, ate: i - 1 });
      de = null;
    }
  }
  if (de !== null) faixas.push({ de, ate: colunas - 1 });

  return faixas;
}

// Trechos de colunas que têm exatamente a mesma altura.
function faixasDeMesmaAltura(niveis: number[]) {
  const faixas: { de: number; ate: number }[] = [];
  let de = 0;

  for (let i = 1; i <= niveis.length; i += 1) {
    if (i === niveis.length || niveis[i] !== niveis[de]) {
      faixas.push({ de, ate: i - 1 });
      de = i;
    }
  }

  return faixas;
}

function enderecoCabeNaPrateleira(
  config: PrateleiraConfig,
  nivel: number,
  posicao: number,
) {
  return (
    posicao >= 1 &&
    nivel >= inicioDaPrateleira(config) &&
    nivel <= fimDaPrateleira(config) &&
    posicao <= alturaDaColuna(config, nivel)
  );
}

// Trecho da prateleira que cobre este nível. Uma prateleira partida em dois
// tem duas linhas com o mesmo nome, e é o nível que diz qual delas usar.
function acharPrateleira(
  prateleiras: PrateleiraConfig[],
  nome: string,
  nivel: number,
) {
  return prateleiras.find(
    (p) =>
      p.nome.trim().toUpperCase() === nome &&
      nivel >= inicioDaPrateleira(p) &&
      nivel <= fimDaPrateleira(p),
  );
}


/**
 * Largura de cada vaga da prateleira.
 * Se o Excel informou "Largura" (total, em metros), divide pelas posições;
 * senão usa a largura padrão do sistema (LARGURA_VAGA).
 */
function obterLarguraVaga(config: PrateleiraConfig) {
  const larguraExcel = Number(config.largura);

  if (config.largura != null && Number.isFinite(larguraExcel) && larguraExcel > 0) {
    return larguraExcel / Math.max(config.posicoesPorNivel, 1);
  }

  return LARGURA_VAGA;
}

function calcularCoordenadasCaixa(
  config: PrateleiraConfig,
  nivel: number,
  posicao: number,
) {
  if (!enderecoCabeNaPrateleira(config, nivel, posicao)) {
    return null;
  }

  // A coluna (L) define o deslocamento ao longo da prateleira, contado a
  // partir do primeiro nível deste trecho.
  const deslocamentoColuna =
    (nivel - inicioDaPrateleira(config)) * obterLarguraVaga(config);
  const vertical = config.orientacao === 'vertical';

  const x = vertical
    ? config.origemX
    : config.origemX + deslocamentoColuna;

  const z = vertical
    ? config.origemZ + deslocamentoColuna
    : config.origemZ;

  // A linha (P) define a altura: a linha 1 fica no chão (sobre a base da prateleira).
  const y =
    config.origemY +
    (posicao - 1) * ALTURA_NIVEL +
    ESPESSURA_PRATELEIRA / 2 +
    FOLGA_CAIXA +
    ALTURA_CAIXA / 2;

  return {
    x,
    y,
    z,
    rotacaoY: vertical ? -Math.PI / 2 : 0,
  };
}

/* =====================================================
   PRATELEIRAS
===================================================== */

function Prateleira({
  config,
  destaque = false,
  apagada = false,
  onSelecionarVaga,
}: {
  config: PrateleiraConfig;
  destaque?: boolean;
  // Com uma busca ativa, as prateleiras sem o item ficam translúcidas.
  apagada?: boolean;
  // Clique numa vaga qualquer, mesmo vazia: devolve o endereço do ERP.
  onSelecionarVaga?: (nivel: number, posicao: number) => void;
}) {
  const { nome, origemX, origemY, origemZ, orientacao } = config;

  const larguraVaga = obterLarguraVaga(config);
  const colunas = Math.max(config.posicoesPorNivel, 1);
  // Cada coluna pode ter a sua altura: a "A" começa com 7 níveis e segue com 6.
  const niveis = niveisPorColunaDe(config);
  const maxNiveis = Math.max(...niveis, 1);

  const largura = colunas * larguraVaga;
  const altura = maxNiveis * ALTURA_NIVEL;

  const inicioX = -largura / 2;
  const frenteZ = PROFUNDIDADE_PRATELEIRA / 2;

  // Centro e largura de um trecho de colunas, para desenhar uma peça só.
  const medir = (faixa: { de: number; ate: number }) => {
    const quantas = faixa.ate - faixa.de + 1;
    return {
      centro: inicioX + (faixa.de + quantas / 2) * larguraVaga,
      largura: quantas * larguraVaga,
    };
  };

  const deslocamento = (larguraVaga * (colunas - 1)) / 2;

  const posicaoGrupo: [number, number, number] =
    orientacao === 'vertical'
      ? [origemX, origemY, origemZ + deslocamento]
      : [origemX + deslocamento, origemY, origemZ];

  const rotacaoY =
    orientacao === 'vertical' ? -Math.PI / 2 : 0;

  // Quando apagada (busca ativa e sem o item), a prateleira fica translúcida.
  // `key` (chaveMaterial) força o Three.js a recriar o material com o novo
  // estado de transparência — só mudar a prop nem sempre reflete na tela.
  // `depthWrite` desligado deixa enxergar o que está atrás da prateleira.
  const materialApagar = {
    transparent: apagada,
    opacity: apagada ? OPACIDADE_APAGADA : 1,
    depthWrite: !apagada,
  };
  const chaveMaterial = apagada ? 'apagada' : 'solida';

  // A etiqueta entra logo depois da montagem: criada junto com a cena, a
  // primeira <Html> do drei podia ficar vazia.
  const [montada, setMontada] = useState(false);
  useEffect(() => setMontada(true), []);

  return (
    <group position={posicaoGrupo} rotation={[0, rotacaoY, 0]}>
      {/* Pilares: cada um sobe até a mais alta das colunas vizinhas */}
      {Array.from({ length: colunas + 1 }).map((_, i) => {
        const x = inicioX + i * larguraVaga;
        const alturaPilar =
          Math.max(niveis[i - 1] ?? 0, niveis[i] ?? 0) * ALTURA_NIVEL;

        return [-frenteZ, frenteZ].map((z) => (
          <mesh
            key={`${nome}-pilar-${i}-${z}`}
            position={[x, alturaPilar / 2, z]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[0.075, alturaPilar + 0.12, 0.075]} />
            <meshStandardMaterial
              key={chaveMaterial}
              color={CINZA_BARRA}
              metalness={0.1}
              roughness={0.3}
              {...materialApagar}
            />
          </mesh>
        ));
      })}

      {/* Tábuas e travessas: em cada nível, uma peça por trecho de colunas
          que chega àquela altura. O nível 0 é a base, rente ao chão. */}
      {Array.from({ length: maxNiveis + 1 }).map((_, nivel) => {
        const y = nivel * ALTURA_NIVEL;

        return faixasDeColunas(colunas, (i) => niveis[i] >= nivel).map((faixa) => {
          const { centro, largura: larguraFaixa } = medir(faixa);

          return (
            <group key={`${nome}-nivel-${nivel}-${faixa.de}`}>
              <mesh position={[centro, y, 0]} castShadow receiveShadow>
                <boxGeometry
                  args={[
                    larguraFaixa,
                    ESPESSURA_PRATELEIRA,
                    PROFUNDIDADE_PRATELEIRA,
                  ]}
                />
                <meshStandardMaterial
                  key={chaveMaterial}
                  color={AZUL_PRATELEIRA}
                  metalness={0.1}
                  roughness={0.35}
                  {...materialApagar}
                />
              </mesh>

              {/* A base (nível 0) não tem travessa: ficaria abaixo do piso. */}
              {nivel > 0 &&
                [-frenteZ, frenteZ].map((z) => (
                  <mesh
                    key={`travessa-${z}`}
                    position={[centro, y - 0.12, z]}
                    castShadow
                  >
                    <boxGeometry args={[larguraFaixa, 0.055, 0.055]} />
                    <meshStandardMaterial
                      key={chaveMaterial}
                      color={CINZA_BARRA}
                      metalness={0.1}
                      roughness={0.3}
                      {...materialApagar}
                    />
                  </mesh>
                ))}
            </group>
          );
        });
      })}

      {/* Travessas superiores: uma por trecho de colunas de mesma altura */}
      {faixasDeMesmaAltura(niveis).map((faixa) => {
        const { centro, largura: larguraFaixa } = medir(faixa);
        const y = niveis[faixa.de] * ALTURA_NIVEL + 0.055;

        return [-frenteZ, frenteZ].map((z) => (
          <mesh
            key={`${nome}-topo-${faixa.de}-${z}`}
            position={[centro, y, z]}
            castShadow
          >
            <boxGeometry args={[larguraFaixa + 0.08, 0.07, 0.07]} />
            <meshStandardMaterial
              key={chaveMaterial}
              color={CINZA_BARRA}
              metalness={0.1}
              roughness={0.35}
              {...materialApagar}
            />
          </mesh>
        ));
      })}

      {/* Captador de cliques: um volume invisível que cobre a prateleira
          inteira e descobre a vaga pelo ponto clicado. Fica mais raso que as
          caixas, então uma caixa na frente continua recebendo o clique. */}
      <mesh
        position={[0, altura / 2, 0]}
        onPointerOver={(evento) => {
          evento.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto';
        }}
        onClick={(evento) => {
          evento.stopPropagation();

          const local = evento.object.worldToLocal(evento.point.clone());
          const coluna = Math.floor((local.x + largura / 2) / larguraVaga);
          const linha = Math.floor((local.y + altura / 2) / ALTURA_NIVEL) + 1;

          if (coluna < 0 || coluna >= colunas) return;
          if (linha < 1 || linha > niveis[coluna]) return;

          onSelecionarVaga?.(inicioDaPrateleira(config) + coluna, linha);
        }}
      >
        <boxGeometry
          args={[largura, altura, PROFUNDIDADE_PRATELEIRA * 0.5]}
        />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Plaquinha de identificação: usa o mesmo nome cadastrado no Excel */}
      <mesh position={[0, altura + 0.3, 0]} castShadow>
        <boxGeometry args={[0.05, 0.5, 0.05]} />
        <meshStandardMaterial
          key={chaveMaterial}
          color={CINZA_BARRA}
          metalness={0.1}
          roughness={0.35}
          {...materialApagar}
        />
      </mesh>

      {montada && (
        <Html
          position={[0, altura + 0.85, 0]}
          center
          zIndexRange={[9, 0]}
          style={{
            pointerEvents: 'none',
            // A etiqueta acompanha o "apagar" da prateleira.
            opacity: apagada ? 0.25 : 1,
            transition: 'opacity 200ms ease',
          }}
        >
          <div className={`${estilos.placa} ${destaque ? estilos.placaAtiva : ''}`}>
            {nome}
          </div>
        </Html>
      )}
    </group>
  );
}

/* =====================================================
   CAIXAS REAIS DO ERP
   Um HUID corresponde a um item.
===================================================== */

function CaixasEstoque({
  unidades,
  prateleiras,
  codigoBusca,
  modoBusca,
  itensAbaixoMinimo,
  enderecoSelecionado,
  onSelecionarCaixa,
}: {
  unidades: UnidadeERP[];
  prateleiras: PrateleiraConfig[];
  codigoBusca: string;
  modoBusca: ModoBusca;
  itensAbaixoMinimo: Set<string>;
  enderecoSelecionado: string | null;
  onSelecionarCaixa: (detalhe: CaixaDetalhe) => void;
}) {
  const caixas = useMemo(() => {
    type GrupoCaixa = {
      endereco: string;
      coordenadas: NonNullable<ReturnType<typeof calcularCoordenadasCaixa>>;
      larguraCaixa: number;
      huid: Set<string>;
      itens: Set<string>;
      locais: Set<string>;
      grupos: Set<string>;
    };

    const caixasPorEndereco = new Map<string, GrupoCaixa>();

    unidades.forEach((unidade) => {
      const huid = String(unidade.unidadeGestao ?? '').trim();
      if (!huid) return;

      const enderecoERP = interpretarPosicaoERP(unidade);
      if (!enderecoERP) return;

      // A prateleira do ERP precisa corresponder ao nome cadastrado no Excel,
      // e ao trecho que cobre este nível.
      const configPrateleira = acharPrateleira(
        prateleiras,
        enderecoERP.nomePrateleira,
        enderecoERP.nivel,
      );
      if (!configPrateleira) return;

      const coordenadas = calcularCoordenadasCaixa(
        configPrateleira,
        enderecoERP.nivel,
        enderecoERP.posicao,
      );
      if (!coordenadas) return;

      const endereco = `${enderecoERP.nomePrateleira}-L${enderecoERP.nivel}-P${enderecoERP.posicao}`;

      let grupo = caixasPorEndereco.get(endereco);

      if (!grupo) {
        grupo = {
          endereco,
          coordenadas,
          // Em vagas estreitas a caixa encolhe para não invadir a vizinha.
          larguraCaixa: Math.min(
            LARGURA_CAIXA,
            obterLarguraVaga(configPrateleira) * 0.9,
          ),
          huid: new Set<string>(),
          itens: new Set<string>(),
          locais: new Set<string>(),
          grupos: new Set<string>(),
        };
        caixasPorEndereco.set(endereco, grupo);
      }

      // Conta cada HUID uma única vez dentro da mesma posição.
      grupo.huid.add(huid);

      // Mantém os itens associados apenas para a pesquisa já existente.
      const item = String(unidade.item ?? '').trim();
      if (item) grupo.itens.add(item);

      // Local cadastrado no ERP (loca), para exibir no card.
      const local = String(unidade.localizacao ?? '').trim();
      if (local) grupo.locais.add(local);

      // Grupo de item (citg): define a cor da caixa.
      const codigoGrupo = normalizarGrupo(unidade.grupoItem);
      if (codigoGrupo) grupo.grupos.add(codigoGrupo);
    });

    return Array.from(caixasPorEndereco.values()).map((grupo) => {
      const grupos = Array.from(grupo.grupos);

      return {
        endereco: grupo.endereco,
        coordenadas: grupo.coordenadas,
        larguraCaixa: grupo.larguraCaixa,
        quantidade: grupo.huid.size,
        itens: Array.from(grupo.itens),
        locais: Array.from(grupo.locais),
        grupos,
        corGrupo: corDaPosicao(grupos),
      };
    });
  }, [unidades, prateleiras]);

  return (
    <group>
      {caixas.map((caixa) => {
        const { endereco, coordenadas, larguraCaixa, quantidade, itens, locais, grupos, corGrupo } = caixa;

        const termoBusca = normalizarBusca(codigoBusca);
        // Com busca ativa, só as caixas que batem com o termo ficam em vermelho.
        // No modo "grupo" compara com o grupo (citg); senão, com o item.
        const destacada =
          termoBusca !== '' &&
          (modoBusca === 'grupo'
            ? grupos.some((g) => normalizarBusca(g).includes(termoBusca))
            : itens.some((item) => normalizarBusca(item).includes(termoBusca)));
        // As demais caixas (busca ativa e sem o termo) ficam translúcidas.
        const apagada = termoBusca !== '' && !destacada;

        // Caixa em alerta: contém pelo menos um item abaixo do estoque mínimo.
       const alerta = itens.some((it) =>
  itensAbaixoMinimo.has(it.trim().toUpperCase()),
);

// NOVO: só os itens desta caixa que estão abaixo do mínimo
const itensEmAlerta = itens.filter((it) =>
  itensAbaixoMinimo.has(it.trim().toUpperCase()),
);
        const detalhe: CaixaDetalhe = {
          endereco,
          partes: endereco.split('-'),
          itens,
          locais,
          grupos,
          quantidade,
          semPosicao: false,
        };

        return (
          <CaixaInterativa
            key={endereco}
            quantidade={quantidade}
            endereco={endereco}
            locais={locais}
            grupos={grupos}
            corGrupo={corGrupo}
            larguraCaixa={larguraCaixa}
            destacada={destacada}
            apagada={apagada}
            alerta={alerta}
            itensEmAlerta={itensEmAlerta}
            selecionada={enderecoSelecionado === endereco}
            onSelecionar={() => onSelecionarCaixa(detalhe)}
            position={[coordenadas.x, coordenadas.y, coordenadas.z]}
            rotacaoY={coordenadas.rotacaoY}
          />
        );
      })}
    </group>
  );
}

// Área das unidades sem endereço: pátio separado, bem depois da ponta das
// fileiras (que acabam em X 16,8) e já passando a fileira B (em Z -14,4).
const ZONA_X_INICIO = 28;
const ZONA_Z_INICIO = -10;
const ZONA_COLUNAS = 3;
const ZONA_Z_FIM = 14;
const ZONA_PASSO_X = LARGURA_VAGA;
const ZONA_PASSO_Z = PROFUNDIDADE_CAIXA + 0.4;
const ZONA_MARGEM = 0.35;
const ZONA_COR = '#d99a00';
const NIVEL_DO_CHAO = -0.05;


// limite sem posiçao para nao sobrecarregar, armazéms com mais de 4.000
const LIMITE_SEM_POSICAO = 30;

// <Html> criado só depois da cena montada. Criado junto com ela, o drei se
// perde ao remover a etiqueta e dá erro quando se troca de tela.
function HtmlAposMontar(props: ComponentProps<typeof Html>) {
  const [montada, setMontada] = useState(false);
  useEffect(() => setMontada(true), []);
  return montada ? <Html {...props} /> : null;
}

function CaixasSemPosicao({
  unidades,
  prateleiras,
  codigoBusca,
  modoBusca,
  itensAbaixoMinimo,
  enderecoSelecionado,
  onSelecionarCaixa,
}: {
  unidades: UnidadeERP[];
  prateleiras: PrateleiraConfig[];
  codigoBusca: string;
  modoBusca: ModoBusca;
  itensAbaixoMinimo: Set<string>;
  enderecoSelecionado: string | null;
  onSelecionarCaixa: (detalhe: CaixaDetalhe) => void;
}) {
  // Mesma conta do indicador "SEM POSIÇÃO 3D": um registro por HUID
  // (se o HUID se repete, vale o último) que não vira caixa em prateleira.
  const semPosicao = useMemo(() => {
    const porHuid = new Map<string, UnidadeERP>();
    unidades
      .filter((unidade) => unidade.unidadeGestao)
      .forEach((unidade) => porHuid.set(String(unidade.unidadeGestao), unidade));

    return Array.from(porHuid.entries())
      .filter(([, unidade]) => {
        const enderecoERP = interpretarPosicaoERP(unidade);
        if (!enderecoERP) return true;

        const configPrateleira = acharPrateleira(
          prateleiras,
          enderecoERP.nomePrateleira,
          enderecoERP.nivel,
        );
        if (!configPrateleira) return true;

        return !enderecoCabeNaPrateleira(
          configPrateleira,
          enderecoERP.nivel,
          enderecoERP.posicao,
        );
      })
      .map(([huid, unidade]) => ({
        huid,
        item: String(unidade.item ?? '').trim() || 'SEM ITEM',
        local: String(unidade.localizacao ?? '').trim(),
        grupo: normalizarGrupo(unidade.grupoItem),
      }))
      .sort(
        (a, b) =>
          a.item.localeCompare(b.item, 'pt-BR') ||
          a.huid.localeCompare(b.huid, 'pt-BR'),
      );
  }, [unidades, prateleiras]);

  const termoBusca = normalizarBusca(codigoBusca);

  // Em modo "grupo" a busca casa com o grupo (citg); senão, com o item.
  const combinaUnidade = (u: { item: string; grupo: string }) =>
    termoBusca !== '' &&
    normalizarBusca(modoBusca === 'grupo' ? u.grupo : u.item).includes(termoBusca);

  // Só as primeiras LIMITE_SEM_POSICAO viram caixa no 3D.
  // Com busca ativa, as que batem com o termo entram primeiro,
  // para a caixa procurada não ficar de fora do limite.
  const visiveis = useMemo(() => {
    const ordenadas = termoBusca
      ? [
          ...semPosicao.filter((u) => combinaUnidade(u)),
          ...semPosicao.filter((u) => !combinaUnidade(u)),
        ]
      : semPosicao;

    return ordenadas.slice(0, LIMITE_SEM_POSICAO);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [semPosicao, termoBusca, modoBusca]);

  // Sem as prateleiras carregadas tudo pareceria "sem posição".
  if (!prateleiras.length || !semPosicao.length) return null;

  const fileirasMax =
    Math.floor((ZONA_Z_FIM - ZONA_Z_INICIO) / ZONA_PASSO_Z) + 1;
  const caixasPorCamada = ZONA_COLUNAS * fileirasMax;
  const fileirasUsadas = Math.min(
    fileirasMax,
    Math.ceil(visiveis.length / ZONA_COLUNAS),
  );

  // Retângulo demarcado no piso (cobre só a parte usada).
  const xMax = ZONA_X_INICIO + LARGURA_CAIXA / 2 + ZONA_MARGEM;
  const xMin =
    ZONA_X_INICIO -
    (ZONA_COLUNAS - 1) * ZONA_PASSO_X -
    LARGURA_CAIXA / 2 -
    ZONA_MARGEM;
  const zMin = ZONA_Z_INICIO - PROFUNDIDADE_CAIXA / 2 - ZONA_MARGEM;
  const zMax =
    ZONA_Z_INICIO +
    (fileirasUsadas - 1) * ZONA_PASSO_Z +
    PROFUNDIDADE_CAIXA / 2 +
    ZONA_MARGEM;

  const largura = xMax - xMin;
  const profundidade = zMax - zMin;
  const centroX = (xMax + xMin) / 2;
  const centroZ = (zMax + zMin) / 2;
  const espessuraLinha = 0.08;

  const itensDistintos = new Set(semPosicao.map((u) => u.item)).size;
  const ocultas = semPosicao.length - visiveis.length;

  return (
    <group>
      {/* Área demarcada no piso */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[centroX, -0.04, centroZ]}
      >
        <planeGeometry args={[largura, profundidade]} />
        <meshStandardMaterial
          color={ZONA_COR}
          transparent
          opacity={0.2}
          depthWrite={false}
        />
      </mesh>

      {[zMin, zMax].map((z) => (
        <mesh key={`zona-borda-z-${z}`} position={[centroX, -0.03, z]}>
          <boxGeometry args={[largura, 0.02, espessuraLinha]} />
          <meshStandardMaterial color={ZONA_COR} />
        </mesh>
      ))}
      {[xMin, xMax].map((x) => (
        <mesh key={`zona-borda-x-${x}`} position={[x, -0.03, centroZ]}>
          <boxGeometry args={[espessuraLinha, 0.02, profundidade]} />
          <meshStandardMaterial color={ZONA_COR} />
        </mesh>
      ))}

      {/* Título da zona */}
      <HtmlAposMontar
        position={[centroX, 1.6, zMin]}
        center
        zIndexRange={[9, 0]}
        style={{ pointerEvents: 'none' }}
      >
        <div className={estilos.avisoZona}>
          <span>Sem posição no ERP</span>
          <strong>
            {semPosicao.length.toLocaleString('pt-BR')} unidades de gestão ·{' '}
            {itensDistintos.toLocaleString('pt-BR')} itens
          </strong>
          {ocultas > 0 && (
            <small>
              Mostrando {visiveis.length.toLocaleString('pt-BR')} · +
              {ocultas.toLocaleString('pt-BR')} não desenhadas
            </small>
          )}
        </div>
      </HtmlAposMontar>

      {/* Caixas no chão: uma por unidade de gestão */}
      {visiveis.map((unidade, indice) => {
        const camada = Math.floor(indice / caixasPorCamada);
        const naCamada = indice % caixasPorCamada;
        const coluna = naCamada % ZONA_COLUNAS;
        const fileira = Math.floor(naCamada / ZONA_COLUNAS);

        const endereco = `SEM POSIÇÃO · ${unidade.huid}`;
        const locais = [unidade.item, unidade.local].filter(Boolean);
        const grupos = unidade.grupo ? [unidade.grupo] : [];
        const detalhe: CaixaDetalhe = {
          endereco,
          partes: ['SEM POSIÇÃO', unidade.huid],
          itens: [unidade.item],
          locais,
          grupos,
          quantidade: 1,
          semPosicao: true,
        };

        return (
          <CaixaInterativa
            key={`sem-posicao-${unidade.huid}`}
            quantidade={1}
            endereco={endereco}
            rotulo={['SEM POSIÇÃO', unidade.huid]}
            // O chip laranja do cartão mostra o item e o local (loca).
            locais={locais}
            grupos={grupos}
            corGrupo={corDaPosicao(grupos)}
            destacada={combinaUnidade(unidade)}
            apagada={termoBusca !== '' && !combinaUnidade(unidade)}
            alerta={itensAbaixoMinimo.has(unidade.item.trim().toUpperCase())}
            selecionada={enderecoSelecionado === endereco}
            onSelecionar={() => onSelecionarCaixa(detalhe)}
            position={[
              ZONA_X_INICIO - coluna * ZONA_PASSO_X,
              NIVEL_DO_CHAO +
                ALTURA_CAIXA / 2 +
                camada * (ALTURA_CAIXA + FOLGA_CAIXA),
              ZONA_Z_INICIO + fileira * ZONA_PASSO_Z,
            ]}
            rotacaoY={0}
          />
        );
      })}
    </group>
  );
}



function CaixaInterativa({
  quantidade,
  endereco,
  rotulo,
  locais,
  grupos = [],
  corGrupo = COR_CAIXA_PADRAO,
  larguraCaixa = LARGURA_CAIXA,
  destacada,
  apagada = false,
  alerta = false,
  itensEmAlerta = [],
  selecionada = false,
  onSelecionar,
  position,
  rotacaoY,
}: {
  quantidade: number;
  endereco: string;
  rotulo?: string[];
  locais: string[];
  // Grupos de item (citg) presentes nesta posição.
  grupos?: string[];
  // Cor da caixa conforme o grupo de item.
  corGrupo?: string;
  larguraCaixa?: number;
  destacada: boolean;
  // Com busca ativa, as caixas que não são o item procurado ficam translúcidas.
  apagada?: boolean;
  // Caixa de item abaixo do estoque mínimo (pisca em âmbar).
  alerta?: boolean;
  // Caixa escolhida no painel lateral (fica levantada e destacada).
  itensEmAlerta?: string[];
  selecionada?: boolean;
  onSelecionar?: () => void;
  position: [number, number, number];
  rotacaoY: number;
}) {
  const [mouseSobre, setMouseSobre] = useState(false);
  const caixaRef = useRef<Group>(null);
  const materialRef = useRef<MeshStandardMaterial>(null);

  // A caixa "reage" tanto ao mouse quanto à seleção pelo painel.
  const ativa = mouseSobre || selecionada;

  // O alerta só "pisca" quando não há busca ativa nem seleção (elas têm prioridade).
  const alertaAtivo = alerta && !destacada && !selecionada;

  // Mesma técnica das prateleiras: `key` recria o material com o novo estado
  // de transparência e `depthWrite` desligado deixa ver através da caixa.
  const materialApagar = {
    transparent: apagada,
    opacity: apagada ? OPACIDADE_APAGADA : 1,
    depthWrite: !apagada,
  };
  const chaveMaterial = apagada ? 'apagada' : 'solida';

  // Cor final da caixa: vermelho se destacada pela busca; teal se selecionada;
  // âmbar se em alerta (item abaixo do mínimo); senão a cor do grupo (citg).
  const corCaixa = destacada
    ? '#e11d1d'
    : selecionada
      ? '#3874fc'
      : alertaAtivo
        ? COR_ALERTA
        : corGrupo;
  const corEmissao = destacada
    ? '#ff2a2a'
    : selecionada
      ? '#3874fc'
      : alertaAtivo
        ? '#d9531e'
        : corGrupo;
  const corFita = destacada
    ? '#8f1111'
    : alertaAtivo
      ? '#8a3400'
      : escurecer(corGrupo, 0.28);

  // Animação: a caixa sobe/cresce no hover, e as caixas em alerta pulsam em âmbar.
  useFrame((state, delta) => {
    const grupo = caixaRef.current;
    if (grupo) {
      const passo = Math.min(1, delta * 10);
      const alvoY = ativa ? 0.25:  0;
      const alvoEscala = ativa ? 1.25 : 1;

      grupo.position.y += (alvoY - grupo.position.y) * passo;
      grupo.scale.setScalar(
        grupo.scale.x + (alvoEscala - grupo.scale.x) * passo,
      );
    }

    const material = materialRef.current;
    if (material) {
      if (alertaAtivo) {
        // Pulso de alerta: brilho âmbar entrando e saindo.
        const pulso =
          0.3 + 0.7 * (0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 8));
        material.emissiveIntensity = pulso;
      } else {
        material.emissiveIntensity = ativa ? 0.32 : 0;
      }
    }
  });

  return (
    <group position={position}>
      <group rotation={[0, rotacaoY, 0]}>
        <group ref={caixaRef}>
        {/* Caixa */}
        <mesh castShadow receiveShadow>
          <boxGeometry
            args={[
              larguraCaixa,
              ALTURA_CAIXA,
              PROFUNDIDADE_CAIXA,
            ]}
          />
          <meshStandardMaterial
            ref={materialRef}
            key={chaveMaterial}
            color={corCaixa}
            roughness={0.88}
            metalness={0}
            emissive={corEmissao}
            emissiveIntensity={0}
            {...materialApagar}
          />
        </mesh>

        {/* Fita de fechamento */}
        <mesh>
          <boxGeometry
            args={[
              0.055,
              ALTURA_CAIXA + 0.003,
              PROFUNDIDADE_CAIXA + 0.002,
            ]}
          />
          <meshStandardMaterial
            key={chaveMaterial}
            color={corFita}
            roughness={0.85}
            {...materialApagar}
          />
        </mesh>
        </group>

        {/* Detecção do mouse */}
        <mesh
          onPointerOver={(event) => {
            event.stopPropagation();
            setMouseSobre(true);
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            setMouseSobre(false);
            document.body.style.cursor = 'auto';
          }}
          onClick={(event) => {
            event.stopPropagation();
            onSelecionar?.();
          }}
        >
          <boxGeometry
            args={[
              larguraCaixa + 1.5,
              ALTURA_CAIXA + 0.030,
              PROFUNDIDADE_CAIXA + 0.025,
            ]}
          />
          <meshBasicMaterial
            transparent
            opacity={0}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Etiqueta flutuante */}
      {mouseSobre && (
        <Html
          position={[0, ALTURA_CAIXA / 2 + 1.5, 0]}
          center
          zIndexRange={[30, 20]}
          style={{ pointerEvents: 'none' }}
        >
          <div className={estilos.cartao}>
            {/* Faixa na cor do grupo (ou vermelho durante a busca) */}
            <div
              className={estilos.cartaoFaixa}
              style={{
                background: destacada
                  ? 'linear-gradient(90deg, #e11d1d, #ff6b6b)'
                  : alerta
                    ? 'linear-gradient(90deg, #ff6a00, #ff9d3c)'
                    : `linear-gradient(90deg, ${corGrupo}, ${escurecer(corGrupo, 0.25)})`,
              }}
            />

            {/* Posição (prateleira · nível · posição) */}
            <div className={estilos.cartaoPartes}>
              {(rotulo ?? endereco.split('-')).map((parte, indice) => (
                <span key={`${parte}-${indice}`}>{parte}</span>
              ))}
            </div>

            {/* Alerta de estoque mínimo */}
            {alerta && (
              <div className={estilos.cartaoAlerta}>
                <em>⚠ Abaixo do mínimo</em>
                {itensEmAlerta.length > 0 && (
                  <select>
                    {itensEmAlerta.map((it) => (
                      <option key={it} value={it}>
                        {it}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {/* Grupo de item (citg): cor + código */}
            {grupos.length > 0 && (
              <div className={estilos.cartaoLinha}>
                <span>Grupo</span>
                <b>
                  <i style={{ background: corGrupo }} />
                  {grupos.length === 1 ? grupos[0] : `${grupos.length} grupos (misto)`}
                </b>
              </div>
            )}

            {/* Local cadastrado no ERP (loca) */}
            <div className={estilos.cartaoLinha}>
              <span>Local</span>
              <b>
                {locais.length === 0
                  ? 'Local não informado'
                  : locais.length <= 2
                    ? locais.join(' · ')
                    : `${locais.slice(0, 2).join(' · ')} +${locais.length - 2}`}
              </b>
            </div>

            {/* Quantidade de unidades de gestão */}
            <div className={estilos.cartaoTotal}>
              <strong>{quantidade.toLocaleString('pt-BR')}</strong>
              <span>unidades de gestão</span>
            </div>
          </div>
        </Html>
      )}
    </group>
  );
}


const PISO_LARGURA = 62;
const PISO_PROFUNDIDADE = 34;
const PISO_ESPESSURA = 0.9;
const PISO_TOPO = -0.08;

// Placa do piso, com os cantos arredondados.
function criarFormaPiso() {
  const x = PISO_LARGURA / 2;
  const y = PISO_PROFUNDIDADE / 2;
  const raio = 0.9;
  const forma = new Shape();
  forma.moveTo(-x + raio, -y);
  forma.lineTo(x - raio, -y);
  forma.quadraticCurveTo(x, -y, x, -y + raio);
  forma.lineTo(x, y - raio);
  forma.quadraticCurveTo(x, y, x - raio, y);
  forma.lineTo(-x + raio, y);
  forma.quadraticCurveTo(-x, y, -x, y - raio);
  forma.lineTo(-x, -y + raio);
  forma.quadraticCurveTo(-x, -y, -x + raio, -y);
  return forma;
}

// Linhas do piso, uma a cada metro.
function criarLinhasPiso() {
  const x = PISO_LARGURA / 2 - 1;
  const z = PISO_PROFUNDIDADE / 2 - 1;
  const pontos: number[] = [];
  for (let i = -x; i <= x; i += 1) pontos.push(i, 0, -z, i, 0, z);
  for (let i = -z; i <= z; i += 1) pontos.push(-x, 0, i, x, 0, i);
  return new Float32Array(pontos);
}

// Sombra suave do piso sobre o fundo da página.
function criarSombraPiso() {
  const tela = document.createElement('canvas');
  tela.width = 256;
  tela.height = 256;
  const contexto = tela.getContext('2d');
  if (contexto) {
    contexto.filter = 'blur(14px)';
    contexto.fillStyle = 'rgba(70, 80, 105, 0.45)';
    contexto.fillRect(40, 40, 176, 176);
  }
  return new CanvasTexture(tela);
}

const GRADE_ALTURA = 3.2;
const GRADE_MARGEM = 0.6;    // recuo da borda do piso
const GRADE_MALHA = 0.4;     // espaçamento dos fios
const GRADE_VAO = 4.0;       // distância entre postes
const GRADE_X_MIN = -20;     // lado esquerdo recuado: a prateleira I fica fora
const GRADE_PORTA_X = -16;        // centro da porta, na parede da frente
const GRADE_PORTA_LARGURA = 2.6;
const GRADE_PORTA_ALTURA = 2.4;
const GRADE_PORTA_ABERTURA = 0.6; // radianos; a folha abre para dentro

// Limites do vão da porta ao longo de X, na parede da frente (zMin).
function vaoDaPorta() {
  return {
    x1: GRADE_PORTA_X - GRADE_PORTA_LARGURA / 2,
    x2: GRADE_PORTA_X + GRADE_PORTA_LARGURA / 2,
    altura: PISO_TOPO + GRADE_PORTA_ALTURA,
  };
}

// Retângulo da grade. Só o lado esquerdo é recuado; os outros três
// acompanham a borda do piso.
function limitesDaGrade() {
  const z = PISO_PROFUNDIDADE / 2 - GRADE_MARGEM;
  return {
    xMin: GRADE_X_MIN,
    xMax: PISO_LARGURA / 2 - GRADE_MARGEM,
    zMin: -z,
    zMax: z,
  };
}

// Percorre os quatro lados da grade, no sentido do perímetro.
function ladosDaGrade(): [number, number, number, number][] {
  const { xMin, xMax, zMin, zMax } = limitesDaGrade();
  return [
    [xMin, zMin, xMax, zMin],
    [xMax, zMin, xMax, zMax],
    [xMax, zMax, xMin, zMax],
    [xMin, zMax, xMin, zMin],
  ];
}

// Fios da tela: verticais a cada GRADE_MALHA e horizontais na mesma malha.
function criarMalhaGrade() {
  const base = PISO_TOPO;
  const topo = base + GRADE_ALTURA;
  const { zMin } = limitesDaGrade();
  const porta = vaoDaPorta();
  const pontos: number[] = [];

  ladosDaGrade().forEach(([x1, z1, x2, z2]) => {
    const ladoDaPorta = z1 === zMin && z2 === zMin;
    const comprimento = Math.hypot(x2 - x1, z2 - z1);
    const dx = (x2 - x1) / comprimento;
    const dz = (z2 - z1) / comprimento;

    // Fios verticais. Dentro do vão eles só começam na altura da porta.
    for (let d = 0; d <= comprimento + 1e-6; d += GRADE_MALHA) {
      const p = Math.min(d, comprimento);
      const px = x1 + dx * p;
      const pz = z1 + dz * p;
      const noVao = ladoDaPorta && px > porta.x1 && px < porta.x2;
      pontos.push(px, noVao ? porta.altura : base, pz, px, topo, pz);
    }

    // Fios horizontais. Abaixo da porta o fio é cortado em dois trechos.
    for (let y = base; y <= topo + 1e-6; y += GRADE_MALHA) {
      if (!ladoDaPorta || y >= porta.altura - 1e-6) {
        pontos.push(x1, y, z1, x2, y, z2);
        continue;
      }
      const xIni = Math.min(x1, x2);
      const xFim = Math.max(x1, x2);
      pontos.push(xIni, y, z1, porta.x1, y, z1);
      pontos.push(porta.x2, y, z1, xFim, y, z1);
    }
  });

  return new Float32Array(pontos);
}

// Tela da folha, em coordenadas locais da porta.
function criarMalhaPorta() {
  const pontos: number[] = [];

  for (let x = 0; x <= GRADE_PORTA_LARGURA + 1e-6; x += GRADE_MALHA) {
    const p = Math.min(x, GRADE_PORTA_LARGURA);
    pontos.push(p, 0, 0, p, GRADE_PORTA_ALTURA, 0);
  }
  for (let y = 0; y <= GRADE_PORTA_ALTURA + 1e-6; y += GRADE_MALHA) {
    pontos.push(0, y, 0, GRADE_PORTA_LARGURA, y, 0);
  }

  return new Float32Array(pontos);
}

// Folha da porta, com dobradiça na ponta de menor X.
function PortaGrade() {
  const malha = useMemo(criarMalhaPorta, []);
  const { zMin } = limitesDaGrade();
  const porta = vaoDaPorta();
  const L = GRADE_PORTA_LARGURA;
  const A = GRADE_PORTA_ALTURA;

  return (
    <group
      position={[porta.x1, PISO_TOPO, zMin]}
      rotation={[0, -GRADE_PORTA_ABERTURA, 0]}
    >
      <lineSegments>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[malha, 3]} />
        </bufferGeometry>
        <lineBasicMaterial
          color="#93a0b6"
          transparent
          opacity={0.6}
          toneMapped={false}
        />
      </lineSegments>

      {([
        { posicao: [0, A / 2, 0], medidas: [0.07, A, 0.07] },
        { posicao: [L, A / 2, 0], medidas: [0.07, A, 0.07] },
        { posicao: [L / 2, 0.05, 0], medidas: [L, 0.07, 0.07] },
        { posicao: [L / 2, A - 0.04, 0], medidas: [L, 0.07, 0.07] },
      ] as { posicao: [number, number, number]; medidas: [number, number, number] }[])
        .map((barra, indice) => (
          <mesh key={`barra-porta-${indice}`} position={barra.posicao}>
            <boxGeometry args={barra.medidas} />
            <meshStandardMaterial color="#6f7a8e" roughness={0.5} metalness={0.4} />
          </mesh>
        ))}

      {/* Maçaneta */}
      <mesh position={[L - 0.18, 1.05, 0.07]}>
        <boxGeometry args={[0.05, 0.05, 0.16]} />
        <meshStandardMaterial color="#5c6676" roughness={0.4} metalness={0.5} />
      </mesh>
    </group>
  );
}

// Postes de canto a canto, espaçados por GRADE_VAO.
function criarPostesGrade() {
  const lista: [number, number][] = [];

  ladosDaGrade().forEach(([x1, z1, x2, z2]) => {
    const comprimento = Math.hypot(x2 - x1, z2 - z1);
    const quantidade = Math.max(1, Math.round(comprimento / GRADE_VAO));
    for (let i = 0; i < quantidade; i += 1) {
      const t = i / quantidade;
      lista.push([x1 + (x2 - x1) * t, z1 + (z2 - z1) * t]);
    }
  });

  return lista;
}

// Grade de tela no perímetro do galpão.
function Grade() {
  const malha = useMemo(criarMalhaGrade, []);
  const postes = useMemo(criarPostesGrade, []);

  const { xMin, xMax, zMin, zMax } = limitesDaGrade();
  const base = PISO_TOPO;
  const topo = base + GRADE_ALTURA;

  // Travessa de baixo e de cima, uma por lado.
  const travessas = useMemo(() => {
    const lista: {
      posicao: [number, number, number];
      medidas: [number, number, number];
    }[] = [];

    const meioX = (xMin + xMax) / 2;
    const vaoX = xMax - xMin;
    const vaoZ = zMax - zMin;

    const porta = vaoDaPorta();

    [base + 0.07, topo].forEach((y) => {
      lista.push({ posicao: [meioX, y, zMax], medidas: [vaoX + 0.1, 0.08, 0.08] });
      lista.push({ posicao: [xMin, y, 0], medidas: [0.08, 0.08, vaoZ] });
      lista.push({ posicao: [xMax, y, 0], medidas: [0.08, 0.08, vaoZ] });

      if (y >= porta.altura) {
        lista.push({ posicao: [meioX, y, zMin], medidas: [vaoX + 0.1, 0.08, 0.08] });
        return;
      }
      // A travessa de baixo para no batente e recomeça do outro lado.
      lista.push({
        posicao: [(xMin + porta.x1) / 2, y, zMin],
        medidas: [porta.x1 - xMin, 0.08, 0.08],
      });
      lista.push({
        posicao: [(porta.x2 + xMax) / 2, y, zMin],
        medidas: [xMax - porta.x2, 0.08, 0.08],
      });
    });

    // Verga sobre a porta.
    lista.push({
      posicao: [GRADE_PORTA_X, porta.altura, zMin],
      medidas: [GRADE_PORTA_LARGURA, 0.09, 0.09],
    });

    return lista;
  }, [xMin, xMax, zMin, zMax, base, topo]);

  return (
    <group>
      <lineSegments>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[malha, 3]} />
        </bufferGeometry>
        <lineBasicMaterial
          color="#93a0b6"
          transparent
          opacity={0.5}
          toneMapped={false}
        />
      </lineSegments>

      {travessas.map((travessa, indice) => (
        <mesh key={`travessa-grade-${indice}`} position={travessa.posicao}>
          <boxGeometry args={travessa.medidas} />
          <meshStandardMaterial color="#8a95a9" roughness={0.6} metalness={0.3} />
        </mesh>
      ))}

      {postes.map(([px, pz], indice) => (
        <mesh
          key={`poste-grade-${indice}`}
          position={[px, base + GRADE_ALTURA / 2, pz]}
          castShadow
        >
          <boxGeometry args={[0.13, GRADE_ALTURA, 0.13]} />
          <meshStandardMaterial color="#7b8699" roughness={0.55} metalness={0.35} />
        </mesh>
      ))}

      {/* Batentes da porta */}
      {[vaoDaPorta().x1, vaoDaPorta().x2].map((px, indice) => (
        <mesh
          key={`batente-${indice}`}
          position={[px, base + GRADE_ALTURA / 2, zMin]}
          castShadow
        >
          <boxGeometry args={[0.16, GRADE_ALTURA, 0.16]} />
          <meshStandardMaterial color="#6f7a8e" roughness={0.5} metalness={0.4} />
        </mesh>
      ))}

      <PortaGrade />
    </group>
  );
}

function Galpao({ comGrade = false }: { comGrade?: boolean }) {
  const forma = useMemo(criarFormaPiso, []);
  const linhas = useMemo(criarLinhasPiso, []);
  const sombra = useMemo(criarSombraPiso, []);

  return (
    <group>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, PISO_TOPO - PISO_ESPESSURA - 0.3, 0]}
      >
        <planeGeometry args={[PISO_LARGURA * 1.45, PISO_PROFUNDIDADE * 1.45]} />
        <meshBasicMaterial map={sombra} transparent depthWrite={false} toneMapped={false} />
      </mesh>

      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, PISO_TOPO - PISO_ESPESSURA, 0]}
        receiveShadow
      >
        <extrudeGeometry args={[forma, { depth: PISO_ESPESSURA, bevelEnabled: false }]} />
        <meshStandardMaterial attach="material-0" color="#e9ebef" roughness={0.95} />
        <meshStandardMaterial attach="material-1" color="#eef0f4" roughness={0.95} />
      </mesh>

      <lineSegments position={[0, PISO_TOPO + 0.015, 0]}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[linhas, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color="#bfc6d2" toneMapped={false} />
      </lineSegments>

      {comGrade && <Grade />}
    </group>
  );
}



type FocoPrateleira = { nome: string; id: number } | null;

// Dados mostrados no painel lateral quando uma caixa é clicada.
type CaixaDetalhe = {
  endereco: string;
  partes: string[];
  itens: string[];
  locais: string[];
  grupos: string[];
  quantidade: number;
  semPosicao: boolean;
  // Clique numa vaga da prateleira que não tem nenhuma unidade.
  vazia?: boolean;
};

type ControlesCamera = {
  target: Vector3;
  update: () => void;
  addEventListener: (tipo: string, funcao: () => void) => void;
  removeEventListener: (tipo: string, funcao: () => void) => void;
};

function FocoCamera({
  foco,
  prateleiras,
}: {
  foco: FocoPrateleira;
  prateleiras: PrateleiraConfig[];
}) {
  const { camera } = useThree();
  const controles = useThree(
    (estado) => estado.controls,
  ) as unknown as ControlesCamera | null;

  const destino = useRef<{ alvo: Vector3; posicao: Vector3 } | null>(null);

  // Calcula para onde a câmera deve ir quando uma prateleira é escolhida.
  useEffect(() => {
    if (!foco || !controles) return;

    const prateleira = prateleiras.find((item) => item.nome === foco.nome);
    if (!prateleira) return;

    const posicoes = Math.max(prateleira.posicoesPorNivel, 1);
    const larguraVaga = obterLarguraVaga(prateleira);
    const comprimento = posicoes * larguraVaga;
    const meio = (larguraVaga * (posicoes - 1)) / 2;
    const vertical = prateleira.orientacao === 'vertical';

    const alvo = new Vector3(
      vertical ? prateleira.origemX : prateleira.origemX + meio,
      prateleira.origemY + (Math.max(prateleira.qtdNiveis, 1) * ALTURA_NIVEL) / 2,
      vertical ? prateleira.origemZ + meio : prateleira.origemZ,
    );

    // Mantém o ângulo atual da câmera e só aproxima do alvo.
    const direcao = camera.position.clone().sub(controles.target).normalize();
    direcao.y = Math.max(direcao.y, 0.25);
    direcao.normalize();

    const distancia = Math.min(32, Math.max(9, comprimento * 0.9 + 7));

    destino.current = {
      alvo,
      posicao: alvo.clone().add(direcao.multiplyScalar(distancia)),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foco]);

  // Se o usuário mexer na câmera, o movimento automático é cancelado.
  useEffect(() => {
    if (!controles) return;
    const cancelar = () => {
      destino.current = null;
    };
    controles.addEventListener('start', cancelar);
    return () => controles.removeEventListener('start', cancelar);
  }, [controles]);

  useFrame((_, delta) => {
    const atual = destino.current;
    if (!atual || !controles) return;

    const passo = 1 - Math.exp(-4 * delta);
    controles.target.lerp(atual.alvo, passo);
    camera.position.lerp(atual.posicao, passo);
    controles.update();

    if (
      controles.target.distanceTo(atual.alvo) < 0.02 &&
      camera.position.distanceTo(atual.posicao) < 0.05
    ) {
      destino.current = null;
    }
  });

  return null;
}



// No desktop, desloca a imagem para o centro da área livre entre os cards.
function CentralizarCena({ painelAberto }: { painelAberto: boolean }) {
  const { camera, size } = useThree();

  useEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const { width, height } = size;
    if (width >= 1024) {
      const desvioX = painelAberto ? 0.01 : -0.08;
      camera.setViewOffset(width, height, desvioX * width, 0.05 * height, width, height);
    } else {
      camera.clearViewOffset();
    }
  }, [camera, size, painelAberto]);

  return null;
}

// As 12 arestas de uma caixa, para desenhar o contorno da vaga escolhida.
function arestasDaVaga(largura: number, altura: number, profundidade: number) {
  const x = largura / 2;
  const y = altura / 2;
  const z = profundidade / 2;

  const cantos: [number, number, number][] = [
    [-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z],
    [-x, y, -z], [x, y, -z], [x, y, z], [-x, y, z],
  ];

  const pares = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];

  const pontos: number[] = [];
  pares.forEach(([a, b]) => pontos.push(...cantos[a], ...cantos[b]));

  return new Float32Array(pontos);
}

// Moldura em volta da vaga escolhida, ocupada ou não.
function VagaSelecionada({
  prateleiras,
  endereco,
}: {
  prateleiras: PrateleiraConfig[];
  endereco: string | null;
}) {
  const alvo = useMemo(() => {
    const partes = endereco?.match(/^(.+)-L(\d+)-P(\d+)$/);
    if (!partes) return null;

    const nivel = Number(partes[2]);
    const posicao = Number(partes[3]);

    const config = acharPrateleira(
      prateleiras,
      partes[1].trim().toUpperCase(),
      nivel,
    );
    if (!config) return null;

    const coordenadas = calcularCoordenadasCaixa(config, nivel, posicao);
    if (!coordenadas) return null;

    const largura = Math.min(
      LARGURA_CAIXA,
      obterLarguraVaga(config) * 0.9,
    );

    return {
      coordenadas,
      largura: largura + 0.22,
      altura: ALTURA_CAIXA + 0.22,
      profundidade: PROFUNDIDADE_CAIXA + 0.22,
    };
  }, [prateleiras, endereco]);

  const arestas = useMemo(
    () =>
      alvo
        ? arestasDaVaga(alvo.largura, alvo.altura, alvo.profundidade)
        : null,
    [alvo],
  );

  if (!alvo || !arestas) return null;

  return (
    <group
      position={[
        alvo.coordenadas.x,
        alvo.coordenadas.y,
        alvo.coordenadas.z,
      ]}
      rotation={[0, alvo.coordenadas.rotacaoY, 0]}
    >
      <mesh>
        <boxGeometry
          args={[alvo.largura, alvo.altura, alvo.profundidade]}
        />
        <meshBasicMaterial
          color="#3874fc"
          transparent
          opacity={0.16}
          depthWrite={false}
        />
      </mesh>

      <lineSegments>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[arestas, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color="#1f57d6" toneMapped={false} />
      </lineSegments>
    </group>
  );
}

function Ambiente({
  prateleiras,
  unidades,
  codigoBusca,
  modoBusca,
  itensAbaixoMinimo,
  girando,
  foco,
  enderecoSelecionado,
  armazem = null,
  onSelecionarCaixa,
}: {
  prateleiras: PrateleiraConfig[];
  unidades: UnidadeERP[];
  codigoBusca: string;
  modoBusca: ModoBusca;
  itensAbaixoMinimo: Set<string>;
  girando: boolean;
  foco: FocoPrateleira;
  enderecoSelecionado: string | null;
  armazem?: string | null;
  onSelecionarCaixa: (detalhe: CaixaDetalhe) => void;
}) {
  // Nomes das prateleiras que contêm o item/grupo pesquisado.
  // null = sem busca ativa → nenhuma prateleira fica apagada.
  // Usa a mesma regra das caixas vermelhas: o campo (item ou grupo, conforme
  // o modo) casa com a busca E o endereço cabe na prateleira cadastrada.
  const prateleirasComItem = useMemo(() => {
    const termo = normalizarBusca(codigoBusca);
    if (!termo) return null;

    const nomes = new Set<string>();
    unidades.forEach((unidade) => {
      const campo = modoBusca === 'grupo' ? unidade.grupoItem : unidade.item;
      if (!normalizarBusca(campo).includes(termo)) return;

      const endereco = interpretarPosicaoERP(unidade);
      if (!endereco) return;

      const prateleira = acharPrateleira(
        prateleiras,
        endereco.nomePrateleira,
        endereco.nivel,
      );
      if (!prateleira) return;
      if (
        !enderecoCabeNaPrateleira(prateleira, endereco.nivel, endereco.posicao)
      ) {
        return;
      }

      nomes.add(prateleira.nome);
    });

    return nomes;
  }, [codigoBusca, modoBusca, unidades, prateleiras]);

  return (
    <>
      <color attach="background" args={[FUNDO]} />
      <fog attach="fog" args={[FUNDO, 90, 170]} />

      <ambientLight intensity={1.15} />

      <hemisphereLight
        args={['#9dbdff', '#151a27', 0.8]}
      />

      <directionalLight
        position={[14, 22, -12]}
        intensity={2.2}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={22}
        shadow-camera-bottom={-22}
      />

      <pointLight
        position={[-9, 7, 5]}
        intensity={0.75}
        color="#3b82f6"
      />

      <pointLight
        position={[0, 7, 0]}
        intensity={0.55}
        color="#dbeafe"
      />

      <pointLight
        position={[9, 7, -5]}
        intensity={0.65}
        color="#3b82f6"
      />

      <Galpao comGrade={String(armazem ?? '').trim().toUpperCase() === 'ALMOX'} />

      {/* Prateleiras vindas do Excel */}
      {prateleiras.map((prateleira) => (
        <Prateleira
          key={`${prateleira.armazem ?? 'todos'}-${prateleira.nome}-${inicioDaPrateleira(prateleira)}`}
          config={prateleira}
          destaque={foco?.nome === prateleira.nome}
          apagada={
            prateleirasComItem !== null &&
            !prateleirasComItem.has(prateleira.nome)
          }
          onSelecionarVaga={(nivel, posicao) => {
            const endereco = `${prateleira.nome}-L${nivel}-P${posicao}`;

            onSelecionarCaixa({
              endereco,
              partes: endereco.split('-'),
              itens: [],
              locais: [],
              grupos: [],
              quantidade: 0,
              semPosicao: false,
              vazia: true,
            });
          }}
        />
      ))}

      {/* Caixas reais vindas do ERP */}
      <CaixasEstoque
        unidades={unidades}
        prateleiras={prateleiras}
        codigoBusca={codigoBusca}
        modoBusca={modoBusca}
        itensAbaixoMinimo={itensAbaixoMinimo}
        enderecoSelecionado={enderecoSelecionado}
        onSelecionarCaixa={onSelecionarCaixa}
      />

      {/* Unidades sem posição: no chão, no canto livre do galpão */}
      <CaixasSemPosicao
        unidades={unidades}
        prateleiras={prateleiras}
        codigoBusca={codigoBusca}
        modoBusca={modoBusca}
        itensAbaixoMinimo={itensAbaixoMinimo}
        enderecoSelecionado={enderecoSelecionado}
        onSelecionarCaixa={onSelecionarCaixa}
      />

      {/* Moldura da vaga escolhida */}
      <VagaSelecionada
        prateleiras={prateleiras}
        endereco={enderecoSelecionado}
      />

      {/* Câmera e controles */}
      <CentralizarCena painelAberto={enderecoSelecionado !== null} />
      <FocoCamera foco={foco} prateleiras={prateleiras} />
      <OrbitControls
        makeDefault
        target={[0, 1.7, 0]}
        minDistance={7}
        maxDistance={75}
        maxPolarAngle={Math.PI / 2.02}
        enableDamping
        dampingFactor={0.06}
        autoRotate={girando}
        autoRotateSpeed={0.35}
      />
    </>
  );
}


export default function Galpao3D({
  unidades,
  armazens = [],
  armazemAtual = null,
  onSelecionarArmazem,
  navegacao,
}: Galpao3DProps) {
  const [prateleiras, setPrateleiras] = useState<
    PrateleiraConfig[]
  >([]);
  const [codigoBusca, setCodigoBusca] = useState('');
  // Por qual campo a busca filtra: item (padrão) ou grupo de item (citg).
  const [modoBusca, setModoBusca] = useState<ModoBusca>('item');
  // Rotação automática da câmera: liga/desliga pelo botão do cabeçalho.
  const [girando, setGirando] = useState(true);
  // Prateleira escolhida no painel de ocupação (id muda a cada clique).
  const [foco, setFoco] = useState<FocoPrateleira>(null);
  // Caixa clicada no 3D, exibida no painel lateral de detalhes.
  const [caixaSelecionada, setCaixaSelecionada] = useState<CaixaDetalhe | null>(null);

  const focarPrateleira = (nome: string) => {
    setGirando(false);
    setFoco((anterior) => ({ nome, id: (anterior?.id ?? 0) + 1 }));
  };


  // Troca de armazém pelos botões: limpa a busca e o foco da câmera,
  // que pertenciam ao armazém anterior.
  const trocarArmazem = (codigo: string) => {
    if (codigo === armazemAtual) return;
    setCodigoBusca('');
    setFoco(null);
    setCaixaSelecionada(null);
    onSelecionarArmazem?.(codigo);
  };

  const unidadesERP = unidades as unknown as UnidadeERP[];

  useEffect(() => {
    let ativo = true;

    async function buscarPrateleiras() {
      try {
        const url = armazemAtual
          ? `/api/prateleiras?armazem=${encodeURIComponent(armazemAtual)}`
          : '/api/prateleiras';
        const resposta = await apiFetch(url.replace('/api', ''));

        if (!resposta.ok) {
          throw new Error(
            'Erro ao consultar as prateleiras.',
          );
        }

        const dados = await resposta.json();

        if (ativo) {
          // Prateleiras com armazém definido só valem para ele;
          // sem armazém (ou sem filtro ativo), valem para todos.
          const alvo = String(armazemAtual ?? '').trim().toUpperCase();
          const lista: PrateleiraConfig[] = dados.prateleiras ?? [];

          setPrateleiras(
            lista.filter((p) => {
              const dono = String(p.armazem ?? '').trim().toUpperCase();

              // Sem armazém escolhido, só as prateleiras compartilhadas
              // (sem dono). Assim a tela não empilha as de todos os armazéns.
              if (!alvo) return !dono;

              return !dono || dono === alvo;
            }),
          );
        }
      } catch (error) {
        console.error(
          'Erro ao carregar prateleiras:',
          error,
        );
      }
    }

    buscarPrateleiras();

    return () => {
      ativo = false;
    };
  }, [armazemAtual]);

  // Indicadores calculados com os novos campos de posicionamento do Infor LN.
  const indicadores = useMemo(() => {
    const unidadesUnicas = Array.from(
      new Map(
        unidadesERP
          .filter((u) => u.unidadeGestao)
          .map((u) => [String(u.unidadeGestao), u]),
      ).values(),
    );

    const itens = new Set(
      unidadesUnicas.map((u) => String(u.item ?? '').trim()).filter(Boolean),
    );


    const porArmazem = new Map<string, number>();
    unidadesUnicas.forEach((u) => {
      const armazem = String(u.armazem || 'Não informado').trim();
      porArmazem.set(armazem, (porArmazem.get(armazem) ?? 0) + 1);
    });

    const enderecosOcupadosPorPrateleira = new Map<string, Set<string>>();
    let mapeadas = 0;

    unidadesUnicas.forEach((u) => {
      const enderecoERP = interpretarPosicaoERP(u);
      if (!enderecoERP) return;

      const prateleira = acharPrateleira(
        prateleiras,
        enderecoERP.nomePrateleira,
        enderecoERP.nivel,
      );
      if (!prateleira) return;

      if (
        !enderecoCabeNaPrateleira(
          prateleira,
          enderecoERP.nivel,
          enderecoERP.posicao,
        )
      ) {
        return;
      }

      mapeadas += 1;
      // A conta é por trecho: duas linhas "B" têm capacidades separadas.
      const chaveTrecho = `${prateleira.nome}-${inicioDaPrateleira(prateleira)}`;
      const enderecos =
        enderecosOcupadosPorPrateleira.get(chaveTrecho) ?? new Set<string>();
      enderecos.add(`${enderecoERP.nivel}-P${enderecoERP.posicao}`);
      enderecosOcupadosPorPrateleira.set(chaveTrecho, enderecos);
    });

    // Nomes cadastrados em mais de um trecho: só eles mostram a faixa
    // de níveis no rótulo, para não poluir os demais.
    const vistos = new Set<string>();
    const nomesPartidos = new Set<string>();
    prateleiras.forEach((p) => {
      if (vistos.has(p.nome)) nomesPartidos.add(p.nome);
      vistos.add(p.nome);
    });

    const ocupacaoPorPrateleira = prateleiras.map((prateleira) => {
      // Com alturas diferentes por coluna, a capacidade é a soma delas.
      const capacidade = niveisPorColunaDe(prateleira).reduce(
        (total, n) => total + n,
        0,
      );
      const inicio = inicioDaPrateleira(prateleira);
      const ocupadas =
        enderecosOcupadosPorPrateleira.get(
          `${prateleira.nome}-${inicio}`,
        )?.size ?? 0;
      const livres = Math.max(0, capacidade - ocupadas);

      return {
        nome: prateleira.nome,
        inicio,
        rotulo: nomesPartidos.has(prateleira.nome)
          ? `${prateleira.nome} (${inicio}-${fimDaPrateleira(prateleira)})`
          : prateleira.nome,
        armazem: prateleira.armazem ?? null,
        capacidade,
        ocupadas,
        livres,
        percentual:
          capacidade > 0
            ? Math.min(100, Math.round((ocupadas / capacidade) * 100))
            : 0,
      };
    }).sort(
      (a, b) => b.percentual - a.percentual || a.nome.localeCompare(b.nome),
    );

    const capacidadeTotal = ocupacaoPorPrateleira.reduce(
      (total, p) => total + p.capacidade,
      0,
    );
    const posicoesOcupadas = ocupacaoPorPrateleira.reduce(
      (total, p) => total + p.ocupadas,
      0,
    );

    return {
      totalUnidades: unidadesUnicas.length,
      totalItens: itens.size, 
      mapeadas,
      semMapeamento: unidadesUnicas.length - mapeadas,
      porArmazem: Array.from(porArmazem.entries())
        .map(([nome, total]) => ({ nome, total }))
        .sort((a, b) => b.total - a.total),
      ocupacaoPorPrateleira,
      capacidadeTotal,
      posicoesOcupadas,
      posicoesLivres: Math.max(0, capacidadeTotal - posicoesOcupadas),
      percentualOcupacao:
        capacidadeTotal > 0
          ? Math.round((posicoesOcupadas / capacidadeTotal) * 100)
          : 0,
    };
  }, [unidadesERP, prateleiras]);

  // Grupos de item (citg) presentes, com contagem e cor — alimenta a legenda.
  const gruposItem = useMemo(() => {
    const unidadesUnicas = new Map<string, UnidadeERP>();
    unidadesERP.forEach((u) => {
      if (u.unidadeGestao) {
        unidadesUnicas.set(String(u.unidadeGestao), u);
      }
    });

    const contagem = new Map<string, number>();
    unidadesUnicas.forEach((u) => {
      const codigo = normalizarGrupo(u.grupoItem) || 'SEM GRUPO';
      contagem.set(codigo, (contagem.get(codigo) ?? 0) + 1);
    });

    // Entrega as cores em ordem alfabética, para não depender da ordem dos dados.
    Array.from(contagem.keys())
      .filter((codigo) => codigo !== 'SEM GRUPO')
      .sort()
      .forEach(corDoGrupo);

    return Array.from(contagem.entries())
      .map(([codigo, total]) => ({
        codigo,
        total,
        cor: codigo === 'SEM GRUPO' ? COR_CAIXA_PADRAO : corDoGrupo(codigo),
      }))
      .sort(
        (a, b) => b.total - a.total || a.codigo.localeCompare(b.codigo),
      );
  }, [unidadesERP]);

  // Itens (do armazém atual) abaixo do estoque mínimo: contagem de caixas < sfst.
  // Alimenta o destaque âmbar (pulsante) das caixas no 3D.
  const itensAbaixoMinimo = useMemo(() => {
    const porHuid = new Map<string, UnidadeERP>();
    unidadesERP.forEach((u) => {
      if (u.unidadeGestao) porHuid.set(String(u.unidadeGestao), u);
    });

    const contagem = new Map<string, number>();
    const minimo = new Map<string, number>();

    Array.from(porHuid.values()).forEach((u) => {
      const item = String(u.item ?? '').trim().toUpperCase();
      if (!item) return;
      contagem.set(item, (contagem.get(item) ?? 0) + (Number(u.quantidade) || 0)); 
      const sfst = Number((u as unknown as { sfst?: unknown }).sfst) || 0;
      minimo.set(item, Math.max(minimo.get(item) ?? 0, sfst));
    });

    const abaixo = new Set<string>();
    contagem.forEach((qtd, item) => {
      const min = minimo.get(item) ?? 0;
      if (min > 0 && qtd < min) abaixo.add(item);
    });

    return abaixo;
  }, [unidadesERP]);

  // Resultado da busca: quantas unidades batem com o termo e quantas estão no 3D.
  const resultadoBusca = useMemo(() => {
    const termo = normalizarBusca(codigoBusca);
    if (!termo) return null;

    const campoBusca = (u: UnidadeERP) =>
      modoBusca === 'grupo' ? u.grupoItem : u.item;

    const encontradas = unidadesERP.filter((u) =>
      normalizarBusca(campoBusca(u)).includes(termo),
    );

    const no3d = encontradas.filter((u) => {
      const endereco = interpretarPosicaoERP(u);
      if (!endereco) return false;
      const prateleira = acharPrateleira(
        prateleiras,
        endereco.nomePrateleira,
        endereco.nivel,
      );
      return (
        !!prateleira &&
        enderecoCabeNaPrateleira(prateleira, endereco.nivel, endereco.posicao)
      );
    });

    return { total: encontradas.length, no3d: no3d.length };
  }, [codigoBusca, modoBusca, unidadesERP, prateleiras]);

  // Quantidade e mínimo de cada item em alerta, só para listar no card.
  const listaAbaixoMinimo = useMemo(() => {
    const porHuid = new Map<string, UnidadeERP>();
    unidadesERP.forEach((u) => {
      if (u.unidadeGestao) porHuid.set(String(u.unidadeGestao), u);
    });

    const linhas = new Map<string, { item: string; quantidade: number; minimo: number }>();
    porHuid.forEach((u) => {
      const item = String(u.item ?? '').trim().toUpperCase();
      if (!itensAbaixoMinimo.has(item)) return;
      const linha = linhas.get(item) ?? { item, quantidade: 0, minimo: 0 };
      linha.quantidade += Number(u.quantidade) || 0;
      linha.minimo = Math.max(
        linha.minimo,
        Number((u as unknown as { sfst?: unknown }).sfst) || 0,
      );
      linhas.set(item, linha);
    });

    return Array.from(linhas.values()).sort(
      (a, b) => a.quantidade / a.minimo - b.quantidade / b.minimo,
    );
  }, [unidadesERP, itensAbaixoMinimo]);

  // Clique em um item ou grupo dos cards: preenche a busca do cabeçalho.
  const pesquisar = (modo: ModoBusca, termo: string) => {
    setModoBusca(modo);
    setCodigoBusca(termo);
  };

  const percentualMapeado = indicadores.totalUnidades
    ? Math.round((indicadores.mapeadas / indicadores.totalUnidades) * 100)
    : 0;

  const numero = (valor: number) =>
    valor.toLocaleString('pt-BR');

  // Lista de armazéns vinda da API (todos eles, com a contagem completa).
  // Sem ela, cai para o que dá para contar nas unidades carregadas.
  const listaArmazens = armazens.length
    ? armazens.map((a) => ({ nome: a.codigo, total: a.total }))
    : indicadores.porArmazem;
  const totalGeralArmazens = listaArmazens.reduce(
    (soma, a) => soma + a.total,
    0,
  );


  const maiorArmazem = Math.max(1, ...listaArmazens.map((a) => a.total));

  return (
    <main className={estilos.tela} aria-label="Dashboard tridimensional do galpão">
      {/* Visualização 3D: permanece independente dos cards HTML. */}
      <div className={estilos.cena}>
        <Canvas
          shadows
          camera={{
            position: [37, 33, -34],
            fov: 45,
            near: 0.1,
            far: 200,
          }}
          gl={{
            antialias: true,
            alpha: false,
            powerPreference: 'high-performance',
          }}
          dpr={[1, 2]}
          onPointerMissed={() => setCaixaSelecionada(null)}
        >
          <Ambiente
            prateleiras={prateleiras}
            unidades={unidadesERP}
            codigoBusca={codigoBusca}
            modoBusca={modoBusca}
            itensAbaixoMinimo={itensAbaixoMinimo}
            girando={girando}
            foco={foco}
            enderecoSelecionado={caixaSelecionada?.endereco ?? null}
            armazem={armazemAtual}
            onSelecionarCaixa={setCaixaSelecionada}
          />
        </Canvas>
      </div>

      {/* Cards sobrepostos. A camada deixa o mouse livre para orbitar o
          galpão; só os cards e botões recebem cliques. */}
      <div className={estilos.camada} data-painel={caixaSelecionada ? 'aberto' : undefined}>
        <header className={estilos.cabecalho}>
          <div className={estilos.marca}>
            <strong>Inexxa</strong>
            <span>Nexxa EcoSystem</span>
          </div>

          <div>{navegacao}</div>

          <div className={estilos.busca} role="search">
            {/* Alternador entre filtrar por item ou por grupo de item (citg) */}
            <div className={estilos.segmentos}>
              {(['item', 'grupo'] as ModoBusca[]).map((modo) => (
                <button
                  key={modo}
                  type="button"
                  onClick={() => setModoBusca(modo)}
                  aria-pressed={modoBusca === modo}
                >
                  {modo === 'item' ? 'Item' : 'Grupo'}
                </button>
              ))}
            </div>
            <input
              type="search"
              value={codigoBusca}
              onChange={(event) => setCodigoBusca(event.target.value)}
              placeholder={
                modoBusca === 'grupo'
                  ? 'Pesquisar grupo de item...'
                  : 'Pesquisar código do item...'
              }
              aria-label={
                modoBusca === 'grupo'
                  ? 'Pesquisar grupo de item'
                  : 'Pesquisar código do item'
              }
            />
            {resultadoBusca && (
              <span className={estilos.resultado}>
                {numero(resultadoBusca.total)} un. · {numero(resultadoBusca.no3d)} no 3D
              </span>
            )}
            {codigoBusca && (
              <button
                type="button"
                onClick={() => setCodigoBusca('')}
                aria-label="Limpar pesquisa"
                className={estilos.limpar}
              >
                ×
              </button>
            )}
          </div>
        </header>

        <section className={estilos.titulo}>
          <div>
            <h1>{armazemAtual ? `Galpão ${armazemAtual}` : 'Galpão'}</h1>
            <p>Atualização automática · 30s</p>
          </div>
          <dl className={estilos.indicadores}>
            {[
              { rotulo: 'Unidades de gestão', valor: indicadores.totalUnidades, tom: '' },
              { rotulo: 'Itens diferentes', valor: indicadores.totalItens, tom: '' },
              { rotulo: 'Mapeadas no 3D', valor: indicadores.mapeadas, tom: 'ok' },
              {
                rotulo: 'Sem endereço',
                valor: indicadores.semMapeamento,
                tom: indicadores.semMapeamento ? 'atencao' : 'ok',
              },
            ].map((card) => (
              <div key={card.rotulo}>
                <dd>
                  {numero(card.valor)}
                  {card.tom && <i data-tom={card.tom} />}
                </dd>
                <dt>{card.rotulo}</dt>
              </div>
            ))}
          </dl>

          {/* Navegação entre armazéns */}
          {armazens.length > 0 && (
            <nav
              aria-label="Navegação entre armazéns"
              className={`${estilos.segmentos} ${estilos.armazens}`}
            >
              {armazens.map((armazem) => (
                <button
                  key={armazem.codigo}
                  type="button"
                  onClick={() => trocarArmazem(armazem.codigo)}
                  aria-pressed={armazem.codigo === armazemAtual}
                >
                  {armazem.codigo} <b>{numero(armazem.total)}</b>
                </button>
              ))}
            </nav>
          )}
        </section>

        {/* Coluna esquerda */}
        <aside className={`${estilos.vidro} ${estilos.coluna}`} aria-label="Situação do estoque">
          <h2>Estoque</h2>

          <CardEstoque
            titulo="Ocupação"
            situacao={
              indicadores.percentualOcupacao >= 90
                ? 'Quase cheio'
                : indicadores.percentualOcupacao >= 70
                  ? 'Enchendo'
                  : 'Com espaço'
            }
            tom={
              indicadores.percentualOcupacao >= 90
                ? 'critico'
                : indicadores.percentualOcupacao >= 70
                  ? 'atencao'
                  : 'ok'
            }
          >
            <p className={estilos.frase}>
              <b>{numero(indicadores.posicoesOcupadas)}</b> posições ocupadas
            </p>
            <Barra percentual={indicadores.percentualOcupacao} rotulo="Posições ocupadas" />
            <ul className={estilos.linhas}>
              <li>
                <span data-tom="azul">Livres</span>
                <b>{numero(indicadores.posicoesLivres)}</b>
              </li>
              <li>
                <span data-tom="neutro">Capacidade</span>
                <b>{numero(indicadores.capacidadeTotal)}</b>
              </li>
              <li>
                <span data-tom="neutro">Prateleiras</span>
                <b>{numero(prateleiras.length)}</b>
              </li>
            </ul>
          </CardEstoque>

          <CardEstoque
            titulo="Endereçamento"
            situacao={indicadores.semMapeamento ? 'Há unidades a endereçar' : 'Em dia'}
            tom={indicadores.semMapeamento ? 'atencao' : 'ok'}
          >
            <p className={estilos.frase}>
              <b>{numero(indicadores.mapeadas)}</b> unidades com endereço
            </p>
            <Barra percentual={percentualMapeado} rotulo="Estoque mapeado" />
            {indicadores.semMapeamento > 0 && (
              <p className={`${estilos.aviso} ${estilos.avisoAtencao}`}>
                {numero(indicadores.semMapeamento)} unidade(s) precisam de associação a uma
                posição.
              </p>
            )}
          </CardEstoque>

          <CardEstoque
            titulo="Estoque mínimo"
            situacao={itensAbaixoMinimo.size ? 'Repor' : 'Em dia'}
            tom={itensAbaixoMinimo.size ? 'critico' : 'ok'}
          >
            <p
              className={`${estilos.aviso} ${
                itensAbaixoMinimo.size ? estilos.avisoCritico : estilos.avisoOk
              }`}
            >
              {itensAbaixoMinimo.size
                ? `${numero(itensAbaixoMinimo.size)} item(ns) abaixo do estoque mínimo`
                : 'Nenhum item abaixo do mínimo neste armazém.'}
            </p>
            <ul className={`${estilos.linhas} ${estilos.rolavel}`}>
              {listaAbaixoMinimo.map((linha) => (
                <li key={linha.item}>
                  <button
                    type="button"
                    onClick={() => pesquisar('item', linha.item)}
                    title="Pesquisar este item"
                  >
                    <span data-tom="critico">{linha.item}</span>
                    <b>
                      {numero(linha.quantidade)} de {numero(linha.minimo)}
                    </b>
                  </button>
                </li>
              ))}
            </ul>
          </CardEstoque>

          <CardEstoque
            titulo="Grupos de item"
            situacao={`${numero(gruposItem.length)} no armazém`}
            tom="azul"
          >
            <ul className={`${estilos.linhas} ${estilos.rolavel}`}>
              {gruposItem.map((grupo) => (
                <li key={grupo.codigo}>
                  <button
                    type="button"
                    disabled={grupo.codigo === 'SEM GRUPO'}
                    onClick={() => pesquisar('grupo', grupo.codigo)}
                    title="Pesquisar este grupo"
                  >
                    <span>
                      <i style={{ background: grupo.cor }} />
                      {grupo.codigo}
                    </span>
                    <b>{numero(grupo.total)}</b>
                  </button>
                </li>
              ))}
            </ul>
          </CardEstoque>

          <CardEstoque titulo="Resumo do estoque" situacao="Armazém atual" tom="neutro">
            <ul className={estilos.linhas}>
              <li>
                <span data-tom="neutro">Itens distintos</span>
                <b>{numero(indicadores.totalItens)}</b>
              </li>
              <li>
                <span data-tom="neutro">Grupos de item</span>
                <b>{numero(gruposItem.length)}</b>
              </li>
              <li>
                <span data-tom="neutro">Armazéns identificados</span>
                <b>{listaArmazens.length}</b>
              </li>
              <li>
                <span data-tom="neutro">Locais identificados</span>
                <b>{numero(indicadores.capacidadeTotal)}</b>
              </li>
            </ul>
          </CardEstoque>
        </aside>

        {/* Centro livre para o 3D, com o botão de rotação */}
        <div className={estilos.centro}>
          <button
            type="button"
            className={estilos.rotacao}
            onClick={() => setGirando((atual) => !atual)}
            aria-pressed={!girando}
          >
            {girando ? 'Parar rotação' : 'Retomar rotação'}
          </button>
        </div>

        {/* Cards de baixo */}
        <div className={estilos.rodape}>
          <section className={`${estilos.vidro} ${estilos.grafico}`}>
            <h2>Unidades por armazém</h2>
            <p className={estilos.numero}>
              {numero(totalGeralArmazens)} <span>/ unidades</span>
            </p>
            {listaArmazens.length ? (
              <div className={estilos.colunas} data-tipo="trilho">
                {listaArmazens.map((grupo) => (
                  <button
                    key={grupo.nome}
                    type="button"
                    onClick={() => trocarArmazem(grupo.nome)}
                    title="Ver este armazém no 3D"
                    aria-pressed={grupo.nome === armazemAtual}
                  >
                    <b>{numero(grupo.total)}</b>
                    <i>
                      <i style={{ height: `${Math.max(3, (grupo.total / maiorArmazem) * 100)}%` }} />
                    </i>
                    <span>{grupo.nome}</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className={estilos.vazio}>Aguardando dados do ERP...</p>
            )}
          </section>

          <section className={`${estilos.vidro} ${estilos.grafico}`}>
            <h2>Ocupação por prateleira</h2>
            <p className={estilos.numero}>
              {indicadores.percentualOcupacao}%{' '}
              <span>
                {numero(indicadores.posicoesOcupadas)} / {numero(indicadores.capacidadeTotal)}{' '}
                posições ocupadas
              </span>
            </p>
            {indicadores.ocupacaoPorPrateleira.length ? (
              <div className={estilos.prateleiras}>
                {indicadores.ocupacaoPorPrateleira.map((prateleira) => (
                  <button
                    key={`${prateleira.armazem ?? 'todos'}-${prateleira.nome}-${prateleira.inicio}`}
                    type="button"
                    onClick={() => focarPrateleira(prateleira.nome)}
                    title="Ver esta prateleira no 3D"
                    aria-pressed={foco?.nome === prateleira.nome}
                  >
                    <span>{prateleira.rotulo}</span>
                    <i>
                      <i
                        data-tom={
                          prateleira.percentual >= 90
                            ? 'critico'
                            : prateleira.percentual >= 70
                              ? 'atencao'
                              : 'azul'
                        }
                        style={{ width: `${prateleira.percentual}%` }}
                      />
                    </i>
                    <b>
                      {prateleira.ocupadas}/{prateleira.capacidade}
                    </b>
                    <small>
                      {prateleira.percentual}% · {numero(prateleira.livres)} livres
                    </small>
                  </button>
                ))}
              </div>
            ) : (
              <p className={estilos.vazio}>
                Aguardando cadastro das prateleiras e endereços no formato A1-N1-P1.
              </p>
            )}
          </section>
        </div>

        {/* Painel lateral de detalhes da caixa clicada */}
        {caixaSelecionada && (
          <aside className={estilos.painel} aria-label="Detalhes da localização">
            <div className={estilos.painelTopo}>
              <span>Detalhes da localização</span>
              <button
                type="button"
                onClick={() => setCaixaSelecionada(null)}
                aria-label="Fechar detalhes"
              >
                ×
              </button>
            </div>
            <h2>{caixaSelecionada.endereco}</h2>

            {/* Chips de posição (prateleira · nível · posição) */}
            <div className={estilos.chips}>
              {caixaSelecionada.partes.map((parte, indice) => (
                <span key={`${parte}-${indice}`}>{parte}</span>
              ))}
            </div>

            <div className={estilos.ficha}>
              <span>Unidades de gestão</span>
              <strong>{numero(caixaSelecionada.quantidade)}</strong>
              {caixaSelecionada.semPosicao && <span>caixa sem posição no ERP</span>}
              {caixaSelecionada.vazia && <span>posição livre</span>}
            </div>

            {/* Vaga livre: item, grupo e local vêm da unidade de gestão, e aqui
                não há nenhuma. Dizer "não informado" soaria como cadastro
                faltando, quando o endereço existe e só está vazio. */}
            {caixaSelecionada.vazia ? (
              <>
                <h3>Situação</h3>
                <p>
                  Endereço cadastrado e sem nenhuma unidade de gestão no
                  momento.
                </p>
              </>
            ) : (
              <>
                <h3>Código do item</h3>
                <p>
                  {caixaSelecionada.itens.length
                    ? caixaSelecionada.itens.join(' · ')
                    : 'Não informado'}
                </p>

                {/* Grupo(s) de item (citg) com a cor correspondente */}
                <h3>Grupo de item</h3>
                {caixaSelecionada.grupos.length ? (
                  <div className={estilos.chips}>
                    {caixaSelecionada.grupos.map((grupo) => (
                      <span key={grupo}>
                        <i style={{ backgroundColor: corDoGrupo(grupo) }} />
                        {grupo}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p>Não informado</p>
                )}

                <h3>Local (ERP)</h3>
                <p>
                  {caixaSelecionada.locais.length
                    ? caixaSelecionada.locais.join(' · ')
                    : 'Local não informado'}
                </p>
              </>
            )}
          </aside>
        )}

        <footer className={estilos.fonte}>
          Galpão 3D · Dados provenientes do Infor LN / SQL Server
        </footer>
      </div>
    </main>
  );
}

// Card da coluna esquerda, que abre e fecha.
function CardEstoque({
  titulo,
  situacao,
  tom,
  children,
}: {
  titulo: string;
  situacao: string;
  tom: string;
  children: ReactNode;
}) {
  return (
    <details className={estilos.bloco} open>
      <summary>
        <div>
          <h3>{titulo}</h3>
          <span data-tom={tom}>{situacao}</span>
        </div>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
          <path d="M7 10l5 5 5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      {children}
    </details>
  );
}

// Barra de progresso dos cards.
function Barra({ percentual, rotulo }: { percentual: number; rotulo: string }) {
  return (
    <div
      className={estilos.barra}
      role="progressbar"
      aria-label={rotulo}
      aria-valuenow={percentual}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div style={{ width: `${percentual}%` }}>
        <span>{percentual}%</span>
      </div>
    </div>
  );
}