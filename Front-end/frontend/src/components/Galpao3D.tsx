'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Html } from '@react-three/drei';
import { Vector3, type Group, type MeshStandardMaterial } from 'three';
import type { Unidade } from '../services/unidadesService';
import { apiFetch } from '../services/api';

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
}

interface Galpao3DProps {
  unidades: Unidade[];
  // Armazéns disponíveis (botões de navegação) e o selecionado no momento.
  armazens?: { codigo: string; total: number }[];
  armazemAtual?: string | null;
  onSelecionarArmazem?: (codigo: string) => void;
}

type UnidadeERP = Omit<Unidade, 'posicao'> & {
  prateleira?: string | number | null;
  nivel?: string | number | null;
  posicao?: string | number | null;
};

// Por qual campo a busca do cabeçalho filtra: código do item ou grupo (citg).
type ModoBusca = 'item' | 'grupo';

const AZUL_ESTRUTURA = '#4b69a0';
const AZUL_PRATELEIRA = '#486498';
const METAL = '#f7f4f2';
const AMARELO_SEGURANCA = '#212127e0';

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
// Cor de alerta (laranja vivo) para caixas de itens abaixo do estoque mínimo.
const COR_ALERTA = '#ff2200';

// Paleta categórica estável. Cores distinguíveis entre si e legíveis
// sobre o fundo claro do galpão.
const PALETA_GRUPOS = [
  '#4e79a7', '#f28e2b', '#59a14f', '#eb8b8c',
  '#b07aa1', '#76b7b2', '#edc948', '#be777e',
  '#9c6b4f', '#86bcb6', '#5b8ff9', '#d48265',
  '#7262fd', '#2ca02c', '#c17ba0', '#8c6d31',
];

// precisa gerar a cor automaticamente 

// Normaliza o código do grupo (citg) para uma chave estável.
function normalizarGrupo(valor: unknown) {
  return String(valor ?? '').trim().toUpperCase();
}

