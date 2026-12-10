export async function apiFetch(caminho: string) {
  const resposta = await fetch(`http://localhost:3001/api${caminho}`, {
    cache: 'no-store',
    headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
  });

  if (resposta.status === 401) window.location.href = '/login';
  return resposta;
}