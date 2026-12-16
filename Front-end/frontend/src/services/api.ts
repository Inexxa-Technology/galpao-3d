export async function apiFetch(caminho: string, opcoes: RequestInit = {}) {
  const resposta = await fetch(`http://localhost:3001/api${caminho}`, {
    cache: 'no-store',
    ...opcoes,
    headers: {
      Authorization: `Bearer ${localStorage.getItem('token')}`,
      ...(opcoes.headers ?? {}),
    },
  });

  if (resposta.status === 401) window.location.href = '/login';
  return resposta;
}