// Mapeia um código de grupo para uma cor fixa da paleta, por um hash simples
// do código: o mesmo grupo recebe sempre a mesma cor, independentemente de
// quais grupos estão carregados no momento.
function corDoGrupo(codigo: string) {
  const chave = normalizarGrupo(codigo);
  if (!chave) return COR_CAIXA_PADRAO;

  let hash = 0;
  for (let i = 0; i < chave.length; i += 1) {
    hash = (hash * 31 + chave.charCodeAt(i)) >>> 0;
  }

  return PALETA_GRUPOS[hash % PALETA_GRUPOS.length];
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



function enderecoCabeNaPrateleira(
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

  // A coluna (L) define o deslocamento ao longo da prateleira.
  const deslocamentoColuna = (nivel - 1) * obterLarguraVaga(config);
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
}: {
  config: PrateleiraConfig;
  destaque?: boolean;
  // Com uma busca ativa, as prateleiras sem o item ficam translúcidas.
  apagada?: boolean;
}) {
  const {
    nome,
    origemX,
    origemY,
    origemZ,
    qtdNiveis,
    posicoesPorNivel,
    orientacao,
  } = config;

  const larguraVaga = obterLarguraVaga(config);
  const largura = Math.max(posicoesPorNivel, 1) * larguraVaga;
  const altura = Math.max(qtdNiveis, 1) * ALTURA_NIVEL;

  const inicioX = -largura / 2;
  const frenteZ = PROFUNDIDADE_PRATELEIRA / 2;

  const deslocamento =
    (larguraVaga * (Math.max(posicoesPorNivel, 1) - 1)) / 2;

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

  return (
    <group position={posicaoGrupo} rotation={[0, rotacaoY, 0]}>
      {/* Pilares metálicos frontais e traseiros */}
      {Array.from({ length: posicoesPorNivel + 1 }).map((_, i) => {
        const x = inicioX + i * larguraVaga;

        return [-frenteZ, frenteZ].map((z) => (
          <mesh
            key={`${nome}-pilar-${i}-${z}`}
            position={[x, altura / 2, z]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[0.075, altura + 0.12, 0.075]} />
            <meshStandardMaterial
              key={chaveMaterial}
              color={AZUL_ESTRUTURA}
              metalness={0.8}
              roughness={0.3}
              {...materialApagar}
            />
          </mesh>
        ));
      })}

      {/* Níveis e travessas: base (nível 0) + um nível por linha + tábua de cobertura no topo */}
      {Array.from({ length: Math.max(qtdNiveis, 1) + 1 }).map((_, nivel) => {
        // O nível 0 é a base, rente ao chão; os demais sobem de ALTURA_NIVEL em ALTURA_NIVEL.
        const y = nivel * ALTURA_NIVEL;

        return (
          <group key={`${nome}-nivel-${nivel}`}>
            <mesh position={[0, y, 0]} castShadow receiveShadow>
              <boxGeometry
                args={[
                  largura,
                  ESPESSURA_PRATELEIRA,
                  PROFUNDIDADE_PRATELEIRA,
                ]}
              />
              <meshStandardMaterial
                key={chaveMaterial}
                color={AZUL_PRATELEIRA}
                metalness={0.72}
                roughness={0.35}
                {...materialApagar}
              />
            </mesh>

            {/* A base (nível 0) não tem travessa nem reforço: ficariam abaixo do piso. */}
            {nivel > 0 && (
              <>
            {[-frenteZ, frenteZ].map((z) => (
              <mesh
                key={`${nome}-travessa-${nivel}-${z}`}
                position={[0, y - 0.12, z]}
                castShadow
              >
                <boxGeometry args={[largura, 0.055, 0.055]} />
                <meshStandardMaterial
                  key={chaveMaterial}
                  color={METAL}
                  metalness={0.78}
                  roughness={0.3}
                  {...materialApagar}
                />
              </mesh>
            ))}

            {/* Reforço diagonal traseiro: fica no lado +z da prateleira, que é o
                lado voltado para a parede (oposto à câmera inicial), então não
                atravessa as caixas vistas pela frente. */}
            <mesh
              position={[0, y - 0.3, frenteZ - 0.025]}
              rotation={[
                0,
                0,
                nivel % 2 === 0 ? 0.22 : -0.22,
              ]}
            >
              <boxGeometry args={[largura * 0.72, 0.035, 0.035]} />
              <meshStandardMaterial
                key={chaveMaterial}
                color={AZUL_ESTRUTURA}
                metalness={0.75}
                roughness={0.32}
                {...materialApagar}
              />
            </mesh>
              </>
            )}
          </group>
        );
      })}

      {/* Travessas amarelas superiores */}
      {[-frenteZ, frenteZ].map((z) => (
        <mesh
          key={`${nome}-topo-${z}`}
          position={[0, altura + 0.055, z]}
          castShadow
        >
          <boxGeometry args={[largura + 0.08, 0.07, 0.07]} />
          <meshStandardMaterial
            key={chaveMaterial}
            color={AZUL_ESTRUTURA}
            metalness={0.48}
            roughness={0.35}
            {...materialApagar}
          />
        </mesh>
      ))}

      {/* Plaquinha de identificação: usa o mesmo nome cadastrado no Excel */}
      <mesh position={[0, altura + 0.3, 0]} castShadow>
        <boxGeometry args={[0.05, 0.5, 0.05]} />
        <meshStandardMaterial
          key={chaveMaterial}
          color={METAL}
          metalness={0.7}
          roughness={0.35}
          {...materialApagar}
        />
      </mesh>

      <Html
        position={[0, altura + 0.85, 0]}
        center
        distanceFactor={10}
        zIndexRange={[40, 0]}
        style={{
          pointerEvents: 'none',
          whiteSpace: 'nowrap',
          // A etiqueta acompanha o "apagar" da prateleira.
          opacity: apagada ? 0.25 : 1,
          transition: 'opacity 200ms ease',
        }}
      >
        <div
          style={{
            minWidth: '44px',
            padding: '6px 14px',
            borderRadius: '8px',
            border: `2px solid ${METAL}`,
            background: destaque ? METAL : 'rgba(12, 20, 36, 0.94)',
            color: destaque ? '#0c1424' : '#ffffff',
            boxShadow: destaque
              ? '0 0 16px rgba(223, 143, 63, 0.75)'
              : '0 4px 12px rgba(8, 15, 30, 0.4)',
            fontSize: '22px',
            fontWeight: 800,
            letterSpacing: '0.08em',
            lineHeight: 1,
            textAlign: 'center',
            transform: destaque ? 'scale(1.15)' : 'scale(1)',
            transition: 'transform 200ms ease, background 200ms ease',
          }}
        >
          {nome}
        </div>
      </Html>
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

      // A prateleira do ERP precisa corresponder ao nome cadastrado no Excel.
      const configPrateleira = prateleiras.find(
        (item) => item.nome.trim().toUpperCase() === enderecoERP.nomePrateleira,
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

const ZONA_X_INICIO = 15.5;
const ZONA_Z_INICIO = -13.5;
const ZONA_COLUNAS = 5;
const ZONA_Z_FIM = 13;
const ZONA_PASSO_X = LARGURA_VAGA;
const ZONA_PASSO_Z = PROFUNDIDADE_CAIXA + 0.4;
const ZONA_MARGEM = 0.35;
const ZONA_COR = '#d99a00';
const NIVEL_DO_CHAO = -0.05;


// limite sem posiçao para nao sobrecarregar, armazéms com mais de 4.000
const LIMITE_SEM_POSICAO = 30;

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

        const configPrateleira = prateleiras.find(
          (item) => item.nome.trim().toUpperCase() === enderecoERP.nomePrateleira,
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
      <Html
        position={[centroX, 1.6, zMin]}
        center
        distanceFactor={10}
        zIndexRange={[40, 0]}
        style={{ pointerEvents: 'none', whiteSpace: 'nowrap' }}
      >
        <div
          style={{
            background: 'rgba(12, 20, 36, 0.94)',
            border: `2px solid ${ZONA_COR}`,
            borderRadius: '8px',
            padding: '6px 14px',
            color: '#ffffff',
            textAlign: 'center',
            boxShadow: '0 4px 12px rgba(8, 15, 30, 0.4)',
          }}
        >
          <div
            style={{
              fontSize: '12px',
              fontWeight: 800,
              letterSpacing: '0.12em',
              color: '#f5b86a',
            }}
          >
            SEM POSIÇÃO NO ERP
          </div>
          <div style={{ fontSize: '14px', fontWeight: 700 }}>
            {semPosicao.length.toLocaleString('pt-BR')} unidades de gestão ·{' '}
            {itensDistintos.toLocaleString('pt-BR')} itens
          </div>
          {ocultas > 0 && (
            <div style={{ fontSize: '11px', color: '#cbd5e1', marginTop: '2px' }}>
              Mostrando {visiveis.length.toLocaleString('pt-BR')} · +
              {ocultas.toLocaleString('pt-BR')} não desenhadas
            </div>
          )}
        </div>
      </Html>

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
      ? '#3bd6c6'
      : alertaAtivo
        ? COR_ALERTA
        : corGrupo;
  const corEmissao = destacada
    ? '#ff2a2a'
    : selecionada
      ? '#2fd6c6'
      : alertaAtivo
        ? '#ff7a1a'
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
          distanceFactor={10}
          zIndexRange={[100, 0]}
          style={{
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          <style>{`
            @keyframes cartaoEntrada {
              from { opacity: 0; transform: translateY(8px) scale(0.94); }
              to   { opacity: 1; transform: translateY(0) scale(1); }
            }
          `}</style>

          <div
            style={{
              position: 'relative',
              minWidth: '150px',
              overflow: 'hidden',
              borderRadius: '12px',
              border: '1px solid #31415c',
              background: 'rgba(12, 16, 24, 0.94)',
              boxShadow: '0 10px 28px rgba(8, 15, 30, 0.45)',
              backdropFilter: 'blur(6px)',
              color: '#ffffff',
              textAlign: 'center',
              animation: 'cartaoEntrada 160ms ease-out',
            }}
          >
            {/* Faixa de destaque na cor do grupo (ou vermelho durante a busca) */}
            <div
              style={{
                height: '4px',
                background: destacada
                  ? 'linear-gradient(90deg, #e11d1d, #ff6b6b)'
                  : alerta
                    ? 'linear-gradient(90deg, #ff6a00, #ff9d3c)'
                    : `linear-gradient(90deg, ${corGrupo}, ${escurecer(corGrupo, 0.25)})`,
              }}
            />

            <div style={{ padding: '10px 16px 12px' }}>
              {/* Posição (prateleira · nível · posição) */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  gap: '5px',
                  marginBottom: '8px',
                }}
              >
                {(rotulo ?? endereco.split('-')).map((parte, indice) => (
                  <span
                    key={`${parte}-${indice}`}
                    style={{
                      padding: '2px 8px',
                      borderRadius: '999px',
                      border: '1px solid #2F6BC9',
                      background: 'rgba(47, 107, 201, 0.18)',
                      color: '#bcd3f7',
                      fontSize: '11px',
                      fontWeight: 700,
                      letterSpacing: '0.04em',
                    }}
                  >
                    {parte}
                  </span>
                ))}
              </div>

             {/* Alerta de estoque mínimo */}
{alerta && (
  <div style={{ marginBottom: '8px' }}>
    <div
      style={{
        display: 'inline-block',
        padding: '2px 10px',
        borderRadius: '999px',
        background: 'rgba(255, 106, 0, 0.18)',
        border: '1px solid rgba(255, 106, 0, 0.65)',
        color: '#ff9d3c',
        fontSize: '11px',
        fontWeight: 800,
        letterSpacing: '0.04em',
      }}
    >
      ⚠ Abaixo do mínimo
    </div>

    {itensEmAlerta.length > 0 && (
      <select
        style={{
          marginTop: '6px',
          width: 'auto',
          padding: '3px 8px',
          borderRadius: '4px',
          background: '#141f33',
          color: '#ffd4a8',
          border: '1px solid rgba(255, 106, 0, 0.5)',
          fontSize: '11px',
          fontWeight: 700,
        }}
      >
        {itensEmAlerta.map((it) => (
          <option key={it} value={it}>
            {it}
          </option>
        ))}
      </select>
    )}
  </div>
)}

              {/* Grupo de item (citg): bolinha com a cor + código */}
              {grupos.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    gap: '6px',
                    marginBottom: '8px',
                    fontSize: '11px',
                    fontWeight: 700,
                    color: '#cbd5e1',
                  }}
                >
                  <span
                    style={{
                      width: '10px',
                      height: '10px',
                      borderRadius: '3px',
                      background: corGrupo,
                      display: 'inline-block',
                    }}
                  />
                  {grupos.length === 1
                    ? `Grupo ${grupos[0]}`
                    : `${grupos.length} grupos (misto)`}
                </div>
              )}

              {/* Local cadastrado no ERP (loca) */}
              <div
                style={{
                  display: 'inline-block',
                  maxWidth: '230px',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  padding: '2px 10px',
                  borderRadius: '6px',
                  background: 'rgba(223, 143, 63, 0.16)',
                  color: '#f5b86a',
                  fontSize: '12px',
                  fontWeight: 700,
                }}
              >
                {locais.length === 0
                  ? 'Local não informado'
                  : locais.length <= 2
                    ? locais.join(' · ')
                    : `${locais.slice(0, 2).join(' · ')} +${locais.length - 2}`}
              </div>

              {/* Quantidade de unidades de gestão */}
              <div
                style={{
                  marginTop: '8px',
                  fontSize: '30px',
                  lineHeight: 1,
                  fontWeight: 800,
                  color: '#ffffff',
                }}
              >
                {quantidade.toLocaleString('pt-BR')}
              </div>

              <div
                style={{
                  marginTop: '3px',
                  fontSize: '10px',
                  fontWeight: 600,
                  letterSpacing: '0.12em',
                  textTransform: 'uppercase',
                  color: '#94a3b8',
                }}
              >
                unidades de gestão
              </div>
            </div>
          </div>
        </Html>
      )}
    </group>
  );
}


