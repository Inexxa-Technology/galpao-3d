'use client';

// Cenário do galpão: piso, docas, esteiras, carretas, empilhadeiras e drones.
// É só ambientação: nada aqui representa dado do ERP.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import { CanvasTexture, Path, Shape, SRGBColorSpace, type Group } from 'three';
import { CORES } from './tema';
import {
  ESTEIRAS,
  INICIO_DOCAS,
  paraMetros,
  ZONA_SEM_ENDERECO,
  ZONAS,
  type Planta,
} from './planta';

type Vetor = [number, number, number];

function Bloco({
  tamanho,
  posicao,
  cor,
  sombra = true,
}: {
  tamanho: Vetor;
  posicao: Vetor;
  cor: string;
  sombra?: boolean;
}) {
  return (
    <mesh position={posicao} castShadow={sombra} receiveShadow>
      <boxGeometry args={tamanho} />
      <meshStandardMaterial color={cor} roughness={0.7} />
    </mesh>
  );
}

function retangulo<T extends Path>(forma: T, w: number, d: number, r: number) {
  const x = -w / 2;
  const y = -d / 2;
  forma.moveTo(x + r, y);
  forma.lineTo(x + w - r, y);
  forma.quadraticCurveTo(x + w, y, x + w, y + r);
  forma.lineTo(x + w, y + d - r);
  forma.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  forma.lineTo(x + r, y + d);
  forma.quadraticCurveTo(x, y + d, x, y + d - r);
  forma.lineTo(x, y + r);
  forma.quadraticCurveTo(x, y, x + r, y);
  return forma;
}

// Laje de cantos arredondados; `topo` é a altura da face de cima.
function Laje({
  w, d, r, topo, altura, centro, cor, lateral,
}: {
  w: number; d: number; r: number; topo: number; altura: number;
  centro: [number, number]; cor: string; lateral: string;
}) {
  const forma = useMemo(() => retangulo(new Shape(), w, d, r), [w, d, r]);
  return (
    <mesh
      position={[centro[0], topo - altura, centro[1]]}
      rotation={[-Math.PI / 2, 0, 0]}
      castShadow
      receiveShadow
    >
      <extrudeGeometry args={[forma, { depth: altura, bevelEnabled: false, curveSegments: 10 }]} />
      <meshStandardMaterial attach="material-0" color={cor} roughness={0.95} />
      <meshStandardMaterial attach="material-1" color={lateral} roughness={0.95} />
    </mesh>
  );
}

