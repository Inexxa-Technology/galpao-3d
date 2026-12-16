'use client';

import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { PerspectiveCamera, Vector3 } from 'three';
import { ALTURA_NIVEL, comprimentoPrateleira, obterLarguraVaga } from './regras';
import type { Planta } from './planta';

export type FocoPrateleira = { nome: string; id: number } | null;
export type ComandoCamera = { tipo: 'inicio' | 'aproximar' | 'afastar'; id: number };

// Câmera medida na referência: as linhas do piso caem ~28° na tela, o que
// corresponde a 45° de giro e ~33° de elevação, com lente longa (quase isométrica).
export const CAMPO_DE_VISAO = 18;
const GIRO = Math.PI / 4;
const ELEVACAO = (32.7 * Math.PI) / 180;
const DIRECAO = new Vector3(
  Math.sin(GIRO) * Math.cos(ELEVACAO),
  Math.sin(ELEVACAO),
  Math.cos(GIRO) * Math.cos(ELEVACAO),
);

// O galpão ocupa 70% da tela.
const PREENCHIMENTO = 0.7;

type Controles = {
  target: Vector3;
  update: () => void;
  addEventListener: (tipo: string, funcao: () => void) => void;
  removeEventListener: (tipo: string, funcao: () => void) => void;
};

// Projeta os cantos do piso e procura a distância em que ele ocupa 70% da largura
// (ou da altura, em telas muito largas).
function distanciaInicial(planta: Planta, proporcao: number) {
  const camera = new PerspectiveCamera(CAMPO_DE_VISAO, proporcao, 1, 10000);
  const cantos = [-1, 1].flatMap((x) =>
    [-1, 1].map((z) => new Vector3((x * planta.largura) / 2, 0, (z * planta.profundidade) / 2)),
  );
  const ocupa = (distancia: number) => {
    camera.position.copy(DIRECAO).multiplyScalar(distancia);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const p = cantos.map((c) => c.clone().project(camera));
    const vao = (eixo: 'x' | 'y') =>
      (Math.max(...p.map((c) => c[eixo])) - Math.min(...p.map((c) => c[eixo]))) / 2;
    return Math.max(vao('x'), vao('y'));
  };

  let perto = planta.largura;
  let longe = planta.largura * 60;
  for (let i = 0; i < 40; i += 1) {
    const meio = (perto + longe) / 2;
    if (ocupa(meio) > PREENCHIMENTO) perto = meio;
    else longe = meio;
  }
  return longe;
}

export function CameraGalpao({
  planta,
  foco,
  comando,
  painelAberto,
}: {
  planta: Planta;
  foco: FocoPrateleira;
  comando: ComandoCamera;
  painelAberto: boolean;
}) {
  const camera = useThree((e) => e.camera);
  const tamanho = useThree((e) => e.size);
  const controles = useThree((e) => e.controls) as unknown as Controles | null;
  const destino = useRef<{ alvo: Vector3; posicao: Vector3 } | null>(null);
  const mexeu = useRef(false);
  const desvio = useRef<number | null>(null);
  const proporcao = tamanho.width / Math.max(tamanho.height, 1);

  // Enquadramento inicial: refeito se o piso ou a janela mudarem de tamanho.
  useEffect(() => {
    if (!controles || mexeu.current) return;
    controles.target.set(0, 0, 0);
    camera.position.copy(DIRECAO).multiplyScalar(distanciaInicial(planta, proporcao));
    controles.update();
  }, [camera, controles, planta, proporcao]);

  // Botões de aproximar, afastar e voltar à vista inicial.
  useEffect(() => {
    if (!controles || comando.id === 0) return;
    if (comando.tipo === 'inicio') {
      mexeu.current = false;
      destino.current = {
        alvo: new Vector3(),
        posicao: DIRECAO.clone().multiplyScalar(distanciaInicial(planta, proporcao)),
      };
      return;
    }
    mexeu.current = true;
    const base = destino.current ?? { alvo: controles.target, posicao: camera.position };
    const fator = comando.tipo === 'aproximar' ? 0.75 : 1.33;
    const alvo = base.alvo.clone();
    destino.current = {
      alvo,
      posicao: base.posicao.clone().sub(alvo).multiplyScalar(fator).add(alvo),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comando]);

  // Aproxima da prateleira escolhida, mantendo o giro atual da câmera.
  useEffect(() => {
    if (!foco || !controles) return;
    const prateleira = planta.prateleiras.find((p) => p.nome === foco.nome);
    if (!prateleira) return;
    mexeu.current = true;

    const comprimento = comprimentoPrateleira(prateleira);
    const alvo = new Vector3(
      prateleira.origemX,
      (Math.max(prateleira.qtdNiveis, 1) * ALTURA_NIVEL) / 2,
      prateleira.origemZ + (comprimento - obterLarguraVaga(prateleira)) / 2,
    );
    const direcao = camera.position.clone().sub(controles.target).normalize();
    direcao.y = Math.max(direcao.y, 0.62);
    direcao.normalize();

    destino.current = {
      alvo,
      posicao: alvo.clone().add(direcao.multiplyScalar(Math.max(62, comprimento * 3 + 44))),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foco]);

  // Se o usuário mexer na câmera, o movimento automático é cancelado.
  useEffect(() => {
    if (!controles) return;
    const cancelar = () => {
      destino.current = null;
      mexeu.current = true;
    };
    controles.addEventListener('start', cancelar);
    return () => controles.removeEventListener('start', cancelar);
  }, [controles]);

  useFrame((_, delta) => {
    // No desktop, centraliza o galpão na área livre entre os cards:
    // um pouco à direita, ou no meio quando o painel de detalhes abre.
    if (camera instanceof PerspectiveCamera) {
      const { width, height } = tamanho;
      const largo = width >= 1024;
      const alvo = largo ? (painelAberto ? 0.01 : -0.06) : 0;
      const anterior = desvio.current ?? alvo;
      const perto = Math.abs(alvo - anterior) < 0.0005;
      desvio.current = perto ? alvo : anterior + (alvo - anterior) * Math.min(1, delta * 6);
      camera.setViewOffset(
        width, height, desvio.current * width, (largo ? 0.03 : 0) * height, width, height,
      );
    }

    const atual = destino.current;
    if (!atual || !controles) return;
    const passo = 1 - Math.exp(-5 * delta);
    controles.target.lerp(atual.alvo, passo);
    camera.position.lerp(atual.posicao, passo);
    controles.update();
    if (camera.position.distanceTo(atual.posicao) < 0.1) destino.current = null;
  });

  return null;
}
