import 'dotenv/config';
import { normalizarUnidade } from '../normalizers/normalizarUnidade.js';

let token = null;
let refreshToken = null;
let venceEm = 0;
let pedindo = null;   // evita pedir dois tokens ao mesmo tempo

const MARGEM = 5 * 60 * 1000;   // renova 5 min antes de vencer

async function chamarToken(campos) {
    const resposta = await fetch(process.env.TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(campos),
        signal: AbortSignal.timeout(20_000),
    });
    if (!resposta.ok) {
        throw new Error(`Token falhou: ${resposta.status} ${await resposta.text()}`);
    }

    const dados = await resposta.json();
    token = dados.access_token;
    // Alguns servidores trocam o refresh token a cada uso
    refreshToken = dados.refresh_token ?? refreshToken;
    // expires_in vem em segundos; se nao vier, assume 2 horas
    venceEm = Date.now() + (dados.expires_in ?? 7200) * 1000;
    console.log('Token renovado, vence em', new Date(venceEm).toLocaleTimeString());
}

async function pedirToken() {
    // 1. Tenta renovar com o refresh token
    if (refreshToken) {
        try {
            await chamarToken({
                grant_type: 'refresh_token',
                client_id: process.env.CLIENT_ID,
                client_secret: process.env.CLIENT_SECRET,
                refresh_token: refreshToken,
            });
            return;
        } catch (erro) {
            console.warn('Refresh falhou, fazendo login completo:', erro.message);
        }
    }

    // 2. Login completo
    await chamarToken({
        grant_type: 'password',
        client_id: process.env.CLIENT_ID,
        client_secret: process.env.CLIENT_SECRET,
        username: process.env.SERVICE_KEY,
        password: process.env.SERVICE_SECRET,
    });
}

async function obterToken(forcar = false) {
    if (!forcar && token && Date.now() < venceEm - MARGEM) return token;
    pedindo ??= pedirToken().finally(() => { pedindo = null; });
    await pedindo;
    return token;
}

async function chamarApi(forcar = false) {
    const resposta = await fetch(process.env.API_URL, {
        headers: { Authorization: `Bearer ${await obterToken(forcar)}` },
        signal: AbortSignal.timeout(20_000),
    });

    // Token recusado antes do previsto: renova e tenta uma vez
    if (resposta.status === 401 && !forcar) return chamarApi(true);
    if (!resposta.ok) {
        throw new Error(`API respondeu ${resposta.status} ${await resposta.text()}`);
    }
    return resposta.json();
}

export async function buscarUnidadesGestao() {
    const dados = await chamarApi();

    if (!Array.isArray(dados.estoque)) {
        throw new Error('A resposta da API nao tem a lista "estoque".');
    }

    // A API usa "huid"; o normalizador espera "Und de Gestão"
    return dados.estoque.map((registro) =>
        normalizarUnidade({ ...registro, 'Und de Gestão': registro.huid })
    );
}