// Contorno fino que delimita cada área no piso.
function Contorno({ x, z, w, d, e }: { x: number; z: number; w: number; d: number; e: number }) {
  const forma = useMemo(() => {
    const fora = retangulo(new Shape(), w, d, e * 14);
    fora.holes.push(retangulo(new Path(), w - e * 2, d - e * 2, e * 13));
    return fora;
  }, [w, d, e]);
  return (
    <mesh position={[x, 0.012, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <shapeGeometry args={[forma]} />
      <meshBasicMaterial color="#f5f6fa" />
    </mesh>
  );
}

// Etiqueta azul pintada no piso.
function RotuloPiso({ texto, x, z, s }: { texto: string; x: number; z: number; s: number }) {
  const textura = useMemo(() => {
    const tela = document.createElement('canvas');
    tela.width = 640;
    tela.height = 128;
    const t = new CanvasTexture(tela);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, []);

  useEffect(() => {
    let ativo = true;
    const desenhar = () => {
      if (!ativo) return;
      const tela = textura.image as HTMLCanvasElement;
      const c = tela.getContext('2d');
      if (!c) return;
      const raiz = document.querySelector('[data-galpao]') ?? document.body;
      c.clearRect(0, 0, 640, 128);
      c.fillStyle = CORES.azul;
      c.beginPath();
      c.roundRect(0, 0, 640, 128, 34);
      c.fill();
      c.fillStyle = '#ffffff';
      c.font = `600 62px ${getComputedStyle(raiz).fontFamily}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(texto, 320, 68, 580);
      textura.needsUpdate = true;
    };
    desenhar();
    document.fonts.ready.then(desenhar);
    return () => {
      ativo = false;
    };
  }, [texto, textura]);

  return (
    <mesh position={[x, 0.02, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[4.9 * s, 0.98 * s]} />
      <meshBasicMaterial map={textura} transparent toneMapped={false} />
    </mesh>
  );
}

function Esteira({
  de, ate, s, animar,
}: {
  de: [number, number]; ate: [number, number]; s: number; animar: boolean;
}) {
  const carga = useRef<Group>(null);
  const dx = ate[0] - de[0];
  const dz = ate[1] - de[1];
  const comprimento = Math.hypot(dx, dz);
  const quantidade = Math.max(2, Math.round(comprimento / (3.2 * s)));
  const pes = Math.max(2, Math.round(comprimento / (4 * s)));
  const altura = 0.75 * s;

  useFrame((estado) => {
    if (!animar || !carga.current) return;
    const passo = comprimento / quantidade;
    carga.current.children.forEach((caixa, i) => {
      const andar = (i * passo + estado.clock.elapsedTime * 0.7 * s) % comprimento;
      caixa.position.x = andar - comprimento / 2;
    });
  });

  return (
    <group
      position={[(de[0] + ate[0]) / 2, 0, (de[1] + ate[1]) / 2]}
      rotation={[0, -Math.atan2(dz, dx), 0]}
    >
      <Bloco tamanho={[comprimento, 0.12 * s, 0.62 * s]} posicao={[0, altura, 0]} cor={CORES.grafite} />
      {[-0.36, 0.36].map((z) => (
        <Bloco
          key={z}
          tamanho={[comprimento + 0.1 * s, 0.26 * s, 0.1 * s]}
          posicao={[0, altura + 0.02 * s, z * s]}
          cor={CORES.azul}
        />
      ))}
      {Array.from({ length: pes + 1 }).map((_, i) => (
        <Bloco
          key={i}
          tamanho={[0.1 * s, altura, 0.6 * s]}
          posicao={[-comprimento / 2 + (i * comprimento) / pes, altura / 2, 0]}
          cor={CORES.metal}
          sombra={false}
        />
      ))}
      <group ref={carga}>
        {Array.from({ length: quantidade }).map((_, i) => (
          <mesh
            key={i}
            position={[(i * comprimento) / quantidade - comprimento / 2, altura + 0.26 * s, 0]}
            castShadow
          >
            <boxGeometry args={[0.46 * s, 0.38 * s, 0.4 * s]} />
            <meshStandardMaterial color={i % 4 === 3 ? CORES.azul : CORES.kraft} roughness={0.85} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function Portico({ x, z, s, girar }: { x: number; z: number; s: number; girar: boolean }) {
  return (
    <group position={[x, 0, z]} rotation={[0, girar ? Math.PI / 2 : 0, 0]} scale={s}>
      <Bloco tamanho={[0.18, 2.1, 0.18]} posicao={[0, 1.05, -0.75]} cor={CORES.branco} />
      <Bloco tamanho={[0.18, 2.1, 0.18]} posicao={[0, 1.05, 0.75]} cor={CORES.branco} />
      <Bloco tamanho={[0.42, 0.34, 1.9]} posicao={[0, 2.15, 0]} cor={CORES.azul} />
    </group>
  );
}

function Roda({ posicao, raio }: { posicao: Vetor; raio: number }) {
  return (
    <group position={posicao} rotation={[0, 0, Math.PI / 2]}>
      <mesh castShadow>
        <cylinderGeometry args={[raio, raio, 0.34, 20]} />
        <meshStandardMaterial color="#1d2026" roughness={0.9} />
      </mesh>
      <mesh>
        <cylinderGeometry args={[raio * 0.52, raio * 0.52, 0.36, 14]} />
        <meshStandardMaterial color={CORES.metal} roughness={0.5} />
      </mesh>
    </group>
  );
}

// Carreta de 11 m com a frente para +z (para fora das docas).
function Carreta({ x, z, y, s }: { x: number; z: number; y: number; s: number }) {
  return (
    <group position={[x, y, z]} scale={s}>
      {/* Baú */}
      <Bloco tamanho={[2.5, 2.5, 7.4]} posicao={[0, 2.25, -1.6]} cor={CORES.azulEscuro} />
      <Bloco tamanho={[2.58, 0.1, 7.5]} posicao={[0, 3.55, -1.6]} cor={CORES.branco} />
      <Bloco tamanho={[2.56, 0.12, 7.46]} posicao={[0, 0.98, -1.6]} cor="#dfe3ea" />
      {[-4.4, -2.6, -0.8, 1].map((d) => (
        <Bloco key={d} tamanho={[2.54, 2.4, 0.05]} posicao={[0, 2.25, d]} cor={CORES.azul} sombra={false} />
      ))}
      <Bloco tamanho={[1.1, 0.25, 10]} posicao={[0, 0.75, -0.2]} cor={CORES.grafite} />
      {/* Cabine */}
      <RoundedBox args={[2.4, 2.3, 2]} radius={0.28} position={[0, 1.75, 3.75]} castShadow>
        <meshStandardMaterial color={CORES.branco} roughness={0.45} />
      </RoundedBox>
      <RoundedBox args={[2.2, 0.8, 1.5]} radius={0.26} position={[0, 3.05, 3.4]} castShadow>
        <meshStandardMaterial color={CORES.branco} roughness={0.45} />
      </RoundedBox>
      <Bloco tamanho={[2.1, 0.85, 0.08]} posicao={[0, 2.2, 4.75]} cor={CORES.grafite} sombra={false} />
      <Bloco tamanho={[2.1, 0.14, 0.1]} posicao={[0, 2.72, 4.75]} cor={CORES.azul} sombra={false} />
      {[1.02, 1.22, 1.42].map((h) => (
        <Bloco key={h} tamanho={[1.5, 0.12, 0.08]} posicao={[0, h, 4.76]} cor={CORES.azul} sombra={false} />
      ))}
      <Bloco tamanho={[2.44, 0.7, 0.8]} posicao={[0, 2.2, 3.85]} cor={CORES.grafite} sombra={false} />
      <Bloco tamanho={[0.16, 0.6, 0.12]} posicao={[1.36, 2.15, 4.6]} cor={CORES.grafite} />
      <Bloco tamanho={[0.16, 0.6, 0.12]} posicao={[-1.36, 2.15, 4.6]} cor={CORES.grafite} />
      <Bloco tamanho={[2.36, 0.4, 0.2]} posicao={[0, 0.62, 4.65]} cor="#dfe3ea" />
      {[3.9, 1.5, -2.9, -3.9, -4.9].map((d) =>
        [-1.05, 1.05].map((l) => <Roda key={`${d}${l}`} posicao={[l, 0.5, d]} raio={0.5} />),
      )}
    </group>
  );
}

function Empilhadeira({
  x, z, y = 0, s, giro, carga = true,
}: {
  x: number; z: number; y?: number; s: number; giro: number; carga?: boolean;
}) {
  return (
    <group position={[x, y, z]} rotation={[0, giro, 0]} scale={s}>
      <RoundedBox args={[1.15, 0.75, 1.7]} radius={0.12} position={[0, 0.72, -0.2]} castShadow>
        <meshStandardMaterial color={CORES.azul} roughness={0.5} />
      </RoundedBox>
      <Bloco tamanho={[0.7, 0.5, 0.5]} posicao={[0, 1.25, -0.35]} cor={CORES.grafite} />
      {[-0.48, 0.48].map((l) =>
        [-0.85, 0.5].map((d) => (
          <Bloco key={`${l}${d}`} tamanho={[0.07, 1.25, 0.07]} posicao={[l, 1.65, d]} cor={CORES.grafite} />
        )),
      )}
      <Bloco tamanho={[1.1, 0.08, 1.5]} posicao={[0, 2.3, -0.18]} cor={CORES.grafite} />
      {[-0.35, 0.35].map((l) => (
        <group key={l}>
          <Bloco tamanho={[0.1, 2.3, 0.12]} posicao={[l, 1.25, 0.8]} cor={CORES.grafite} />
          <Bloco tamanho={[0.14, 0.07, 1.1]} posicao={[l, 0.2, 1.35]} cor={CORES.grafite} />
        </group>
      ))}
      {carga && <Bloco tamanho={[0.95, 0.85, 0.95]} posicao={[0, 0.68, 1.4]} cor={CORES.kraft} />}
      {[-0.6, 0.45].map((d) =>
        [-0.55, 0.55].map((l) => <Roda key={`${d}${l}`} posicao={[l, 0.28, d]} raio={0.28} />),
      )}
    </group>
  );
}

function Drone({
  x, z, y, s, fase, animar, corCarga,
}: {
  x: number; z: number; y: number; s: number; fase: number; animar: boolean; corCarga: string;
}) {
  const ref = useRef<Group>(null);
  useFrame((estado) => {
    if (!animar || !ref.current) return;
    const t = estado.clock.elapsedTime + fase;
    ref.current.position.y = y + Math.sin(t * 1.3) * 0.25 * s;
    ref.current.rotation.y = Math.sin(t * 0.4) * 0.25;
  });
  return (
    <group ref={ref} position={[x, y, z]} scale={s}>
      <mesh scale={[0.55, 0.26, 0.55]} castShadow>
        <sphereGeometry args={[1, 24, 16]} />
        <meshStandardMaterial color={CORES.branco} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.17, 0]} scale={[0.3, 0.14, 0.3]}>
        <sphereGeometry args={[1, 20, 12]} />
        <meshStandardMaterial color={CORES.azul} roughness={0.4} />
      </mesh>
      {[45, 135, 225, 315].map((g) => {
        const a = (g * Math.PI) / 180;
        return (
          <group key={g} rotation={[0, a, 0]}>
            <Bloco tamanho={[1.1, 0.07, 0.09]} posicao={[0.75, 0.05, 0]} cor={CORES.grafite} />
            <Bloco tamanho={[0.14, 0.26, 0.14]} posicao={[1.3, 0.12, 0]} cor={CORES.grafite} />
            <mesh position={[1.3, 0.28, 0]}>
              <cylinderGeometry args={[0.6, 0.6, 0.03, 28]} />
              <meshStandardMaterial color="#59606e" transparent opacity={0.42} depthWrite={false} />
            </mesh>
          </group>
        );
      })}
      <Bloco tamanho={[0.03, 0.5, 0.03]} posicao={[0, -0.4, 0]} cor={CORES.grafite} />
      <Bloco tamanho={[0.75, 0.7, 0.75]} posicao={[0, -0.95, 0]} cor={corCarga} />
    </group>
  );
}

// Sombra difusa do galpão sobre o fundo da página.
function SombraGeral({ planta, y }: { planta: Planta; y: number }) {
  const textura = useMemo(() => {
    const tela = document.createElement('canvas');
    tela.width = 256;
    tela.height = 256;
    const c = tela.getContext('2d');
    if (c) {
      c.filter = 'blur(14px)';
      c.fillStyle = 'rgba(70, 80, 105, 0.42)';
      c.beginPath();
      c.roundRect(40, 40, 176, 176, 16);
      c.fill();
    }
    return new CanvasTexture(tela);
  }, []);
  const k = 256 / 176;
  return (
    <mesh position={[planta.largura * 0.025, y, planta.profundidade * 0.02]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[planta.largura * k, planta.profundidade * k]} />
      <meshBasicMaterial map={textura} transparent depthWrite={false} />
    </mesh>
  );
}

export function Cenario({ planta, animar }: { planta: Planta; animar: boolean }) {
  const { largura: W, profundidade: D, escala: s } = planta;
  const em = (u: number, v: number) => paraMetros(planta, u, v);

  const desnivel = 0.95 * s; // o piso fica acima do asfalto, na altura do baú
  const chao = -desnivel;
  const [, zDocas] = em(0, INICIO_DOCAS);
  const borda = 0.012 * W;
  const fundoAsfalto = D / 2 - zDocas - borda;
  const zCarreta = zDocas + 5.6 * s;

  return (
    <group>
      <SombraGeral planta={planta} y={chao - 1.5 * s} />

      {/* Base inteira + piso elevado (tudo antes das docas) */}
      <Laje
        w={W} d={D} r={1.6 * s} topo={chao} altura={1.3 * s}
        centro={[0, 0]} cor={CORES.piso} lateral={CORES.pisoLateral}
      />
      <Laje
        w={W} d={zDocas + D / 2} r={1.2 * s} topo={0} altura={desnivel}
        centro={[0, (zDocas - D / 2) / 2]} cor={CORES.piso} lateral={CORES.pisoLateral}
      />

      {/* Pátio de asfalto com as vagas pintadas */}
      <mesh
        position={[0, chao + 0.015, zDocas + fundoAsfalto / 2]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[W - borda * 2, fundoAsfalto]} />
        <meshStandardMaterial color={CORES.asfalto} roughness={0.95} />
      </mesh>
      {[0.2, 0.32, 0.44, 0.56, 0.68].map((u) => (
        <mesh
          key={u}
          position={[em(u, 0)[0], chao + 0.03, zDocas + fundoAsfalto * 0.5]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[0.12 * s, fundoAsfalto * 0.86]} />
          <meshBasicMaterial color="#f2f4f7" />
        </mesh>
      ))}
      {/* Faixa de pedestres */}
      {Array.from({ length: 8 }).map((_, i) => (
        <mesh
          key={i}
          position={[em(0.04, 0)[0] + i * 0.52 * s, chao + 0.03, zDocas + 2.2 * s]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[0.26 * s, 2.8 * s]} />
          <meshBasicMaterial color="#f2f4f7" />
        </mesh>
      ))}

      {/* Contorno e etiqueta de cada área */}
      {[...ZONAS, ZONA_SEM_ENDERECO].map((zona) => {
        const [x0, z0] = em(zona.u0, zona.v0);
        const [x1, z1] = em(zona.u1, zona.v1);
        return (
          <Contorno
            key={zona.id}
            x={(x0 + x1) / 2} z={(z0 + z1) / 2}
            w={x1 - x0 + 0.5 * s} d={z1 - z0 + 0.4 * s} e={0.05 * s}
          />
        );
      })}

      {ESTEIRAS.map(([u0, v0, u1, v1]) => (
        <Esteira key={`${u0}-${v0}-${u1}-${v1}`} de={em(u0, v0)} ate={em(u1, v1)} s={s} animar={animar} />
      ))}
      <Portico x={em(0.22, 0)[0]} z={em(0, 0.505)[1]} s={s} girar={false} />
      <Portico x={em(0.64, 0)[0]} z={em(0, 0.4)[1]} s={s} girar />

      <RotuloPiso texto="RECEBIMENTO" x={em(0.15, 0)[0]} z={em(0, 0.555)[1]} s={s} />
      <RotuloPiso texto="EXPEDIÇÃO" x={em(0.5, 0)[0]} z={em(0, 0.555)[1]} s={s} />

      {[0.26, 0.38, 0.5].map((u) => (
        <Carreta key={u} x={em(u, 0)[0]} z={zCarreta} y={chao} s={s} />
      ))}
      {/* Contêineres */}
      <Bloco tamanho={[2.5 * s, 2.5 * s, 6 * s]} posicao={[em(0.75, 0)[0], chao + 1.25 * s, zDocas + 4 * s]} cor={CORES.azul} />
      <Bloco tamanho={[2.5 * s, 2.5 * s, 6 * s]} posicao={[em(0.83, 0)[0], chao + 1.25 * s, zDocas + 4 * s]} cor={CORES.azulEscuro} />

      {/* Guarda-corpo amarelo na borda da doca */}
      {[0.6, 0.625, 0.65, 0.675].map((u) => (
        <Bloco key={u} tamanho={[0.06 * s, 0.9 * s, 0.06 * s]} posicao={[em(u, 0)[0], 0.45 * s, zDocas - 0.3 * s]} cor={CORES.atencao} />
      ))}
      <Bloco tamanho={[0.078 * W, 0.06 * s, 0.06 * s]} posicao={[em(0.6375, 0)[0], 0.9 * s, zDocas - 0.3 * s]} cor={CORES.atencao} />

      <Empilhadeira x={em(0.31, 0)[0]} z={em(0, 0.6)[1]} s={s} giro={Math.PI / 2.4} />
      <Empilhadeira x={em(0.83, 0)[0]} z={em(0, 0.2)[1]} s={s} giro={-Math.PI / 3} />
      <Empilhadeira x={em(0.61, 0)[0]} z={em(0, 0.9)[1]} y={chao} s={s} giro={Math.PI * 0.8} />

      <Drone x={em(0.1, 0)[0]} z={em(0, 0.6)[1]} y={6 * s} s={s} fase={0} animar={animar} corCarga={CORES.kraft} />
      <Drone x={em(0.86, 0)[0]} z={em(0, 0.06)[1]} y={5.2 * s} s={s} fase={2.4} animar={animar} corCarga={CORES.azul} />
    </group>
  );
}
