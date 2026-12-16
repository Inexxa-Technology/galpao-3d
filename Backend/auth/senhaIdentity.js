import crypto from 'node:crypto';

// Confere a senha contra o PasswordHash do ASP.NET Core Identity (formato V3):
// [0x01][algoritmo 4B][iterações 4B][tamanho do salt 4B][salt][chave]
const ALGORITMOS = ['sha1', 'sha256', 'sha512'];

export function conferirSenha(senha, hashBase64) {
    const dados = Buffer.from(hashBase64 ?? '', 'base64');
    if (dados.length < 13 || dados[0] !== 0x01) return false;

    const algoritmo = ALGORITMOS[dados.readUInt32BE(1)];
    const iteracoes = dados.readUInt32BE(5);
    const tamanhoSalt = dados.readUInt32BE(9);
    const salt = dados.subarray(13, 13 + tamanhoSalt);
    const chave = dados.subarray(13 + tamanhoSalt);
    if (!algoritmo || !iteracoes || chave.length < 16) return false;

    const calculada = crypto.pbkdf2Sync(senha, salt, iteracoes, chave.length, algoritmo);
    return crypto.timingSafeEqual(calculada, chave);
}

// Gera o hash no mesmo formato, para cadastrar novos usuários.
export function gerarHash(senha) {
    const cabecalho = Buffer.alloc(13);
    cabecalho[0] = 0x01;
    cabecalho.writeUInt32BE(2, 1);      // sha512
    cabecalho.writeUInt32BE(100000, 5); // iterações
    cabecalho.writeUInt32BE(16, 9);     // tamanho do salt

    const salt = crypto.randomBytes(16);
    const chave = crypto.pbkdf2Sync(senha, salt, 100000, 32, 'sha512');

    return Buffer.concat([cabecalho, salt, chave]).toString('base64');
}
