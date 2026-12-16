'use client';

// Etiquetas que acompanham pontos do 3D. Elas ficam no HTML normal da página e
// só a posição é calculada aqui, a cada quadro: com muitas prateleiras, é bem
// mais leve do que um <Html> do drei para cada uma.
import { useRef, type ReactNode, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Vector3 } from 'three';

export type Etiqueta = {
  id: string;
  posicao: [number, number, number];
  conteudo: ReactNode;
};

type Camada = RefObject<HTMLDivElement | null>;

export function CamadaEtiquetas({
  camada,
  etiquetas,
  className,
}: {
  camada: Camada;
  etiquetas: Etiqueta[];
  className: string;
}) {
  return (
    <div ref={camada} className={className}>
      {etiquetas.map((e) => (
        <div key={e.id} style={{ visibility: 'hidden' }}>
          {e.conteudo}
        </div>
      ))}
    </div>
  );
}

// Vai dentro do <Canvas>: move cada etiqueta para o ponto dela na tela.
export function PosicionarEtiquetas({
  camada,
  etiquetas,
}: {
  camada: Camada;
  etiquetas: Etiqueta[];
}) {
  const camera = useThree((e) => e.camera);
  const tamanho = useThree((e) => e.size);
  const ponto = useRef(new Vector3());

  useFrame(() => {
    if (!camada.current) return;
    camera.updateMatrixWorld();
    etiquetas.forEach((etiqueta, i) => {
      const elemento = camada.current?.children[i] as HTMLElement | undefined;
      if (!elemento) return;
      const p = ponto.current.set(...etiqueta.posicao).project(camera);
      const visivel = p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1;
      const x = ((p.x + 1) / 2) * tamanho.width;
      const y = ((1 - p.y) / 2) * tamanho.height;
      elemento.style.visibility = visivel ? 'visible' : 'hidden';
      elemento.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
    });
  });

  return null;
}