function Galpao() {
  return (
    <group>
      {/* Piso industrial */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.08, 0]}
        receiveShadow
      >
        <planeGeometry args={[34, 30]} />
        <meshStandardMaterial
          color="#C5CFDB"
          roughness={0.88}
          metalness={0.08}
        />
      </mesh>

      {/* Parede traseira */}
      <mesh position={[0, 4, 14.9]} receiveShadow>
        <boxGeometry args={[34, 8, 0.22]} />
        <meshStandardMaterial
          color="#EEF2F6"
          roughness={0.72}
          metalness={0.12}
          transparent
          opacity={0.58}
        />
      </mesh>

      {/* Parede esquerda */}
      <mesh position={[-17, 4, 0]} receiveShadow>
        <boxGeometry args={[0.22, 8, 30]} />
        <meshStandardMaterial
          color="#EEF2F6"
          roughness={0.72}
          transparent
          opacity={0.58}
        />
      </mesh>

      {/* Parede direita */}
      <mesh position={[17, 4, 0]}>
        <boxGeometry args={[0.22, 8, 30]} />
        <meshStandardMaterial
          color="#EEF2F6"
          transparent
          opacity={0.28}
          roughness={0.72}
        />
      </mesh>

      {/* Malha técnica do piso */}
      <gridHelper
        args={[34, 34, '#9FB0C7', '#9FB0C7']}
        position={[0, -0.065, 0]}
      />

      {/* Demarcações industriais */}
      {[-10, -5, 0, 5, 10].map((z) => (
        <mesh
          key={`faixa-z-${z}`}
          position={[0, -0.045, z]}
        >
          <boxGeometry args={[32, 0.018, 0.055]} />
          <meshStandardMaterial
            color={AMARELO_SEGURANCA}
            emissive="#545447"
            emissiveIntensity={0.12}
          />
        </mesh>
      ))}

      {[-12, -7, -2, 3, 8, 13].map((x) => (
        <mesh
          key={`faixa-x-${x}`}
          position={[x, -0.044, 0]}
        >
          <boxGeometry args={[0.055, 0.018, 26]} />
          <meshStandardMaterial
            color={AMARELO_SEGURANCA}
            emissive="#5b4300"
            emissiveIntensity={0.12}
          />
        </mesh>
      ))}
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



function Ambiente({
  prateleiras,
  unidades,
  codigoBusca,
  modoBusca,
  itensAbaixoMinimo,
  girando,
  foco,
  enderecoSelecionado,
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

      const prateleira = prateleiras.find(
        (p) => p.nome.trim().toUpperCase() === endereco.nomePrateleira,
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
      <color attach="background" args={['#e9e3e3']} />
      <fog attach="fog" args={['#0a0f1a', 42, 78]} />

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

      <Galpao />

      {/* Prateleiras vindas do Excel */}
      {prateleiras.map((prateleira) => (
        <Prateleira
          key={prateleira.nome}
          config={prateleira}
          destaque={foco?.nome === prateleira.nome}
          apagada={
            prateleirasComItem !== null &&
            !prateleirasComItem.has(prateleira.nome)
          }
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

      {/* Câmera e controles */}
      <FocoCamera foco={foco} prateleiras={prateleiras} />
      <OrbitControls
        makeDefault
        target={[0, 1.7, 0]}
        minDistance={7}
        maxDistance={52}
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
              return !alvo || !dono || dono === alvo;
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

      const prateleira = prateleiras.find(
        (p) => p.nome.trim().toUpperCase() === enderecoERP.nomePrateleira,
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
      const enderecos =
        enderecosOcupadosPorPrateleira.get(prateleira.nome) ?? new Set<string>();
      enderecos.add(`${enderecoERP.nivel}-P${enderecoERP.posicao}`);
      enderecosOcupadosPorPrateleira.set(prateleira.nome, enderecos);
    });

    const ocupacaoPorPrateleira = prateleiras.map((prateleira) => {
      const capacidade =
        Math.max(0, prateleira.qtdNiveis) *
        Math.max(0, prateleira.posicoesPorNivel);
      const ocupadas =
        enderecosOcupadosPorPrateleira.get(prateleira.nome)?.size ?? 0;
      const livres = Math.max(0, capacidade - ocupadas);

      return {
        nome: prateleira.nome,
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
      const prateleira = prateleiras.find(
        (p) => p.nome.trim().toUpperCase() === endereco.nomePrateleira,
      );
      return (
        !!prateleira &&
        enderecoCabeNaPrateleira(prateleira, endereco.nivel, endereco.posicao)
      );
    });

    return { total: encontradas.length, no3d: no3d.length };
  }, [codigoBusca, modoBusca, unidadesERP, prateleiras]);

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


  return (
    <main
      className="relative h-screen w-screen overflow-hidden bg-[#0a0f1a] text-white"
      aria-label="Dashboard tridimensional do galpão"
    >
      {/* Visualização 3D: permanece independente dos cards HTML. */}
      <div className="absolute inset-0">
        <Canvas
          shadows
          camera={{
            position: [22, 18, -20],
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
            onSelecionarCaixa={setCaixaSelecionada}
          />
        </Canvas>
      </div>

      {/* Camada do dashboard. pointer-events-none mantém o mouse livre
          para orbitar o galpão; os cards reativam os eventos. */}
      <div className="pointer-events-none absolute inset-0 z-10 flex flex-col">
        <header className="pointer-events-auto flex min-h-[58px] flex-wrap items-center justify-between gap-3 border-b border-black bg-black px-4 py-2 shadow-lg backdrop-blur-md">
          <div>
  <p
    className="text-[26px] uppercase leading-none tracking-[0.04em] text-slate-100 "
    style={{ fontFamily: "'Anton', sans-serif" }}
  >
    PROTECTA
  </p>
  <p className="text-[10px] uppercase tracking-[0.3em] text-slate-200">
    Proteção a toda Prova
  </p>
</div>

          <div className="flex min-w-[260px] flex-1 max-w-[400px] items-center gap-2 rounded-lg border border-[#31415c] bg-[#141f33] px-2 py-1.5">
            {/* Alternador entre filtrar por item ou por grupo de item (citg) */}
            <div className="flex shrink-0 overflow-hidden rounded-md border border-[#31415c]">
              {(['item', 'grupo'] as ModoBusca[]).map((modo) => (
                <button
                  key={modo}
                  type="button"
                  onClick={() => setModoBusca(modo)}
                  aria-pressed={modoBusca === modo}
                  className={`px-2 py-0.5 text-[15px] font-semibold transition ${
                    modoBusca === modo
                      ? 'bg-blue-500/30 text-white'
                      : 'text-slate-300 hover:bg-white/5'
                  }`}
                >
                  {modo === 'item' ? 'Item' : 'Grupo'}
                </button>
              ))}
            </div>
            <span className="text-slate-100">⌕</span>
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
              className="w-full min-w-0 bg-transparent text-15px text-white outline-none placeholder:text-slate-100"
            />
            {resultadoBusca && (
              <span className="shrink-0 text-[8px] text-slate-400">
                {resultadoBusca.total} un. · {resultadoBusca.no3d} no 3D
              </span>
            )}
            {codigoBusca && (
              <button
                type="button"
                onClick={() => setCodigoBusca('')}
                aria-label="Limpar pesquisa"
                className="shrink-0 rounded px-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
              >
                ×
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: 'UNIDADES DE GESTÃO', value: numero(indicadores.totalUnidades), color: 'text-white' },
              { label: 'ITENS DIFERENTES', value: numero(indicadores.totalItens), color: 'text-white' },
              { label: 'MAPEADAS NO 3D', value: numero(indicadores.mapeadas), color: 'text-emerald-400' },
              { label: 'SEM ENDEREÇO', value: numero(indicadores.semMapeamento), color: indicadores.semMapeamento ? 'text-amber-300' : 'text-emerald-400' },
            ].map((card) => (
              <div key={card.label} className="min-w-[112px] rounded-lg border border-[#263650] bg-[#141f33]/95 px-3 py-1.5">
                <p className="text-[10px] font-semibold tracking-wider text-slate-300">{card.label}</p>
                <p className={`mt-0.5 text-lg font-bold tabular-nums ${card.color}`}>{card.value}</p>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <div className="rounded-md border border-[#31415c] bg-[#17243a] px-3 py-1.5 text-[15px] text-slate-300">
              Atualização automática · 30s
            </div>
            <button
              type="button"
              onClick={() => setGirando((atual) => !atual)}
              aria-pressed={!girando}
              className="rounded-md border border-[#31415c] bg-[#17243a] px-3 py-1.5 text-[15px] font-semibold text-slate-200 transition hover:bg-[#1f3150]"
            >
              {girando ? '⏸ Parar rotação' : ' Retomar rotação'}
            </button>
          </div>
        </header>

        {/* Navegação entre armazéns */}
        {armazens.length > 0 && (
          <nav
            aria-label="Navegação entre armazéns"
            className="pointer-events-auto flex items-center gap-2 overflow-x-auto border-b border-[#26344d] bg-[#0c1424]/90 px-4 py-1.5 backdrop-blur-md"
          >
            <span className="shrink-0 text-[15px] font-bold tracking-[0.15em] text-slate-100">
              ARMAZÉM
            </span>
            {armazens.map((armazem) => {
              const selecionado = armazem.codigo === armazemAtual;
              return (
                <button
                  key={armazem.codigo}
                  type="button"
                  onClick={() => trocarArmazem(armazem.codigo)}
                  aria-pressed={selecionado}
                  className={`flex shrink-0 items-center gap-2 rounded-md border px-3 py-1 text-[11px] font-semibold transition ${
                    selecionado
                      ? 'border-blue-400/70 bg-blue-500/20 text-white'
                      : 'border-[#31415c] bg-[#17243a] text-slate-300 hover:bg-[#1f3150]'
                  }`}
                >
                  {armazem.codigo}
                  <span className="rounded bg-black/25 px-1.5 py-0.5 text-[15px] font-bold tabular-nums text-slate-300">
                    {numero(armazem.total)}
                  </span>
                </button>
              );
            })}
          </nav>
        )}

        <div className="flex min-h-0 flex-1 justify-between gap-3 p-3">
          <aside className="pointer-events-auto hidden w-[205px] shrink-0 flex-col gap-3 overflow-y-auto lg:flex">
            <section className="rounded-xl border border-[#263650] bg-[#111c2e]/95 p-3 shadow-xl backdrop-blur-md">
              <h2 className="text-[13px] font-bold tracking-[0.15em] text-slate-100">UNIDADES POR ARMAZÉM</h2>
              <div className="mt-3 space-y-3">
                {listaArmazens.length ? listaArmazens.slice(0, 6).map((grupo, index) => {
                  const percentual = totalGeralArmazens
                    ? (grupo.total / totalGeralArmazens) * 100
                    : 0;
                  const cores = ['#3b82f6', '#10b981', '#f59e0b', '#a78bfa', '#06b6d4', '#f97316'];
                  const selecionado = grupo.nome === armazemAtual;
                  return (
                    <button
                      key={grupo.nome}
                      type="button"
                      onClick={() => trocarArmazem(grupo.nome)}
                      title="Ver este armazém no 3D"
                      className={`block w-full cursor-pointer rounded-md px-1.5 py-1 text-left transition hover:bg-white/5 ${
                        selecionado ? 'bg-blue-500/15 ring-1 ring-blue-400/60' : ''
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
                        <span className="truncate text-slate-300">{grupo.nome}</span>
                        <span className="shrink-0 font-semibold text-slate-100">{numero(grupo.total)}</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-slate-700/70">
                        <div className="h-full rounded-full" style={{ width: `${percentual}%`, backgroundColor: cores[index % cores.length] }} />
                      </div>
                    </button>
                  );
                }) : <p className="text-[10px] text-slate-500">Aguardando dados do ERP...</p>}
              </div>
            </section>

            <section className="rounded-xl border border-[#263650] bg-[#111c2e]/95 p-3 shadow-xl backdrop-blur-md">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[13px] font-bold tracking-[0.15em] text-slate-100">OCUPAÇÃO POR PRATELEIRA</h2>
                <span className="text-[15px] font-bold text-blue-100">{indicadores.percentualOcupacao}%</span>
              </div>
              <div className="mt-2 flex items-center justify-between text-[12px]">
                <span className="text-slate-100">Posições ocupadas</span>
                <strong className="text-slate-50">{numero(indicadores.posicoesOcupadas)} / {numero(indicadores.capacidadeTotal)}</strong>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-700/70">
                <div className="h-full rounded-full bg-red-500" style={{ width: `${indicadores.percentualOcupacao}%` }} />
              </div>
              <div className="mt-3 max-h-52 space-y-2 overflow-y-auto pr-1">
                {indicadores.ocupacaoPorPrateleira.length ? indicadores.ocupacaoPorPrateleira.map((prateleira) => (
                  <button
                    key={prateleira.nome}
                    type="button"
                    onClick={() => focarPrateleira(prateleira.nome)}
                    title="Ver esta prateleira no 3D"
                    className={`block w-full cursor-pointer rounded-md px-1.5 py-1 text-left transition hover:bg-white/5 ${
                      foco?.nome === prateleira.nome ? 'bg-blue-500/15 ring-1 ring-blue-400/60' : ''
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between gap-2 text-[12px]">
                      <span className="truncate text-slate-300">{prateleira.nome}</span>
                      <span className="shrink-0 text-slate-300">{prateleira.ocupadas}/{prateleira.capacidade}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-700/70">
                      <div
                        className={`h-full rounded-full ${prateleira.percentual >= 90 ? 'bg-rose-400' : prateleira.percentual >= 70 ? 'bg-amber-400' : 'bg-emerald-400'}`}
                        style={{ width: `${prateleira.percentual}%` }}
                      />
                    </div>
                    <p className="mt-0.5 text-right text-[8px] text-slate-500">{prateleira.percentual}% · {numero(prateleira.livres)} livres</p>
                  </button>
                )) : (
                  <p className="text-[9px] leading-relaxed text-slate-500">Aguardando cadastro das prateleiras e endereços no formato A1-N1-P1.</p>
                )}
              </div>
            </section>

            <section className="rounded-xl border border-[#263650] bg-[#111c2e]/95 p-3 shadow-xl backdrop-blur-md">
              <h2 className="text-[15px] font-bold tracking-[0.15em] text-slate-100">RESUMO DO ESTOQUE</h2>
              <div className="mt-3 space-y-2">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-slate-100">Itens distintos</span>
                  <strong>{numero(indicadores.totalItens)}</strong>
                </div>
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-slate-100">Grupos de item</span>
                  <strong>{numero(gruposItem.length)}</strong>
                </div>
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-slate-100">Armazéns identificados</span>
                  <strong>{listaArmazens.length}</strong>
                </div>
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-slate-100">Locais Identificados</span>
                  <strong>{indicadores.capacidadeTotal}</strong>
                </div>
              </div>
            </section>
          </aside>
          <div className="flex-1" aria-hidden="true" />

          <aside className="pointer-events-auto hidden w-[215px] shrink-0 flex-col gap-3 overflow-y-auto lg:flex">
            <section className="rounded-xl border border-[#263650] bg-[#111c2e]/95 p-3 shadow-xl backdrop-blur-md">
              <h2 className="text-[13px] font-bold tracking-[0.15em] text-slate-100">MAPEAMENTO DO ESTOQUE</h2>
              <div className="mt-3 flex items-center gap-3">
                <div className="relative flex h-[88px] w-[88px] shrink-0 items-center justify-center rounded-full" style={{ background: `conic-gradient(#10b981 ${percentualMapeado}%, #334155 0)` }}>
                  <div className="flex h-[66px] w-[66px] flex-col items-center justify-center rounded-full bg-[#111c2e]">
                    <strong className="text-xl tabular-nums">{percentualMapeado}%</strong>
                    <span className="text-[8px] text-slate-500">mapeado</span>
                  </div>
                </div>
                <div className="min-w-0 space-y-2 text-[12px]">
                  <div><p className="text-slate-200">Com Endereço</p><strong className="text-emerald-400">{numero(indicadores.mapeadas)}</strong></div>
                  <div><p className="text-slate-">Sem Endereço</p><strong className="text-amber-300">{numero(indicadores.semMapeamento)}</strong></div>
                </div>
              </div>
              <p className="mt-3 text-[9px] leading-relaxed text-slate-500"></p>
            </section>

            <section className="rounded-xl border border-[#263650] bg-[#111c2e]/95 p-3 shadow-xl backdrop-blur-md">
              <h2 className="text-[15px] font-bold tracking-[0.15em] text-slate-100">ATENÇÃO</h2>
              <div className="mt-3 space-y-3">
                <div className="flex gap-2">
                  <span className="mt-0.5 text-amber-500">●</span>
                  <div><p className="text-[15px] font-medium text-slate-200">Unidades sem posição 3D</p><p className="text-[14px] text-slate-100">{numero(indicadores.semMapeamento)} unidade(s) precisam de associação a uma posição.</p></div>
                </div>
                <div className="flex gap-2">
                   <span className={`mt-0.5 ${itensAbaixoMinimo.size ? 'text-orange-500' : 'text-emerald-400'}`}>●</span>      
                      <p className="text-[15px] font-medium text-slate-200">Itens abaixo do estoque mínimo</p>
                   <p className="text-[14px] text-slate-100">
                    {itensAbaixoMinimo.size
                           ? `${numero(itensAbaixoMinimo.size)} item(ns) estão abaixo do estoque mínimo.`
                  :  'Nenhum item abaixo do mínimo neste armazém.'}
                       </p>
                       </div>
                   </div>
            </section>
          </aside>
        </div>

        {/* Painel lateral de detalhes da caixa clicada */}
        {caixaSelecionada && (
          <div className="pointer-events-auto absolute right-3 top-24 z-30 w-[300px] max-w-[85vw] overflow-hidden rounded-2xl border border-[#2a3a57] bg-[#0c1424]/95 shadow-2xl backdrop-blur-md">
            <div
              className={`h-1 w-full ${
                caixaSelecionada.semPosicao ? 'bg-amber-400' : 'bg-teal-400'
              }`}
            />
            <div className="flex items-start justify-between gap-2 px-4 pt-3">
              <div>
                <p className="text-[11px] font-bold tracking-[0.18em] text-slate-400">
                  DETALHES DA LOCALIZAÇÃO
                </p>
                <p className="mt-1 text-lg font-extrabold leading-tight text-white">
                  {caixaSelecionada.endereco}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCaixaSelecionada(null)}
                aria-label="Fechar detalhes"
                className="shrink-0 rounded-md px-2 py-0.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
              >
                ×
              </button>
            </div>

            {/* Chips de posição (prateleira · nível · posição) */}
            <div className="flex flex-wrap gap-1.5 px-4 pt-3">
              {caixaSelecionada.partes.map((parte, indice) => (
                <span
                  key={`${parte}-${indice}`}
                  className="rounded-full border border-blue-500/40 bg-blue-500/15 px-2 py-0.5 text-[15px] font-bold tracking-wide text-blue-200"
                >
                  {parte}
                </span>
              ))}
            </div>

            <div className="mt-3 space-y-3 px-4 pb-4">
              {/* Código(s) do item */}
              <div>
                <p className="text-[12px] font-bold tracking-[0.15em] text-slate-400">
                  CÓDIGO DO ITEM
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-100">
                  {caixaSelecionada.itens.length
                    ? caixaSelecionada.itens.join(' · ')
                    : 'Não informado'}
                </p>
              </div>

              {/* Grupo(s) de item (citg) com a cor correspondente */}
              <div>
                <p className="text-[12px] font-bold tracking-[0.15em] text-slate-400">
                  GRUPO DE ITEM
                </p>
                {caixaSelecionada.grupos.length ? (
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {caixaSelecionada.grupos.map((grupo) => (
                      <span
                        key={grupo}
                        className="flex items-center gap-1.5 rounded-full border border-[#2a3a57] bg-[#141f33]/80 px-2 py-0.5 text-[11px] font-semibold text-slate-100"
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-sm ring-1 ring-black/30"
                          style={{ backgroundColor: corDoGrupo(grupo) }}
                        />
                        {grupo}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-xs font-medium text-slate-500">Não informado</p>
                )}
              </div>

              {/* Local cadastrado no ERP (loca) */}
              <div>
                <p className="text-[12px] font-bold tracking-[0.15em] text-slate-400">
                  LOCAL (ERP)
                </p>
                <p className="mt-1 text-12xp font-bold text-amber-300">
                  {caixaSelecionada.locais.length
                    ? caixaSelecionada.locais.join(' · ')
                    : 'Local não informado'}
                </p>
              </div>

              {/* Quantidade de unidades de gestão */}
              <div className="rounded-xl border border-[#263650] bg-[#141f33]/80 px-3 py-2">
                <p className="text-[9px] font-bold tracking-[0.15em] text-slate-400">
                  UNIDADES DE GESTÃO
                </p>
                <p className="mt-0.5 text-3xl font-extrabold tabular-nums text-white">
                  {numero(caixaSelecionada.quantidade)}
                </p>
                <p className="text-[12px] text-slate-500">
                  {caixaSelecionada.semPosicao
                    ? 'caixa sem posição no ERP'
                    : ''}
                </p>
              </div>
            </div>
          </div>
        )}

        <footer className="pointer-events-auto flex min-h-8 items-center justify-center border-t border-[#26344d] bg-[#0c1424]/90 px-3 text-[9px] text-slate-100 backdrop-blur-md">
          <span className="mr-2 inline-block h-2 w-2 rounded-full bg-emerald-400" />
          Galpão 3D · Dados provenientes do Infor LN / SQL Server
        </footer>
      </div>
    </main>
  );
}