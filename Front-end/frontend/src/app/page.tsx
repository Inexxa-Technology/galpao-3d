'use client';

import { useEffect, useState } from 'react';
import Galpao3D from '../components/Galpao3D';
import {
  Armazem,
  buscarArmazens,
  buscarUnidades,
  Unidade,
} from '../services/unidadesService';

export default function Home() {
  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [armazens, setArmazens] = useState<Armazem[]>([]);
  const [armazemAtual, setArmazemAtual] = useState<string | null>(null);

  // Lista de armazéns (botões de navegação), atualizada a cada 30 s.
  useEffect(() => {
    let ativo = true;

    async function carregarArmazens() {
      try {
        const lista = await buscarArmazens();

        if (!ativo) return;

        setArmazens(lista);

        // Primeira carga: seleciona o primeiro armazém da lista.
        // Se o selecionado deixar de existir, volta para o primeiro.
        setArmazemAtual((atual) =>
          atual && lista.some((a) => a.codigo === atual)
            ? atual
            : lista[0]?.codigo ?? null
        );
      } catch (error) {
        console.error('Erro ao atualizar armazéns:', error);
      }
    }

    carregarArmazens();

    const intervalo = window.setInterval(carregarArmazens, 30_000);

    return () => {
      ativo = false;
      window.clearInterval(intervalo);
    };
  }, []);

  // Unidades do armazém selecionado: recarrega ao trocar de armazém
  // e a cada 30 s.
  useEffect(() => {
    if (!armazemAtual) return;

    let ativo = true;

    // Limpa as caixas do armazém anterior enquanto o novo carrega.
    setUnidades([]);

    async function carregarUnidades() {
      try {
        const dados = await buscarUnidades(armazemAtual);

        if (ativo) {
          setUnidades(dados);
        }
      } catch (error) {
        console.error('Erro ao atualizar unidades:', error);
      }
    }

    carregarUnidades();

    const intervalo = window.setInterval(carregarUnidades, 30_000);

    return () => {
      ativo = false;
      window.clearInterval(intervalo);
    };
  }, [armazemAtual]);

  return (
    <main className="h-screen w-screen overflow-hidden bg-[#0a0f1a]">
      <Galpao3D
        unidades={unidades}
        armazens={armazens}
        armazemAtual={armazemAtual}
        onSelecionarArmazem={setArmazemAtual}
      />
    </main>
  );
}