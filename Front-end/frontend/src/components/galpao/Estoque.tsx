'use client';

import { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import type { Group, MeshStandardMaterial } from 'three';
import estilos from '../Galpao3D.module.css';
import {
  ALTURA_CAIXA,
  ALTURA_NIVEL,
  calcularCoordenadasCaixa,
  comprimentoPrateleira,
  ESPESSURA_PRATELEIRA,
  FOLGA_CAIXA,
  LARGURA_CAIXA,
  localizarUnidade,
  normalizarBusca,
  obterLarguraVaga,
  PROFUNDIDADE_CAIXA,
  PROFUNDIDADE_PRATELEIRA,
  type CaixaDetalhe,
  type ModoBusca,
  type PrateleiraConfig,
  type UnidadeERP,
} from './regras';
import { paraMetros, ZONA_SEM_ENDERECO, type Planta } from './planta';
import {
  CORES,
  corDaPosicao,
  escurecer,
  normalizarGrupo,
  OPACIDADE_APAGADA,
} from './tema';

// `key` + estas props recriam o material ao apagar/acender durante a busca.
function materialApagar(apagada: boolean) {
  return {
    transparent: apagada,
    opacity: apagada ? OPACIDADE_APAGADA : 1,
    depthWrite: !apagada,
  };
}

/* ===================== PRATELEIRAS ===================== */

export function Prateleira({
  config,
  destaque = false,
  apagada = false,
}: {
  config: PrateleiraConfig;
  destaque?: boolean;
  apagada?: boolean;
}) {
  const colunas = Math.max(config.posicoesPorNivel, 1);
  const linhas = Math.max(config.qtdNiveis, 1);
  const larguraVaga = obterLarguraVaga(config);
  const largura = comprimentoPrateleira(config);
  const altura = linhas * ALTURA_NIVEL;
  const frente = PROFUNDIDADE_PRATELEIRA / 2;
  const meio = (larguraVaga * (colunas - 1)) / 2;
  const vertical = config.orientacao === 'vertical';
  const material = materialApagar(apagada);
  const chave = apagada ? 'apagada' : 'solida';

  return (
    <group
      position={
        vertical
          ? [config.origemX, config.origemY, config.origemZ + meio]
          : [config.origemX + meio, config.origemY, config.origemZ]
      }
      rotation={[0, vertical ? -Math.PI / 2 : 0, 0]}
    >
      {/* Montantes claros e finos, que passam um pouco da última carga */}
      {Array.from({ length: colunas + 1 }).map((_, i) =>
        [-frente, frente].map((z) => (
          <mesh
            key={`montante-${i}-${z}`}
            position={[-largura / 2 + i * larguraVaga, (altura + 0.35) / 2, z]}
            castShadow
          >
            <boxGeometry args={[0.07, altura + 0.35, 0.07]} />
            <meshStandardMaterial key={chave} color={CORES.metal} roughness={0.6} {...material} />
          </mesh>
        )),
      )}

      {/* Longarinas azuis e tampo claro de cada nível */}
      {Array.from({ length: linhas }).map((_, nivel) => (
        <group key={`nivel-${nivel}`} position={[0, nivel * ALTURA_NIVEL, 0]}>
          <mesh receiveShadow>
            <boxGeometry args={[largura, ESPESSURA_PRATELEIRA * 0.6, PROFUNDIDADE_PRATELEIRA]} />
            <meshStandardMaterial key={chave} color={CORES.branco} roughness={0.8} {...material} />
          </mesh>
          {nivel > 0 &&
            [-frente, frente].map((z) => (
              <mesh key={z} position={[0, -0.03, z]}>
                <boxGeometry args={[largura, 0.11, 0.06]} />
                <meshStandardMaterial
                  key={chave}
                  color={destaque ? CORES.azulEscuro : CORES.azul}
                  roughness={0.55}
                  {...material}
                />
              </mesh>
            ))}
        </group>
      ))}
    </group>
  );
}

/* ===================== CAIXAS ENDEREÇADAS ===================== */

type PropsCaixas = {
  unidades: UnidadeERP[];
  prateleiras: PrateleiraConfig[];
  codigoBusca: string;
  modoBusca: ModoBusca;
  itensAbaixoMinimo: Set<string>;
  enderecoSelecionado: string | null;
  onSelecionarCaixa: (detalhe: CaixaDetalhe) => void;
};

export function CaixasEstoque({
  unidades,
  prateleiras,
  codigoBusca,
  modoBusca,
  itensAbaixoMinimo,
  enderecoSelecionado,
  onSelecionarCaixa,
}: PropsCaixas) {
  const caixas = useMemo(() => {
    type Posicao = {
      endereco: string;
      partes: string[];
      coordenadas: NonNullable<ReturnType<typeof calcularCoordenadasCaixa>>;
      larguraCaixa: number;
      huid: Set<string>;
      itens: Set<string>;
      locais: Set<string>;
      grupos: Set<string>;
    };
    const porEndereco = new Map<string, Posicao>();

    unidades.forEach((unidade) => {
      const huid = String(unidade.unidadeGestao ?? '').trim();
      if (!huid) return;

      const lugar = localizarUnidade(unidade, prateleiras);
      if (!lugar) return;
      const coordenadas = calcularCoordenadasCaixa(lugar.prateleira, lugar.nivel, lugar.posicao);
      if (!coordenadas) return;

      const partes = [lugar.nomePrateleira, `L${lugar.nivel}`, `P${lugar.posicao}`];
      const endereco = partes.join('-');
      let posicao = porEndereco.get(endereco);

      if (!posicao) {
        posicao = {
          endereco,
          partes,
          coordenadas,
          // Em vagas estreitas a caixa encolhe para não invadir a vizinha.
          larguraCaixa: Math.min(LARGURA_CAIXA, obterLarguraVaga(lugar.prateleira) * 0.9),
          huid: new Set(),
          itens: new Set(),
          locais: new Set(),
          grupos: new Set(),
        };
        porEndereco.set(endereco, posicao);
      }

      // Conta cada HUID uma única vez dentro da mesma posição.
      posicao.huid.add(huid);
      const item = String(unidade.item ?? '').trim();
      if (item) posicao.itens.add(item);
      const local = String(unidade.localizacao ?? '').trim();
      if (local) posicao.locais.add(local);
      const grupo = normalizarGrupo(unidade.grupoItem);
      if (grupo) posicao.grupos.add(grupo);
    });

    return Array.from(porEndereco.values()).map((p) => ({
      endereco: p.endereco,
      partes: p.partes,
      coordenadas: p.coordenadas,
      larguraCaixa: p.larguraCaixa,
      quantidade: p.huid.size,
      itens: Array.from(p.itens),
      locais: Array.from(p.locais),
      grupos: Array.from(p.grupos),
    }));
  }, [unidades, prateleiras]);

  const termo = normalizarBusca(codigoBusca);

  return (
    <group>
      {caixas.map(({ coordenadas, larguraCaixa, ...caixa }) => {
        const campos = modoBusca === 'grupo' ? caixa.grupos : caixa.itens;
        const destacada = termo !== '' && campos.some((c) => normalizarBusca(c).includes(termo));
        const detalhe: CaixaDetalhe = {
          ...caixa,
          semPosicao: false,
          itensEmAlerta: caixa.itens.filter((i) => itensAbaixoMinimo.has(i.trim().toUpperCase())),
        };

        return (
          <CaixaInterativa
            key={caixa.endereco}
            detalhe={detalhe}
            larguraCaixa={larguraCaixa}
            destacada={destacada}
            apagada={termo !== '' && !destacada}
            selecionada={enderecoSelecionado === caixa.endereco}
            onSelecionar={() => onSelecionarCaixa(detalhe)}
            position={[coordenadas.x, coordenadas.y, coordenadas.z]}
            rotacaoY={coordenadas.rotacaoY}
          />
        );
      })}
    </group>
  );
}

/* ===================== CAIXAS SEM ENDEREÇO ===================== */

// Limite desenhado, para não sobrecarregar armazéns com milhares de unidades.
export const LIMITE_SEM_POSICAO = 30;

export function CaixasSemPosicao({
  planta,
  unidades,
  prateleiras,
  codigoBusca,
  modoBusca,
  itensAbaixoMinimo,
  enderecoSelecionado,
  onSelecionarCaixa,
}: PropsCaixas & { planta: Planta }) {
  // Um registro por HUID (se repetir, vale o último) que não cabe em prateleira.
  const semPosicao = useMemo(() => {
    const porHuid = new Map<string, UnidadeERP>();
    unidades.forEach((u) => {
      if (u.unidadeGestao) porHuid.set(String(u.unidadeGestao), u);
    });

    return Array.from(porHuid.entries())
      .filter(([, unidade]) => !localizarUnidade(unidade, prateleiras))
      .map(([huid, unidade]) => ({
        huid,
        item: String(unidade.item ?? '').trim() || 'SEM ITEM',
        local: String(unidade.localizacao ?? '').trim(),
        grupo: normalizarGrupo(unidade.grupoItem),
      }))
      .sort(
        (a, b) =>
          a.item.localeCompare(b.item, 'pt-BR') || a.huid.localeCompare(b.huid, 'pt-BR'),
      );
  }, [unidades, prateleiras]);

  const termo = normalizarBusca(codigoBusca);

  // Com busca ativa, as que batem com o termo entram primeiro no limite.
  const visiveis = useMemo(() => {
    const marcadas = semPosicao.map((u) => ({
      ...u,
      combina:
        termo !== '' && normalizarBusca(modoBusca === 'grupo' ? u.grupo : u.item).includes(termo),
    }));
    return [...marcadas.filter((u) => u.combina), ...marcadas.filter((u) => !u.combina)].slice(
      0,
      LIMITE_SEM_POSICAO,
    );
  }, [semPosicao, termo, modoBusca]);

  if (!visiveis.length) return null;

  const [x0, z0] = paraMetros(planta, ZONA_SEM_ENDERECO.u0, ZONA_SEM_ENDERECO.v0);
  const [x1, z1] = paraMetros(planta, ZONA_SEM_ENDERECO.u1, ZONA_SEM_ENDERECO.v1);
  const passoX = (LARGURA_CAIXA + 0.45) * planta.escala;
  const passoZ = (PROFUNDIDADE_CAIXA + 0.6) * planta.escala;
  const colunas = Math.max(1, Math.floor((x1 - x0) / passoX + 0.01));
  const fileiras = Math.max(1, Math.floor((z1 - z0) / passoZ + 0.01));
  const porCamada = colunas * fileiras;

  return (
    <group>
      {visiveis.map((unidade, indice) => {
        const naCamada = indice % porCamada;
        const camada = Math.floor(indice / porCamada);
        const endereco = `SEM POSIÇÃO · ${unidade.huid}`;
        const detalhe: CaixaDetalhe = {
          endereco,
          partes: ['Sem endereço', unidade.huid],
          itens: [unidade.item],
          locais: unidade.local ? [unidade.local] : [],
          grupos: unidade.grupo ? [unidade.grupo] : [],
          quantidade: 1,
          semPosicao: true,
          itensEmAlerta: itensAbaixoMinimo.has(unidade.item.toUpperCase()) ? [unidade.item] : [],
        };

        return (
          <CaixaInterativa
            key={endereco}
            detalhe={detalhe}
            destacada={unidade.combina}
            apagada={termo !== '' && !unidade.combina}
            selecionada={enderecoSelecionado === endereco}
            onSelecionar={() => onSelecionarCaixa(detalhe)}
            position={[
              x0 + ((naCamada % colunas) + 0.5) * passoX,
              ALTURA_CAIXA / 2 + 0.02 + camada * (ALTURA_CAIXA + FOLGA_CAIXA),
              z0 + (Math.floor(naCamada / colunas) + 0.5) * passoZ,
            ]}
            rotacaoY={0}
          />
        );
      })}
    </group>
  );
}

/* ===================== CAIXA ===================== */

function resumir(lista: string[], maximo: number) {
  if (lista.length <= maximo) return lista.join(' · ');
  return `${lista.slice(0, maximo).join(' · ')} +${lista.length - maximo}`;
}

function CaixaInterativa({
  detalhe,
  larguraCaixa = LARGURA_CAIXA,
  destacada,
  apagada,
  selecionada,
  onSelecionar,
  position,
  rotacaoY,
}: {
  detalhe: CaixaDetalhe;
  larguraCaixa?: number;
  destacada: boolean; // bate com a busca
  apagada: boolean; // há busca, mas não é esta caixa
  selecionada: boolean; // aberta no painel lateral
  onSelecionar: () => void;
  position: [number, number, number];
  rotacaoY: number;
}) {
  const [mouseSobre, setMouseSobre] = useState(false);
  const caixaRef = useRef<Group>(null);
  const materialRef = useRef<MeshStandardMaterial>(null);

  const { grupos, locais, itensEmAlerta, quantidade, partes } = detalhe;
  const alerta = itensEmAlerta.length > 0;
  const ativa = mouseSobre || selecionada;
  // O alerta só pulsa quando não há busca nem seleção (elas têm prioridade).
  const alertaAtivo = alerta && !destacada && !selecionada && !apagada;

  const corGrupo = corDaPosicao(grupos);
  const cor =
    destacada || selecionada ? CORES.azul : alertaAtivo ? CORES.alerta : corGrupo;
  const material = materialApagar(apagada);
  const chave = apagada ? 'apagada' : 'solida';

  useFrame((state, delta) => {
    const grupo = caixaRef.current;
    if (grupo) {
      const passo = Math.min(1, delta * 10);
      grupo.position.y += ((ativa ? 0.2 : 0) - grupo.position.y) * passo;
      grupo.scale.setScalar(grupo.scale.x + ((ativa ? 1.18 : 1) - grupo.scale.x) * passo);
    }
    if (materialRef.current) {
      materialRef.current.emissiveIntensity = alertaAtivo
        ? 0.22 + 0.22 * Math.sin(state.clock.elapsedTime * 4)
        : destacada || ativa
          ? 0.3
          : 0;
    }
  });

  return (
    <group position={position}>
      <group
        rotation={[0, rotacaoY, 0]}
        onPointerOver={(evento) => {
          if (apagada) return;
          evento.stopPropagation();
          setMouseSobre(true);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          setMouseSobre(false);
          document.body.style.cursor = 'auto';
        }}
        onClick={(evento) => {
          if (apagada) return;
          evento.stopPropagation();
          onSelecionar();
        }}
      >
        <group ref={caixaRef}>
          <mesh castShadow={!apagada} receiveShadow>
            <boxGeometry args={[larguraCaixa, ALTURA_CAIXA, PROFUNDIDADE_CAIXA]} />
            <meshStandardMaterial
              ref={materialRef}
              key={chave}
              color={cor}
              emissive={cor}
              emissiveIntensity={0}
              roughness={0.85}
              {...material}
            />
          </mesh>
          {/* Fita de fechamento */}
          <mesh>
            <boxGeometry args={[0.07, ALTURA_CAIXA + 0.006, PROFUNDIDADE_CAIXA + 0.006]} />
            <meshStandardMaterial
              key={chave}
              color={escurecer(cor, 0.18)}
              roughness={0.85}
              {...material}
            />
          </mesh>
        </group>
      </group>

      {mouseSobre && (
        <Html
          position={[0, ALTURA_CAIXA / 2 + 0.5, 0]}
          zIndexRange={[30, 20]}
          style={{ pointerEvents: 'none' }}
        >
          <div className={estilos.cartao}>
            <div className={estilos.cartaoTopo}>
              <div>
                <span>{detalhe.semPosicao ? 'Unidade' : 'Posição'}</span>
                <strong>{partes.join(' · ')}</strong>
              </div>
              {alerta && <em>Abaixo do mínimo</em>}
            </div>
            <div className={estilos.cartaoLinha}>
              <span>Unidades de gestão</span>
              <b>{quantidade.toLocaleString('pt-BR')}</b>
            </div>
            <div className={estilos.cartaoLinha}>
              <span>Grupo</span>
              <b>
                <i style={{ background: corGrupo }} />
                {grupos.length === 0
                  ? 'Não informado'
                  : grupos.length === 1
                    ? grupos[0]
                    : `${grupos.length} grupos`}
              </b>
            </div>
            <div className={estilos.cartaoLinha}>
              <span>Local</span>
              <b>{locais.length ? resumir(locais, 2) : 'Não informado'}</b>
            </div>
            {alerta && (
              <div className={estilos.cartaoLinha}>
                <span>Repor</span>
                <b>{resumir(itensEmAlerta, 2)}</b>
              </div>
            )}
            <div className={estilos.cartaoDica}>Clique para ver os detalhes</div>
          </div>
        </Html>
      )}
    </group>
  );
}
