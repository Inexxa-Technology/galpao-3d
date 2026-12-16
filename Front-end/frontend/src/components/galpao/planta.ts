// PLANTA DO GALPÃO
// Medida na imagem de referência: cada ponto do piso foi convertido para uma
// fração de 0 a 1. `u` corre no sentido das esteiras (eixo x do 3D) e `v`
// corre do fundo do galpão até as docas (eixo z do 3D).
import {
  comprimentoPrateleira,
  obterLarguraVaga,
  PROFUNDIDADE_PRATELEIRA,
  type PrateleiraConfig,
} from './regras';

export type Zona = { id: string; u0: number; u1: number; v0: number; v1: number };

// O piso da referência é quase quadrado: 975 × 1070 unidades medidas.
export const PROPORCAO_PISO = 1070 / 975;
export const LARGURA_BASE = 38; // menor largura do piso, em metros
export const INICIO_DOCAS = 0.69; // onde acaba o piso e começa o asfalto

// Áreas de prateleiras, na ordem em que são preenchidas.
export const ZONAS: Zona[] = [
  { id: 'A', u0: 0.05, u1: 0.39, v0: 0.025, v1: 0.24 },
  { id: 'B', u0: 0.41, u1: 0.72, v0: 0.025, v1: 0.24 },
  { id: 'C', u0: 0.315, u1: 0.62, v0: 0.29, v1: 0.475 },
  { id: 'D', u0: 0.725, u1: 0.97, v0: 0.49, v1: 0.675 },
];

// Área das caixas sem endereço (o "Receiving" da referência).
export const ZONA_SEM_ENDERECO: Zona = { id: 'S', u0: 0.05, u1: 0.275, v0: 0.3, v1: 0.48 };

// Trechos de esteira: [u inicial, v inicial, u final, v final].
export const ESTEIRAS: [number, number, number, number][] = [
  [0.08, 0.265, 0.7, 0.265],
  [0.07, 0.505, 0.695, 0.505],
  [0.295, 0.505, 0.295, 0.265],
  [0.64, 0.505, 0.64, 0.265],
  [0.705, 0.665, 0.705, 0.455],
  [0.705, 0.455, 0.93, 0.455],
];

const CORREDOR = 1.35; // distância livre entre duas prateleiras (m)
const PASSO = PROFUNDIDADE_PRATELEIRA + CORREDOR;
const FOLGA = 0.8; // distância entre duas prateleiras na mesma fileira (m)

export type Planta = {
  largura: number;
  profundidade: number;
  escala: number; // quanto o piso cresceu em relação à LARGURA_BASE
  prateleiras: PrateleiraConfig[]; // já reposicionadas na planta
  zonasUsadas: string[];
};

type Vaga = { zona: Zona; coluna: number; z: number; config: PrateleiraConfig };

function tentarEncaixar(
  lista: PrateleiraConfig[],
  largura: number,
  colunasMax: number,
): Vaga[] | null {
  const profundidade = largura * PROPORCAO_PISO;
  const vagas: Vaga[] = [];
  let proxima = 0;

  for (const zona of ZONAS) {
    const larguraZona = (zona.u1 - zona.u0) * largura;
    const fundoZona = (zona.v1 - zona.v0) * profundidade;
    const colunas = Math.min(
      colunasMax,
      Math.floor((larguraZona - PROFUNDIDADE_PRATELEIRA) / PASSO) + 1,
    );

    for (let coluna = 0; coluna < colunas && proxima < lista.length; coluna += 1) {
      let usado = 0;
      while (proxima < lista.length) {
        const comprimento = comprimentoPrateleira(lista[proxima]);
        if (usado + comprimento > fundoZona) break;
        vagas.push({ zona, coluna, z: usado, config: lista[proxima] });
        usado += comprimento + FOLGA;
        proxima += 1;
      }
    }
  }
  return proxima === lista.length ? vagas : null;
}

// Distribui as prateleiras pelas áreas da planta. O piso começa na largura
// mínima e só cresce se não couberem todas, para o galpão ficar sempre cheio.
export function montarPlanta(prateleiras: PrateleiraConfig[]): Planta {
  const lista = [...prateleiras].sort((a, b) =>
    a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }),
  );

  let largura = LARGURA_BASE;
  let vagas: Vaga[] | null = null;
  const equilibrio = Math.ceil(lista.length / ZONAS.length);

  for (; largura < 1000; largura += 2) {
    // Primeiro tenta dividir por igual entre as áreas; depois, como couber.
    for (const limite of [equilibrio, equilibrio + 1, equilibrio + 2, Infinity]) {
      vagas = tentarEncaixar(lista, largura, Math.max(limite, 1));
      if (vagas) break;
    }
    if (vagas) break;
  }

  const profundidade = largura * PROPORCAO_PISO;
  const encaixadas = vagas ?? [];

  const posicionadas = encaixadas.map(({ zona, coluna, z, config }) => {
    const daZona = encaixadas.filter((v) => v.zona === zona);
    const colunas = Math.max(...daZona.map((v) => v.coluna)) + 1;
    const centroX = ((zona.u0 + zona.u1) / 2 - 0.5) * largura;
    const fimZona = (zona.v1 - 0.5) * profundidade;
    // Fileiras encostadas na frente da área, alinhadas com a esteira.
    const usado = Math.max(
      ...daZona
        .filter((v) => v.coluna === coluna)
        .map((v) => v.z + comprimentoPrateleira(v.config)),
    );

    return {
      ...config,
      orientacao: 'vertical' as const,
      origemX: centroX + (coluna - (colunas - 1) / 2) * PASSO,
      origemY: 0,
      origemZ: fimZona - usado + z + obterLarguraVaga(config) / 2,
    };
  });

  return {
    largura,
    profundidade,
    escala: largura / LARGURA_BASE,
    prateleiras: posicionadas,
    zonasUsadas: [...new Set(encaixadas.map((v) => v.zona.id))],
  };
}

// Fração da planta → metros no 3D (o centro do piso é a origem).
export function paraMetros(planta: Planta, u: number, v: number): [number, number] {
  return [(u - 0.5) * planta.largura, (v - 0.5) * planta.profundidade];
}
